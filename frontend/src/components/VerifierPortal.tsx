"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BaseError, UserRejectedRequestError, parseEventLogs, type Hash, type Hex } from "viem";
import { useAccount, useConfig, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { getAccount } from "wagmi/actions";
import { polygonAmoy } from "wagmi/chains";
import { CARBON_CREDIT_1155_ABI, getContractAddresses } from "../contracts";
import { amoyFaucetFees } from "../contracts/faucet";
import { useAmoyCreditLot } from "../hooks/useCarbonCredit";
import {
  computeMetadataHash,
  getStandardInfo,
  parseMintParameters,
  validateCarbonMetadata,
} from "../lib/ipfs";
import { loadDossiers, upsertDossier, type PddDossier } from "../lib/pddStore";
import { resolveIpfsUrl } from "../lib/retirement";

interface HashCheckResult {
  dossierId: string;
  matched: boolean;
  recomputedHash: Hex;
  sourceLabel: string;
}

interface MintReceiptSummary {
  txHash: Hash;
  tokenId: string;
  recipient: string;
  circulatingAmount: string;
  bufferAmount: string;
}

function shortenAddress(value: string) {
  return value.length > 12 ? `${value.slice(0, 6)}...${value.slice(-4)}` : value;
}

export function VerifierPortal() {
  const { address, chainId, isConnected } = useAccount();
  const config = useConfig();
  const queryClient = useQueryClient();
  const publicClient = usePublicClient({ chainId });
  const { writeContractAsync } = useWriteContract();

  const readChainId = chainId ?? polygonAmoy.id;
  const readCreditAddress = getContractAddresses(readChainId)?.carbonCredit1155;
  const writeCreditAddress = getContractAddresses(chainId)?.carbonCredit1155;

  const [dossiers, setDossiers] = useState<PddDossier[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [mintTokenIdInput, setMintTokenIdInput] = useState("102");
  const [verifierNote, setVerifierNote] = useState("Hồ sơ MRV đầy đủ, mã băm SHA-256 hợp lệ.");
  const [hashCheck, setHashCheck] = useState<HashCheckResult | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);

  const [mintBusy, setMintBusy] = useState(false);
  const [mintStatus, setMintStatus] = useState<{ kind: "info" | "success" | "error"; message: string; txHash?: Hash } | null>(null);
  const [mintSummary, setMintSummary] = useState<MintReceiptSummary | null>(null);

  const [importCidInput, setImportCidInput] = useState("");
  const [importError, setImportError] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [showJson, setShowJson] = useState(false);

  useEffect(() => {
    void loadDossiers().then((items) => {
      setDossiers(items);
      if (items[0]) {
        setSelectedId(items[0].id);
        setMintTokenIdInput(items[0].tokenId);
      }
    });
  }, []);

  const selected = dossiers.find((d) => d.id === selectedId) ?? dossiers[0] ?? null;

  // Đọc VERIFIER_ROLE & hasRole(VERIFIER_ROLE, connectedAddress)
  const verifierRoleQuery = useReadContract({
    address: readCreditAddress,
    abi: CARBON_CREDIT_1155_ABI,
    chainId: readChainId,
    functionName: "VERIFIER_ROLE",
    query: { enabled: Boolean(readCreditAddress) },
  });

  const hasRoleQuery = useReadContract({
    address: readCreditAddress,
    abi: CARBON_CREDIT_1155_ABI,
    chainId: readChainId,
    functionName: "hasRole",
    args: verifierRoleQuery.data && address ? [verifierRoleQuery.data, address] : undefined,
    query: { enabled: Boolean(readCreditAddress && verifierRoleQuery.data && address) },
  });

  let parsedMintTokenId: bigint | undefined;
  try {
    if (/^\d+$/.test(mintTokenIdInput.trim())) parsedMintTokenId = BigInt(mintTokenIdInput.trim());
  } catch {
    parsedMintTokenId = undefined;
  }

  const { data: existingLot } = useAmoyCreditLot(parsedMintTokenId, readChainId);
  const tokenExistsOnChain = Boolean(
    existingLot && (existingLot.totalIssued > 0n || existingLot.projectDeveloper !== "0x0000000000000000000000000000000000000000"),
  );

  const hasVerifierRole = hasRoleQuery.data === true;
  const pendingCount = dossiers.filter((d) => d.status === "PENDING_VERIFICATION").length;
  const revisionCount = dossiers.filter((d) => d.status === "NEEDS_REVISION").length;
  const mintedCount = dossiers.filter((d) => d.status === "MINTED").length;

  function selectDossier(item: PddDossier) {
    setSelectedId(item.id);
    setMintTokenIdInput(item.tokenId);
    setVerifierNote(item.verifierNote ?? "Hồ sơ MRV đầy đủ, mã băm SHA-256 hợp lệ.");
    setHashCheck(null);
    setMintStatus(null);
    setMintSummary(null);
  }

  async function handleVerifySha256() {
    if (!selected) return;
    setVerifyBusy(true);
    try {
      let jsonToHash: unknown = selected.metadata;
      let sourceLabel = "Dữ liệu hồ sơ đã ký nộp (local)";

      if (selected.pinMode === "pinata") {
        const url = resolveIpfsUrl(selected.ipfsCID);
        if (url) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8_000);
          try {
            const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
            if (res.ok) {
              jsonToHash = await res.json();
              sourceLabel = "Tải trực tiếp từ Pinata IPFS Gateway";
            }
          } catch {
            // Fallback gracefully to submitted canonical metadata
          } finally {
            clearTimeout(timer);
          }
        }
      }

      const { metadataHash: recomputedHash } = await computeMetadataHash(jsonToHash);
      setHashCheck({
        dossierId: selected.id,
        matched: recomputedHash.toLowerCase() === selected.metadataHash.toLowerCase(),
        recomputedHash,
        sourceLabel,
      });
    } finally {
      setVerifyBusy(false);
    }
  }

  function handleRequestRevision() {
    if (!selected) return;
    const updated: PddDossier = {
      ...selected,
      status: "NEEDS_REVISION",
      verifierNote: verifierNote.trim() || "Vui lòng rà soát lại báo cáo MRV và nộp lại hồ sơ.",
      updatedAt: new Date().toISOString(),
    };
    const next = upsertDossier(dossiers, updated);
    setDossiers(next);
    setMintStatus({ kind: "info", message: `Đã trả hồ sơ ${selected.projectId} về trạng thái Cần bổ sung.` });
  }

  async function handleApproveAndMint() {
    if (!selected || mintBusy) return;
    if (!isConnected || !address || !chainId || !publicClient || !writeCreditAddress) {
      setMintStatus({ kind: "error", message: "Vui lòng kết nối ví MetaMask ở mạng Polygon Amoy." });
      return;
    }
    if (!hasVerifierRole) {
      setMintStatus({ kind: "error", message: "Ví hiện tại không có VERIFIER_ROLE trên CarbonCredit1155 (Read-only)." });
      return;
    }
    if (tokenExistsOnChain) {
      setMintStatus({
        kind: "error",
        message: `Token ID #${mintTokenIdInput} đã tồn tại trên Amoy. Hãy đổi sang Token ID mới (vd: 102, 103...).`,
      });
      return;
    }

    let params: ReturnType<typeof parseMintParameters>;
    try {
      params = parseMintParameters({
        to: selected.recipientAddress,
        tokenId: mintTokenIdInput,
        totalAmount: selected.totalAmount,
        vintageYear: selected.vintageYear,
        standardType: selected.standardType,
        bufferBps: selected.bufferBps,
      });
    } catch (err) {
      setMintStatus({ kind: "error", message: err instanceof Error ? err.message : "Tham số đúc lô không hợp lệ." });
      return;
    }

    setMintBusy(true);
    setMintSummary(null);
    let hash: Hash | undefined;
    let knownFailure = false;
    let replaced = false;

    try {
      setMintStatus({ kind: "info", message: "Đang kiểm tra hợp đồng & mô phỏng mintProjectLot..." });
      const code = await publicClient.getBytecode({ address: writeCreditAddress });
      if (!code || code === "0x") {
        throw new Error("Không tìm thấy mã hợp đồng CarbonCredit1155 trên mạng hiện tại.");
      }

      const txArgs = {
        address: writeCreditAddress,
        account: address,
        abi: CARBON_CREDIT_1155_ABI,
        functionName: "mintProjectLot" as const,
        args: [
          params.to,
          params.tokenId,
          params.totalAmount,
          params.vintageYear,
          params.standardType,
          params.bufferBps,
          selected.ipfsCID,
          selected.metadataHash,
        ] as const,
      };
      await publicClient.simulateContract(txArgs);

      const estimatedFees = await publicClient.estimateFeesPerGas();
      const fees = chainId === polygonAmoy.id ? amoyFaucetFees(estimatedFees) : estimatedFees;

      const wallet = getAccount(config);
      if (wallet.address !== address || wallet.chainId !== chainId) {
        throw new Error("Ví hoặc mạng đã thay đổi. Hãy kiểm tra lại trước khi ký.");
      }

      setMintStatus({ kind: "info", message: "Hãy xác nhận giao dịch mintProjectLot trong MetaMask." });
      hash = await writeContractAsync({ ...txArgs, ...fees, chainId });

      setMintStatus({ kind: "info", message: "Đang chờ Polygon Amoy xác nhận đúc lô tín chỉ...", txHash: hash });
      const receipt = await publicClient.waitForTransactionReceipt({
        hash,
        onReplaced: ({ reason, transaction }) => {
          replaced = reason !== "repriced";
          if (!replaced) {
            hash = transaction.hash;
            setMintStatus({ kind: "info", message: "Giao dịch tăng phí gas, đang chờ xác nhận...", txHash: hash });
          }
        },
      });

      if (replaced || receipt.status !== "success") {
        knownFailure = true;
        throw new Error("Giao dịch đúc lô tín chỉ đã bị từ chối hoặc thay thế.");
      }

      const mintedLogs = parseEventLogs({
        abi: CARBON_CREDIT_1155_ABI,
        eventName: "CarbonLotMinted",
        logs: receipt.logs.filter((l) => l.address?.toLowerCase() === writeCreditAddress.toLowerCase()),
      });
      const mintedEvent = mintedLogs[0];

      const circulating = mintedEvent ? mintedEvent.args.circulatingAmount : params.circulatingAmount;
      const buffer = mintedEvent ? mintedEvent.args.bufferAmount : params.bufferAmount;

      const updated: PddDossier = {
        ...selected,
        tokenId: params.tokenId.toString(),
        status: "MINTED",
        verifierNote: verifierNote.trim(),
        mintTxHash: receipt.transactionHash,
        updatedAt: new Date().toISOString(),
      };
      setDossiers(upsertDossier(dossiers, updated));

      setMintSummary({
        txHash: receipt.transactionHash,
        tokenId: params.tokenId.toString(),
        recipient: params.to,
        circulatingAmount: circulating.toString(),
        bufferAmount: buffer.toString(),
      });
      setMintStatus({
        kind: "success",
        message: `Đã đúc thành công Lô #${params.tokenId.toString()} trên Polygon Amoy!`,
        txHash: receipt.transactionHash,
      });

      void queryClient.invalidateQueries({ queryKey: ["readContract"] });
    } catch (cause) {
      const rejected = cause instanceof BaseError && Boolean(cause.walk((e) => e instanceof UserRejectedRequestError));
      const unconfirmed = Boolean(hash) && !knownFailure && !replaced;
      const message = unconfirmed
        ? "Chưa xác nhận được kết quả giao dịch; hãy kiểm tra trên PolygonScan."
        : rejected
          ? "Bạn đã từ chối giao dịch trong MetaMask."
          : cause instanceof BaseError
            ? cause.shortMessage
            : cause instanceof Error
              ? cause.message
              : "Không thể gọi mintProjectLot.";
      setMintStatus({ kind: "error", message, txHash: hash });
    } finally {
      setMintBusy(false);
    }
  }

  async function handleImportCid() {
    const cid = importCidInput.trim();
    if (!cid) return;
    const url = resolveIpfsUrl(cid);
    if (!url) {
      setImportError("CID hoặc IPFS URI không hợp lệ.");
      return;
    }
    setImportBusy(true);
    setImportError("");
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`Gateway trả về HTTP ${res.status}`);
      const json = (await res.json()) as Record<string, unknown>;
      const schemaErrors = validateCarbonMetadata(json);
      if (schemaErrors.length > 0) throw new Error(schemaErrors[0]);

      const props = json.properties as Record<string, unknown>;
      const stdInfo = getStandardInfo(String(props.standard));
      const { canonicalJson, metadataHash } = await computeMetadataHash(json);
      const bufferBps = Math.round(Number(props.permanence_risk_buffer) * 100);
      const nowIso = new Date().toISOString();
      const imported: PddDossier = {
        id: String(props.project_id),
        tokenId: String(Number(mintTokenIdInput) || 103),
        projectId: String(props.project_id),
        projectName: String(json.name ?? props.project_id),
        standard: stdInfo.label,
        standardType: stdInfo.standardType,
        projectType: (props.project_type as PddDossier["projectType"]) ?? "FORESTRY_AFOLU",
        methodology: String(props.methodology ?? ""),
        country: String(props.country ?? "VN"),
        region: String(props.region ?? ""),
        vintageYear: Number(props.vintage_year ?? 2026),
        totalAmount: String(props.total_issued_tCO2e ?? 0),
        bufferBps,
        recipientAddress: String(props.developer) as `0x${string}`,
        developerName: typeof props.developer_name === "string" ? props.developer_name : undefined,
        metadata: json as unknown as PddDossier["metadata"],
        canonicalJson,
        metadataHash,
        ipfsCID: cid.replace(/^ipfs:\/\//, ""),
        pinMode: "pinata",
        status: "PENDING_VERIFICATION",
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const next = upsertDossier(dossiers, imported);
      setDossiers(next);
      selectDossier(imported);
      setImportCidInput("");
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Không nạp được hồ sơ từ IPFS CID.");
    } finally {
      setImportBusy(false);
    }
  }

  let liveSplit: { circulatingAmount: bigint; bufferAmount: bigint } | null = null;
  if (selected) {
    try {
      const p = parseMintParameters({
        to: selected.recipientAddress,
        tokenId: mintTokenIdInput || selected.tokenId,
        totalAmount: selected.totalAmount,
        vintageYear: selected.vintageYear,
        standardType: selected.standardType,
        bufferBps: selected.bufferBps,
      });
      liveSplit = { circulatingAmount: p.circulatingAmount, bufferAmount: p.bufferAmount };
    } catch {
      liveSplit = null;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-carbon-400 uppercase tracking-wider">
            🛡️ Portal 2 · Verifier / VVB Audit &amp; Mint
          </span>
          <h2 className="text-2xl font-bold text-white mt-1">
            Thẩm tra Độc lập Hồ sơ Carbon (VVB)
          </h2>
          <p className="text-sm text-gray-400 mt-1">
            Kiểm tra quyền <code className="text-carbon-300">VERIFIER_ROLE</code>, đối chiếu tính toàn vẹn SHA-256 trên IPFS và ký duyệt <code className="text-carbon-300">mintProjectLot</code>.
          </p>
        </div>

        <Link
          href="/developer"
          className="rounded-xl border border-gray-600 bg-gray-800 px-4 py-2 text-xs font-semibold text-gray-200 hover:border-carbon-500 transition-colors"
        >
          ← Quay lại Portal 1 (Chủ dự án)
        </Link>
      </div>

      {/* KPI 3 cột khớp Wireframe 02 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gray-800 border border-gray-700 rounded-2xl p-5">
          <p className="text-xs text-gray-400">Chờ thẩm tra</p>
          <p className="text-3xl font-bold text-amber-300 mt-2">{String(pendingCount).padStart(2, "0")} hồ sơ</p>
          <p className="text-xs text-gray-400 mt-1">Đang nằm trong hàng đợi VVB</p>
        </div>
        <div className="bg-gray-800 border border-gray-700 rounded-2xl p-5">
          <p className="text-xs text-gray-400">Cần bổ sung</p>
          <p className="text-3xl font-bold text-red-300 mt-2">{String(revisionCount).padStart(2, "0")} hồ sơ</p>
          <p className="text-xs text-gray-400 mt-1">Đã trả lại Chủ dự án chỉnh sửa</p>
        </div>
        <div className="bg-gray-800 border border-gray-700 rounded-2xl p-5">
          <p className="text-xs text-gray-400">Đã phê duyệt &amp; Đúc</p>
          <p className="text-3xl font-bold text-carbon-400 mt-2">{String(mintedCount).padStart(2, "0")} lô</p>
          <p className="text-xs text-gray-400 mt-1">Đã xác nhận on-chain <code className="text-carbon-300">CarbonLotMinted</code></p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Cột trái: Hàng đợi + Quyền VERIFIER_ROLE */}
        <div className="lg:col-span-5 space-y-5">
          {/* Card Kiểm tra Quyền VERIFIER_ROLE */}
          <section className="bg-gray-800 border border-gray-700 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Quyền ký duyệt (<code className="text-carbon-300">VERIFIER_ROLE</code>)</h3>
              <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                !isConnected
                  ? "bg-gray-700 text-gray-300 border-gray-600"
                  : hasVerifierRole
                    ? "bg-carbon-600/20 text-carbon-300 border-carbon-500/40"
                    : "bg-red-500/20 text-red-300 border-red-500/40"
              }`}>
                {!isConnected ? "Chưa kết nối ví" : hasRoleQuery.isLoading ? "Đang kiểm tra..." : hasVerifierRole ? "ĐƯỢC CẤP QUYỀN" : "CHỈ XEM (READ-ONLY)"}
              </span>
            </div>

            {!isConnected ? (
              <p className="text-xs text-amber-200">
                Chế độ chỉ xem. Hãy kết nối ví MetaMask có <code className="text-amber-100">VERIFIER_ROLE</code> để phê duyệt và đúc lô tín chỉ.
              </p>
            ) : hasVerifierRole ? (
              <p className="text-xs text-carbon-300">
                ✅ Ví <span className="font-mono">{shortenAddress(address!)}</span> đã có quyền <code className="text-white">VERIFIER_ROLE</code> trên <code className="text-white">CarbonCredit1155</code>.
              </p>
            ) : (
              <p className="text-xs text-red-200">
                ⚠️ Ví <span className="font-mono">{shortenAddress(address!)}</span> hiện chưa có <code className="text-white">VERIFIER_ROLE</code>. Bạn vẫn xem được hồ sơ ở chế độ Read-only; hãy chuyển sang ví VVB để ký đúc lô.
              </p>
            )}
          </section>

          {/* Hàng đợi hồ sơ */}
          <section className="bg-gray-800 border border-gray-700 rounded-2xl p-5 space-y-3">
            <h3 className="text-base font-semibold text-white">Hàng đợi thẩm tra ({dossiers.length})</h3>
            <div className="space-y-2">
              {dossiers.map((item) => {
                const isSelected = selected?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectDossier(item)}
                    className={`w-full text-left rounded-xl p-3.5 border text-xs transition-colors ${
                      isSelected
                        ? "bg-carbon-600/20 border-carbon-500 text-white"
                        : "bg-gray-900/60 border-gray-700 text-gray-300 hover:border-gray-500"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{item.projectName}</span>
                      <span className="text-[10px] font-mono text-carbon-300">#{item.tokenId}</span>
                    </div>
                    <p className="text-[11px] text-gray-400 mt-1">
                      {item.projectId} · {item.standard} · {item.totalAmount} tCO₂e
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Nạp hồ sơ từ IPFS CID thật */}
            <div className="pt-3 border-t border-gray-700 space-y-2">
              <label htmlFor="vvb-import-cid" className="block text-xs font-medium text-gray-300">
                Hoặc nạp hồ sơ từ Pinata IPFS CID
              </label>
              <div className="flex gap-2">
                <input
                  id="vvb-import-cid"
                  type="text"
                  value={importCidInput}
                  onChange={(e) => setImportCidInput(e.target.value)}
                  placeholder="Qm... hoặc bafy..."
                  className="flex-1 rounded-lg border border-gray-600 bg-gray-900 px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-carbon-500"
                />
                <button
                  type="button"
                  onClick={() => void handleImportCid()}
                  disabled={importBusy || !importCidInput.trim()}
                  className="rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {importBusy ? "Đang tải..." : "Nạp CID"}
                </button>
              </div>
              {importError && <p className="text-xs text-red-300">{importError}</p>}
            </div>
          </section>
        </div>

        {/* Cột phải: Chi tiết hồ sơ, Check SHA-256 & Đúc lô */}
        <section className="lg:col-span-7 bg-gray-800 border border-gray-700 rounded-2xl p-6 space-y-5">
          {!selected ? (
            <p className="text-sm text-gray-400">Chưa có hồ sơ nào trong hàng đợi.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-700 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-white">{selected.projectName}</h3>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {selected.projectId} · {selected.region}, {selected.country} · {selected.standard} · Vintage {selected.vintageYear}
                  </p>
                </div>
                <span className="text-xs font-mono bg-gray-900 border border-gray-700 px-2.5 py-1 rounded-lg text-gray-200">
                  Owner: {shortenAddress(selected.recipientAddress)}
                </span>
              </div>

              {/* Kiểm tra SHA-256 */}
              <div className="rounded-xl border border-gray-700 bg-gray-900/60 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">Đối chiếu tính toàn vẹn SHA-256 &amp; IPFS</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowJson((v) => !v)}
                      className="text-[11px] text-gray-300 hover:text-white underline"
                    >
                      {showJson ? "Ẩn Metadata JSON" : "Xem Metadata JSON"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleVerifySha256()}
                      disabled={verifyBusy}
                      className="rounded-lg bg-carbon-600/25 border border-carbon-500/50 px-3 py-1 text-[11px] font-semibold text-carbon-300 hover:bg-carbon-600/35"
                    >
                      {verifyBusy ? "Đang băm..." : "🔍 Kiểm tra tính toàn vẹn SHA-256"}
                    </button>
                  </div>
                </div>

                <div>
                  <p className="text-[10px] text-gray-400 uppercase">IPFS CID ({selected.pinMode})</p>
                  <p className="font-mono text-carbon-300 break-all">{selected.ipfsCID}</p>
                </div>

                <div>
                  <p className="text-[10px] text-gray-400 uppercase">SHA-256 trong hồ sơ (metadataHash)</p>
                  <p className="font-mono text-gray-200 break-all">{selected.metadataHash}</p>
                </div>

                {hashCheck && hashCheck.dossierId === selected.id && (
                  <div className={`rounded-lg border p-3 ${
                    hashCheck.matched
                      ? "border-carbon-500/50 bg-carbon-500/10 text-carbon-200"
                      : "border-red-500/50 bg-red-500/10 text-red-200"
                  }`}>
                    <p className="font-semibold">
                      {hashCheck.matched ? "✅ SHA-256 KHỚP HOÀN TOÀN" : "❌ SHA-256 KHÔNG KHỚP"} ({hashCheck.sourceLabel})
                    </p>
                    <p className="font-mono text-[11px] break-all mt-1">{hashCheck.recomputedHash}</p>
                  </div>
                )}

                {showJson && (
                  <pre className="text-[10px] font-mono bg-gray-950 border border-gray-800 rounded-lg p-3 max-h-48 overflow-auto text-gray-300">
                    {JSON.stringify(selected.metadata, null, 2)}
                  </pre>
                )}
              </div>

              {/* Token ID & Phân bổ 85% / 15% */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-gray-900/60 border border-gray-700 rounded-xl p-3">
                  <label htmlFor="vvb-mint-token-id" className="block text-[10px] text-gray-400 uppercase">
                    Token ID đúc on-chain
                  </label>
                  <input
                    id="vvb-mint-token-id"
                    type="number"
                    min={1}
                    value={mintTokenIdInput}
                    onChange={(e) => setMintTokenIdInput(e.target.value)}
                    className="mt-1 w-full rounded bg-gray-800 border border-gray-600 px-2.5 py-1 font-mono text-sm text-white"
                  />
                  {parsedMintTokenId !== undefined && (
                    <p className={`text-[10px] mt-1 ${tokenExistsOnChain ? "text-amber-300" : "text-carbon-400"}`}>
                      {tokenExistsOnChain ? "⚠️ Đã tồn tại trên Amoy" : "✓ Token ID trống"}
                    </p>
                  )}
                </div>

                <div className="bg-gray-900/60 border border-gray-700 rounded-xl p-3">
                  <p className="text-[10px] text-gray-400 uppercase">
                    Về ví Chủ dự án ({((10000 - selected.bufferBps) / 100).toFixed(0)}%)
                  </p>
                  <p className="text-xl font-bold text-carbon-400 mt-1">
                    {liveSplit ? `${liveSplit.circulatingAmount.toString()} EVCC` : "—"}
                  </p>
                </div>

                <div className="bg-gray-900/60 border border-gray-700 rounded-xl p-3">
                  <p className="text-[10px] text-gray-400 uppercase">
                    Khóa Buffer Pool ({(selected.bufferBps / 100).toFixed(0)}%)
                  </p>
                  <p className="text-xl font-bold text-amber-300 mt-1">
                    {liveSplit ? `${liveSplit.bufferAmount.toString()} EVCC` : "—"}
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="vvb-note" className="block text-xs font-medium text-gray-300">
                  Ghi chú thẩm tra VVB
                </label>
                <textarea
                  id="vvb-note"
                  rows={2}
                  value={verifierNote}
                  onChange={(e) => setVerifierNote(e.target.value)}
                  className="trading-input resize-none"
                />
              </div>

              {mintStatus && (
                <div
                  role="status"
                  className={`rounded-xl border p-3.5 text-xs ${
                    mintStatus.kind === "success"
                      ? "border-carbon-500/50 bg-carbon-500/10 text-carbon-200"
                      : mintStatus.kind === "error"
                        ? "border-red-500/50 bg-red-500/10 text-red-200"
                        : "border-amber-500/50 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  <p>{mintStatus.message}</p>
                  {mintStatus.txHash && (
                    <a
                      href={`https://amoy.polygonscan.com/tx/${mintStatus.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block mt-1 font-mono text-carbon-300 underline"
                    >
                      Xem Tx trên PolygonScan Amoy ↗
                    </a>
                  )}
                </div>
              )}

              {mintSummary && (
                <div className="rounded-xl border border-carbon-500/50 bg-emerald-950/50 p-4 text-xs space-y-2">
                  <p className="font-bold text-carbon-300">🎉 Đã phân bổ Token #{mintSummary.tokenId} on-chain thành công</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-gray-900/70 rounded-lg p-2.5">
                      <p className="text-gray-400">Chuyển Chủ dự án ({shortenAddress(mintSummary.recipient)})</p>
                      <p className="text-base font-bold text-white">{mintSummary.circulatingAmount} EVCC ({((10000 - selected.bufferBps) / 100).toFixed(0)}%)</p>
                    </div>
                    <div className="bg-gray-900/70 rounded-lg p-2.5">
                      <p className="text-gray-400">Khóa vào Buffer Pool Vault</p>
                      <p className="text-base font-bold text-amber-300">{mintSummary.bufferAmount} EVCC ({(selected.bufferBps / 100).toFixed(0)}%)</p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleRequestRevision}
                  disabled={mintBusy}
                  className="rounded-xl border border-gray-600 bg-gray-900 hover:border-amber-400 px-4 py-2.5 text-sm font-semibold text-gray-200 transition-colors"
                >
                  Yêu cầu bổ sung
                </button>
                <button
                  type="button"
                  onClick={() => void handleApproveAndMint()}
                  disabled={mintBusy || !isConnected || !hasVerifierRole || tokenExistsOnChain}
                  className="flex-1 rounded-xl bg-carbon-600 hover:bg-carbon-500 disabled:bg-gray-700 disabled:text-gray-400 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
                >
                  {mintBusy
                    ? "Đang gửi giao dịch mintProjectLot..."
                    : !isConnected
                      ? "Kết nối ví Verifier để đúc"
                      : !hasVerifierRole
                        ? "Ví không có quyền VERIFIER_ROLE"
                        : tokenExistsOnChain
                          ? `Token #${mintTokenIdInput} đã tồn tại — đổi ID`
                          : "Phê duyệt & Đúc Lô Tín chỉ"}
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
