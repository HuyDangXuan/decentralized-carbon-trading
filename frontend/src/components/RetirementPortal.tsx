"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BaseError, UserRejectedRequestError, isHex, type Hash } from "viem";
import { useAccount, useConfig, usePublicClient, useReadContracts, useWriteContract } from "wagmi";
import { getAccount } from "wagmi/actions";
import { polygonAmoy } from "wagmi/chains";
import { CARBON_CREDIT_1155_ABI, getContractAddresses } from "../contracts";
import { amoyFaucetFees } from "../contracts/faucet";
import { useAmoyCreditLot, useCreditBalance, useCreditURI, useTokenCID } from "../hooks/useCarbonCredit";
import { parseTokenId } from "../lib/orders";
import { buildQrSvgPath, encodeQrMatrix } from "../lib/qrCode";
import {
  buildBlockExplorerTxUrl,
  buildRetirementCertificate,
  formatRetirementReason,
  getCarbonStandardLabel,
  parseCombinedRetirementReason,
  parseRetiredEventFromLogs,
  parseRetirementAmount,
  resolveIpfsUrl,
  type RetirementCertificate,
} from "../lib/retirement";

const BENCHMARK_RETIRE_TX: Hash = "0x007c649d04977c061b132081743af2a23b0ec55a1af116b8a1064f217b4e128e";
const DEFAULT_TOKEN_IDS = ["101", "102", "103"];

interface OperationState {
  scope: string;
  status: "wallet" | "pending" | "success" | "error" | "unconfirmed";
  message: string;
  hash?: Hash;
}

interface IpfsMetadataPreview {
  name?: string;
  description?: string;
  standard?: string;
  vintage_year?: number | string;
  project_id?: string;
  attributes?: Array<{ trait_type?: string; value?: string | number }>;
  raw?: unknown;
}

function shortenAddress(value: string) {
  return value.length > 12 ? `${value.slice(0, 6)}...${value.slice(-4)}` : value;
}

function shortenHash(value: string) {
  return value.length > 16 ? `${value.slice(0, 10)}...${value.slice(-8)}` : value;
}

function formatViTimestamp(iso: string) {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function RetirementPortal() {
  const { address, chainId, isConnected } = useAccount();
  const config = useConfig();
  const queryClient = useQueryClient();
  const publicClient = usePublicClient({ chainId });
  const amoyPublicClient = usePublicClient({ chainId: polygonAmoy.id });
  const { writeContractAsync } = useWriteContract();

  const [knownTokenIds, setKnownTokenIds] = useState<string[]>(DEFAULT_TOKEN_IDS);
  const [tokenIdInput, setTokenIdInput] = useState("101");
  const [amountInput, setAmountInput] = useState("10");
  const [beneficiaryInput, setBeneficiaryInput] = useState("Đại học Điện Lực (EPU)");
  const [reasonInput, setReasonInput] = useState("Bù đắp phát thải vận hành ESG năm 2026");

  const [busy, setBusy] = useState(false);
  const inProgress = useRef(false);
  const [operation, setOperation] = useState<OperationState>();

  const [certificates, setCertificates] = useState<RetirementCertificate[]>([]);
  const [activeCertificate, setActiveCertificate] = useState<RetirementCertificate | null>(null);
  const [lookupTxInput, setLookupTxInput] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");

  const [metadataPreview, setMetadataPreview] = useState<IpfsMetadataPreview | null>(null);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [metadataError, setMetadataError] = useState("");
  const [showRawJson, setShowRawJson] = useState(false);

  const contracts = getContractAddresses(chainId);
  const creditAddress = contracts?.carbonCredit1155;
  const readChainId = chainId ?? polygonAmoy.id;
  const readCreditAddress = getContractAddresses(readChainId)?.carbonCredit1155;
  const scope = `${address ?? ""}:${chainId ?? ""}`;
  const visibleOperation = operation?.scope === scope ? operation : undefined;

  let selectedTokenId: bigint | undefined;
  try {
    selectedTokenId = parseTokenId(tokenIdInput.trim() || "0");
  } catch {
    selectedTokenId = undefined;
  }

  // Quét nhanh số dư các tokenId đang theo dõi
  const portfolioContracts = useMemo(() => {
    if (!creditAddress || !address) return [];
    return knownTokenIds
      .map((idStr) => {
        try {
          return parseTokenId(idStr);
        } catch {
          return undefined;
        }
      })
      .filter((id): id is bigint => id !== undefined)
      .map((id) => ({
        address: creditAddress,
        abi: CARBON_CREDIT_1155_ABI,
        chainId,
        functionName: "balanceOf" as const,
        args: [address, id] as const,
      }));
  }, [creditAddress, address, chainId, knownTokenIds]);

  const portfolioBalances = useReadContracts({
    contracts: portfolioContracts,
    query: { enabled: portfolioContracts.length > 0 },
  });

  const { data: selectedBalance, isLoading: loadingBalance } = useCreditBalance(address, selectedTokenId, chainId);
  const { data: lotDetails, isLoading: loadingLot } = useAmoyCreditLot(selectedTokenId, readChainId);
  const { data: tokenCid } = useTokenCID(selectedTokenId, readChainId);
  const { data: tokenUri } = useCreditURI(selectedTokenId, readChainId);

  const ipfsSource = (tokenCid && tokenCid.trim()) || (tokenUri && tokenUri.trim()) || "";
  const ipfsGatewayUrl = useMemo(() => resolveIpfsUrl(ipfsSource), [ipfsSource]);

  useEffect(() => {
    if (!ipfsGatewayUrl) {
      setMetadataPreview(null);
      setMetadataError("");
      setMetadataLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    setMetadataLoading(true);
    setMetadataError("");
    fetch(ipfsGatewayUrl, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as Record<string, unknown>;
        const attrs = Array.isArray(json.attributes)
          ? (json.attributes as Array<{ trait_type?: string; value?: string | number }>)
          : undefined;
        setMetadataPreview({
          name: typeof json.name === "string" ? json.name : undefined,
          description: typeof json.description === "string" ? json.description : undefined,
          standard: typeof json.standard === "string" ? json.standard : undefined,
          vintage_year: typeof json.vintage_year === "number" || typeof json.vintage_year === "string" ? json.vintage_year : undefined,
          project_id: typeof json.project_id === "string" ? json.project_id : undefined,
          attributes: attrs,
          raw: json,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) {
          setMetadataError("IPFS Gateway phản hồi chậm; bấm link bên trên để mở trực tiếp.");
        } else {
          setMetadataError(err instanceof Error ? err.message : "Không tải được metadata IPFS.");
        }
        setMetadataPreview(null);
      })
      .finally(() => {
        clearTimeout(timer);
        setMetadataLoading(false);
      });

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [ipfsGatewayUrl]);

  const lotExists = Boolean(
    lotDetails && (lotDetails.totalIssued > 0n || lotDetails.projectDeveloper !== "0x0000000000000000000000000000000000000000"),
  );

  // Tính toán xem trước số dư sau khi đốt
  let parsedAmountPreview: bigint | undefined;
  let amountValidationError = "";
  try {
    parsedAmountPreview = parseRetirementAmount(amountInput, selectedBalance);
  } catch (err) {
    amountValidationError = err instanceof Error ? err.message : "Số lượng không hợp lệ.";
  }

  const remainingAfterRetire =
    selectedBalance !== undefined && parsedAmountPreview !== undefined && selectedBalance >= parsedAmountPreview
      ? selectedBalance - parsedAmountPreview
      : undefined;

  const sampleExplorerUrl = buildBlockExplorerTxUrl(BENCHMARK_RETIRE_TX, polygonAmoy.id);
  const displayedCertificate: RetirementCertificate | null = activeCertificate;
  const qrTargetUrl = displayedCertificate ? displayedCertificate.explorerUrl : sampleExplorerUrl;

  const qrSvg = useMemo(() => {
    try {
      return buildQrSvgPath(encodeQrMatrix(qrTargetUrl), 2);
    } catch {
      return null;
    }
  }, [qrTargetUrl]);

  function ensureKnownToken(tokenStr: string) {
    if (!knownTokenIds.includes(tokenStr)) {
      setKnownTokenIds((prev) => [...prev, tokenStr]);
    }
  }

  function invalidateCreditQueries() {
    void queryClient.invalidateQueries({
      queryKey: ["readContract"],
      predicate: ({ queryKey }) => {
        const req = queryKey[1] as { address?: string } | undefined;
        return Boolean(creditAddress && req?.address?.toLowerCase() === creditAddress.toLowerCase());
      },
    });
    void queryClient.invalidateQueries({ queryKey: ["readContracts"] });
  }

  async function handleRetireSubmit(e: FormEvent) {
    e.preventDefault();
    if (inProgress.current) return;
    if (!isConnected || !address || !chainId || !publicClient) {
      setOperation({ scope, status: "error", message: "Vui lòng kết nối ví MetaMask trước khi tiêu hủy." });
      return;
    }
    if (!creditAddress) {
      setOperation({ scope, status: "error", message: "Chưa cấu hình địa chỉ CarbonCredit1155 cho mạng hiện tại." });
      return;
    }
    if (selectedTokenId === undefined) {
      setOperation({ scope, status: "error", message: "Token ID không hợp lệ." });
      return;
    }

    let amountToBurn: bigint;
    let combinedReason: string;
    try {
      amountToBurn = parseRetirementAmount(amountInput, selectedBalance);
      combinedReason = formatRetirementReason(beneficiaryInput, reasonInput);
    } catch (err) {
      setOperation({ scope, status: "error", message: err instanceof Error ? err.message : "Dữ liệu không hợp lệ." });
      return;
    }

    inProgress.current = true;
    setBusy(true);
    let hash: Hash | undefined;
    let knownFailure = false;
    let replaced = false;

    try {
      setOperation({ scope, status: "wallet", message: "Đang mô phỏng giao dịch tiêu hủy trên blockchain…" });
      const code = await publicClient.getBytecode({ address: creditAddress });
      if (!code || code === "0x") {
        throw new Error("Địa chỉ CarbonCredit1155 không chứa hợp đồng trên mạng đang chọn.");
      }

      const txArgs = {
        address: creditAddress,
        account: address,
        abi: CARBON_CREDIT_1155_ABI,
        functionName: "retireCarbonCredit" as const,
        args: [selectedTokenId, amountToBurn, combinedReason] as const,
      };
      await publicClient.simulateContract(txArgs);

      const estimatedFees = await publicClient.estimateFeesPerGas();
      const fees = chainId === polygonAmoy.id ? amoyFaucetFees(estimatedFees) : estimatedFees;

      const wallet = getAccount(config);
      if (wallet.address !== address || wallet.chainId !== chainId) {
        throw new Error("Ví hoặc mạng đã thay đổi. Hãy kiểm tra lại trước khi ký.");
      }

      setOperation({ scope, status: "wallet", message: "Vui lòng xác nhận giao dịch tiêu hủy trong MetaMask." });
      hash = await writeContractAsync({
        ...txArgs,
        ...fees,
        chainId,
      });

      setOperation({ scope, status: "pending", message: "Đang chờ xác nhận giao dịch trên Polygon Amoy…", hash });
      const receipt = await publicClient.waitForTransactionReceipt({
        hash,
        onReplaced: ({ reason, transaction }) => {
          replaced = reason !== "repriced";
          if (!replaced) {
            hash = transaction.hash;
            setOperation({ scope, status: "pending", message: "Giao dịch tăng phí gas, đang chờ xác nhận…", hash });
          }
        },
      });

      if (replaced || receipt.status !== "success") {
        knownFailure = true;
        throw new Error(replaced ? "Giao dịch tiêu hủy đã bị thay thế hoặc hủy." : "Blockchain đã từ chối giao dịch tiêu hủy.");
      }

      const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
      const decodedEvent = parseRetiredEventFromLogs(receipt.logs, creditAddress);

      const burnedAmount = decodedEvent?.amount ?? amountToBurn;
      const onChainReason = decodedEvent?.retirementReason ?? combinedReason;
      const parsedReason = parseCombinedRetirementReason(onChainReason);

      const cert = buildRetirementCertificate({
        tokenId: decodedEvent?.tokenId ?? selectedTokenId,
        amount: burnedAmount,
        beneficiaryName: parsedReason.beneficiary ?? beneficiaryInput.trim(),
        beneficiaryWallet: decodedEvent?.beneficiary ?? address,
        operatorWallet: decodedEvent?.operator ?? address,
        reason: parsedReason.reason,
        rawReasonOnChain: onChainReason,
        chainId,
        contractAddress: creditAddress,
        txHash: receipt.transactionHash,
        blockNumber: receipt.blockNumber,
        blockTimestampSec: block.timestamp,
        standardType: lotExists ? lotDetails?.standardType : undefined,
        vintageYear: lotExists ? Number(lotDetails?.vintageYear) : undefined,
        projectName: metadataPreview?.name,
      });

      ensureKnownToken(selectedTokenId.toString());
      setCertificates((prev) => [cert, ...prev.filter((item) => item.txHash !== cert.txHash)]);
      setActiveCertificate(cert);
      invalidateCreditQueries();

      setOperation({
        scope,
        status: "success",
        message: `Đã tiêu hủy vĩnh viễn ${burnedAmount.toString()} EVCC (#${selectedTokenId.toString()}) và xuất chứng nhận ${cert.certificateCode}.`,
        hash: receipt.transactionHash,
      });
    } catch (cause) {
      const rejected = cause instanceof BaseError && Boolean(cause.walk((err) => err instanceof UserRejectedRequestError));
      const unconfirmed = Boolean(hash) && !knownFailure && !replaced;
      const message = unconfirmed
        ? "Chưa xác nhận được kết quả. Hãy kiểm tra TxHash trên PolygonScan trước khi gửi lại."
        : rejected
          ? "Bạn đã từ chối ký giao dịch tiêu hủy trong MetaMask."
          : cause instanceof BaseError
            ? cause.shortMessage
            : cause instanceof Error
              ? cause.message
              : "Không thể thực hiện tiêu hủy tín chỉ.";
      setOperation({ scope, status: unconfirmed ? "unconfirmed" : "error", message, hash });
    } finally {
      inProgress.current = false;
      setBusy(false);
    }
  }

  async function lookupCertificateByTx(targetTx: string) {
    const trimmed = targetTx.trim();
    if (!isHex(trimmed) || trimmed.length !== 66) {
      setLookupError("TxHash phải là chuỗi hex 66 ký tự (0x...).");
      return;
    }
    const client = publicClient ?? amoyPublicClient;
    const targetChainId = chainId ?? polygonAmoy.id;
    const targetCredit = getContractAddresses(targetChainId)?.carbonCredit1155 ?? getContractAddresses(polygonAmoy.id)?.carbonCredit1155;
    if (!client || !targetCredit) {
      setLookupError("Chưa sẵn sàng RPC hoặc địa chỉ CarbonCredit1155.");
      return;
    }

    setLookupBusy(true);
    setLookupError("");
    try {
      const receipt = await client.getTransactionReceipt({ hash: trimmed });
      if (receipt.status !== "success") {
        throw new Error("Giao dịch này đã thất bại (reverted) trên blockchain.");
      }
      const event = parseRetiredEventFromLogs(receipt.logs, targetCredit);
      if (!event) {
        throw new Error("Không tìm thấy sự kiện CarbonCreditsRetired trong giao dịch này.");
      }
      const block = await client.getBlock({ blockNumber: receipt.blockNumber });
      const parsed = parseCombinedRetirementReason(event.retirementReason);
      const cert = buildRetirementCertificate({
        tokenId: event.tokenId,
        amount: event.amount,
        beneficiaryName: parsed.beneficiary ?? shortenAddress(event.beneficiary),
        beneficiaryWallet: event.beneficiary,
        operatorWallet: event.operator,
        reason: parsed.reason,
        rawReasonOnChain: event.retirementReason,
        chainId: targetChainId,
        contractAddress: targetCredit,
        txHash: receipt.transactionHash,
        blockNumber: receipt.blockNumber,
        blockTimestampSec: block.timestamp,
      });
      setActiveCertificate(cert);
      setCertificates((prev) => [cert, ...prev.filter((item) => item.txHash !== cert.txHash)]);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Không tra cứu được giao dịch.");
    } finally {
      setLookupBusy(false);
    }
  }

  function downloadCertificateJson(cert: RetirementCertificate) {
    const json = JSON.stringify(cert, null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${cert.certificateCode}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Tiêu đề trang */}
      <div className="no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-carbon-400 uppercase tracking-wider">
            🌿 Portal 4 · ESG Retirement &amp; Verification
          </span>
          <h2 className="text-2xl font-bold text-white mt-1">
            Tiêu hủy Tín chỉ &amp; Chứng nhận ESG
          </h2>
          <p className="text-sm text-gray-400 mt-1">
            Đốt vĩnh viễn tín chỉ EVCC on-chain theo chuẩn FR-14 để bù đắp phát thải và xuất chứng nhận có mã QR truy xuất PolygonScan.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void lookupCertificateByTx(BENCHMARK_RETIRE_TX)}
          disabled={lookupBusy}
          className="rounded-lg border border-gray-600 bg-gray-800 px-3 py-2 text-xs font-medium text-gray-200 hover:border-carbon-500 hover:text-white transition-colors disabled:opacity-50"
        >
          {lookupBusy ? "Đang tải..." : "🔍 Tải mẫu giao dịch Amoy thật"}
        </button>
      </div>

      {/* 3 KPI cards khớp Wireframe 04 */}
      <div className="no-print grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gray-800 border border-gray-700 rounded-2xl p-5">
          <p className="text-xs font-medium text-gray-400">EVCC khả dụng (Lô #{tokenIdInput || "—"})</p>
          <p className="text-3xl font-bold text-white mt-2">
            {!isConnected ? "—" : loadingBalance ? "..." : selectedBalance !== undefined ? `${selectedBalance.toString()} EVCC` : "—"}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {metadataPreview?.name ?? (lotExists ? `${getCarbonStandardLabel(lotDetails!.standardType)} · Vintage ${lotDetails!.vintageYear}` : "Kết nối ví để xem số dư")}
          </p>
        </div>

        <div className="bg-gray-800 border border-gray-700 rounded-2xl p-5">
          <p className="text-xs font-medium text-gray-400">Tổng đã tiêu hủy của lô</p>
          <p className="text-3xl font-bold text-carbon-400 mt-2">
            {loadingLot ? "..." : lotExists && lotDetails ? `${lotDetails.totalRetired.toString()} tCO₂e` : "—"}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {lotExists && lotDetails
              ? `Lưu hành: ${lotDetails.circulatingSupply.toString()} · Buffer Pool: ${lotDetails.bufferPoolAmount.toString()} (${Number(lotDetails.bufferPoolBps) / 100}%)`
              : "Đọc trực tiếp từ getLotDetails()"}
          </p>
        </div>

        <div className="bg-gray-800 border border-gray-700 rounded-2xl p-5">
          <p className="text-xs font-medium text-gray-400">Chứng nhận ESG trong phiên</p>
          <p className="text-3xl font-bold text-white mt-2">
            {String(certificates.length).padStart(2, "0")} tài liệu
          </p>
          <p className="text-xs text-gray-400 mt-1">
            Có mã QR trỏ thẳng PolygonScan Amoy
          </p>
        </div>
      </div>

      {/* Danh mục lô tín chỉ & Chi tiết on-chain + IPFS Preview */}
      <section className="no-print bg-gray-800/80 border border-gray-700 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Danh mục Lô tín chỉ &amp; Hồ sơ IPFS</h3>
            <p className="text-xs text-gray-400">Chọn lô tín chỉ đang sở hữu hoặc nhập Token ID mới để kiểm tra thông số trước khi tiêu hủy.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {knownTokenIds.map((idStr, idx) => {
              const balanceEntry = portfolioBalances.data?.[idx];
              const balText = balanceEntry?.status === "success" ? `${(balanceEntry.result as bigint).toString()} EVCC` : null;
              const selected = tokenIdInput === idStr;
              return (
                <button
                  key={idStr}
                  type="button"
                  onClick={() => setTokenIdInput(idStr)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors ${
                    selected
                      ? "bg-carbon-600/25 border-carbon-500 text-carbon-300 font-semibold"
                      : "bg-gray-900/60 border-gray-700 text-gray-300 hover:border-gray-500"
                  }`}
                >
                  #{idStr}{balText !== null ? ` · ${balText}` : ""}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Thông số lô từ getLotDetails */}
          <div className="bg-gray-900/60 border border-gray-700/80 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-300">
                Thông số On-chain (<code className="text-carbon-300">getLotDetails</code>)
              </span>
              {lotExists && lotDetails && (
                <span className={`text-[11px] px-2 py-0.5 rounded-full border ${
                  lotDetails.isActive
                    ? "bg-carbon-600/20 text-carbon-300 border-carbon-500/40"
                    : "bg-red-500/20 text-red-300 border-red-500/40"
                }`}>
                  {lotDetails.isActive ? "Đang lưu hành" : "Tạm khóa"}
                </span>
              )}
            </div>

            {!readCreditAddress ? (
              <p className="text-xs text-amber-300">Chưa cấu hình địa chỉ CarbonCredit1155 trên mạng hiện tại.</p>
            ) : loadingLot ? (
              <p className="text-xs text-gray-400">Đang tải thông tin lô #{tokenIdInput}…</p>
            ) : !lotExists || !lotDetails ? (
              <p className="text-xs text-gray-400">Không tìm thấy thông tin lô #{tokenIdInput} trên hợp đồng này.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="bg-gray-800/80 rounded-lg p-2.5">
                  <p className="text-[10px] text-gray-400 uppercase">Tiêu chuẩn</p>
                  <p className="font-semibold text-white mt-0.5">{getCarbonStandardLabel(lotDetails.standardType)}</p>
                </div>
                <div className="bg-gray-800/80 rounded-lg p-2.5">
                  <p className="text-[10px] text-gray-400 uppercase">Năm Vintage</p>
                  <p className="font-semibold text-white mt-0.5">{lotDetails.vintageYear}</p>
                </div>
                <div className="bg-gray-800/80 rounded-lg p-2.5">
                  <p className="text-[10px] text-gray-400 uppercase">Tổng phát hành</p>
                  <p className="font-semibold text-white mt-0.5">{lotDetails.totalIssued.toString()} tCO₂e</p>
                </div>
                <div className="bg-gray-800/80 rounded-lg p-2.5">
                  <p className="text-[10px] text-gray-400 uppercase">Đang lưu hành</p>
                  <p className="font-semibold text-carbon-300 mt-0.5">{lotDetails.circulatingSupply.toString()} tCO₂e</p>
                </div>
                <div className="bg-gray-800/80 rounded-lg p-2.5">
                  <p className="text-[10px] text-gray-400 uppercase">Buffer Pool</p>
                  <p className="font-semibold text-amber-300 mt-0.5">
                    {lotDetails.bufferPoolAmount.toString()} ({Number(lotDetails.bufferPoolBps) / 100}%)
                  </p>
                </div>
                <div className="bg-gray-800/80 rounded-lg p-2.5">
                  <p className="text-[10px] text-gray-400 uppercase">Chủ dự án</p>
                  <p className="font-mono text-gray-200 mt-0.5">{shortenAddress(lotDetails.projectDeveloper)}</p>
                </div>
              </div>
            )}
          </div>

          {/* Metadata IPFS Preview */}
          <div className="bg-gray-900/60 border border-gray-700/80 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-gray-300">Hồ sơ Metadata IPFS</span>
              <div className="flex items-center gap-2">
                {metadataPreview?.raw !== undefined && (
                  <button
                    type="button"
                    onClick={() => setShowRawJson((v) => !v)}
                    className="text-[11px] text-gray-400 hover:text-white underline"
                  >
                    {showRawJson ? "Xem tóm tắt" : "Xem JSON"}
                  </button>
                )}
                {ipfsGatewayUrl && (
                  <a
                    href={ipfsGatewayUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-carbon-400 hover:underline"
                  >
                    Mở IPFS Gateway ↗
                  </a>
                )}
              </div>
            </div>

            {ipfsSource ? (
              <p className="text-[11px] font-mono text-gray-400 break-all">{ipfsSource}</p>
            ) : (
              <p className="text-xs text-gray-500">Chưa có IPFS CID cho lô này.</p>
            )}

            {metadataLoading && <p className="text-xs text-gray-400">Đang tải metadata từ IPFS…</p>}
            {metadataError && <p className="text-xs text-amber-300">{metadataError}</p>}

            {metadataPreview && !showRawJson && (
              <div className="text-xs space-y-1.5 pt-1">
                {metadataPreview.name && <p className="font-semibold text-white">{metadataPreview.name}</p>}
                {metadataPreview.description && <p className="text-gray-300 line-clamp-2">{metadataPreview.description}</p>}
                {metadataPreview.attributes && metadataPreview.attributes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {metadataPreview.attributes.slice(0, 4).map((attr, idx) => (
                      <span key={idx} className="text-[10px] bg-gray-800 border border-gray-700 rounded px-2 py-0.5 text-gray-300">
                        {attr.trait_type}: <strong className="text-white">{String(attr.value)}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {metadataPreview?.raw !== undefined && showRawJson && (
              <pre className="text-[10px] font-mono bg-gray-950 border border-gray-800 rounded-lg p-2.5 max-h-36 overflow-auto text-gray-300">
                {JSON.stringify(metadataPreview.raw, null, 2)}
              </pre>
            )}
          </div>
        </div>
      </section>

      {/* Hai cột chính: Form Tiêu hủy (Trái) & Chứng nhận ESG + QR (Phải) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Tiêu hủy */}
        <section className="no-print lg:col-span-6 bg-gray-800 border border-gray-700 rounded-2xl p-6 space-y-5">
          <div>
            <h3 className="text-lg font-semibold text-white">Tạo yêu cầu tiêu hủy vĩnh viễn</h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Gọi trực tiếp <code className="text-carbon-300">retireCarbonCredit(tokenId, amount, reason)</code> trên CarbonCredit1155.
            </p>
          </div>

          <form onSubmit={handleRetireSubmit} className="space-y-4">
            <div>
              <label htmlFor="retire-token-id" className="block text-xs font-medium text-gray-300">
                Token ID lô tín chỉ
              </label>
              <input
                id="retire-token-id"
                type="number"
                min={0}
                value={tokenIdInput}
                onChange={(e) => {
                  setTokenIdInput(e.target.value);
                  if (/^\d+$/.test(e.target.value)) ensureKnownToken(e.target.value);
                }}
                className="trading-input font-mono"
                placeholder="101"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="retire-amount" className="block text-xs font-medium text-gray-300">
                    Số lượng cần hủy (tCO₂e)
                  </label>
                  {selectedBalance !== undefined && selectedBalance > 0n && (
                    <button
                      type="button"
                      onClick={() => setAmountInput(selectedBalance.toString())}
                      className="text-[11px] text-carbon-400 hover:underline"
                    >
                      Dùng tối đa ({selectedBalance.toString()})
                    </button>
                  )}
                </div>
                <input
                  id="retire-amount"
                  type="number"
                  min={1}
                  step={1}
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="trading-input font-mono"
                  placeholder="10"
                  required
                />
              </div>

              <div>
                <p className="block text-xs font-medium text-gray-300">Số dư dự kiến sau giao dịch</p>
                <div className="mt-1 rounded-lg border border-gray-700 bg-gray-900/70 px-3 py-2 text-sm font-mono text-gray-200">
                  {remainingAfterRetire !== undefined ? `${remainingAfterRetire.toString()} EVCC` : "—"}
                </div>
              </div>
            </div>

            {amountValidationError && isConnected && (
              <p role="alert" className="text-xs text-red-300">{amountValidationError}</p>
            )}

            <div>
              <label htmlFor="retire-beneficiary" className="block text-xs font-medium text-gray-300">
                Đơn vị thụ hưởng (Beneficiary)
              </label>
              <input
                id="retire-beneficiary"
                type="text"
                maxLength={120}
                value={beneficiaryInput}
                onChange={(e) => setBeneficiaryInput(e.target.value)}
                className="trading-input"
                placeholder="Ví dụ: Tập đoàn Điện lực Việt Nam (EVN)"
                required
              />
            </div>

            <div>
              <label htmlFor="retire-reason" className="block text-xs font-medium text-gray-300">
                Lý do bù đắp phát thải (ESG Reason)
              </label>
              <textarea
                id="retire-reason"
                rows={3}
                maxLength={360}
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                className="trading-input resize-none"
                placeholder="Ví dụ: Bù đắp phát thải Scope 1-2 cho báo cáo ESG năm 2026"
                required
              />
              <p className="text-[11px] text-gray-400 mt-1">
                Chuỗi ghi nhận on-chain:{" "}
                <code className="text-gray-300">
                  [{beneficiaryInput.trim() || "..."}] {reasonInput.trim() || "..."}
                </code>
              </p>
            </div>

            {/* Cảnh báo không thể hoàn tác */}
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              <p className="font-semibold text-amber-100">⚠️ Tiêu hủy vĩnh viễn (Irreversible Burn)</p>
              <p className="mt-1">
                {parsedAmountPreview !== undefined ? `${parsedAmountPreview.toString()} EVCC` : "Số tín chỉ này"} sẽ bị đốt vĩnh viễn vào địa chỉ{" "}
                <code className="text-amber-100">0x000...000</code>, không thể chuyển nhượng hoặc khôi phục lại.
              </p>
            </div>

            {visibleOperation && (
              <div
                role="status"
                className={`rounded-xl border p-3.5 text-xs ${
                  visibleOperation.status === "success"
                    ? "border-carbon-500/50 bg-carbon-500/10 text-carbon-200"
                    : visibleOperation.status === "error"
                      ? "border-red-500/50 bg-red-500/10 text-red-200"
                      : "border-amber-500/50 bg-amber-500/10 text-amber-200"
                }`}
              >
                <p>{visibleOperation.message}</p>
                {visibleOperation.hash && (
                  <a
                    href={buildBlockExplorerTxUrl(visibleOperation.hash, chainId)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block mt-1 font-mono text-carbon-300 underline"
                  >
                    Xem biên nhận trên Explorer ({shortenHash(visibleOperation.hash)}) ↗
                  </a>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !isConnected || !creditAddress || Boolean(amountValidationError)}
              className="w-full rounded-xl bg-red-600 hover:bg-red-500 disabled:bg-gray-700 disabled:text-gray-400 px-4 py-3 text-sm font-semibold text-white transition-colors"
            >
              {busy
                ? "Đang xử lý giao dịch..."
                : !isConnected
                  ? "Kết nối ví MetaMask để tiêu hủy"
                  : "Xác nhận Tiêu hủy Vĩnh viễn"}
            </button>
          </form>

          {/* Tra cứu TxHash on-chain */}
          <div className="pt-4 border-t border-gray-700 space-y-2">
            <label htmlFor="lookup-tx" className="block text-xs font-medium text-gray-300">
              Tra cứu chứng nhận từ TxHash đã tiêu hủy
            </label>
            <div className="flex gap-2">
              <input
                id="lookup-tx"
                type="text"
                value={lookupTxInput}
                onChange={(e) => setLookupTxInput(e.target.value)}
                placeholder="0x..."
                className="flex-1 rounded-lg border border-gray-600 bg-gray-900 px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-carbon-500"
              />
              <button
                type="button"
                onClick={() => void lookupCertificateByTx(lookupTxInput)}
                disabled={lookupBusy || !lookupTxInput.trim()}
                className="rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Tra cứu
              </button>
            </div>
            {lookupError && <p className="text-xs text-red-300">{lookupError}</p>}
          </div>
        </section>

        {/* Chứng nhận ESG Card (Printable + QR) */}
        <section className="lg:col-span-6 space-y-4">
          <div
            id="esg-certificate-card"
            className="rounded-2xl border border-gray-700 bg-white text-gray-900 shadow-xl overflow-hidden print:shadow-none print:border-gray-300"
          >
            {/* Header xanh đậm kiểu chứng chỉ ESG */}
            <div className="bg-emerald-950 text-white px-6 py-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold tracking-widest text-emerald-300 uppercase">
                  🛡️ CARBONCHAIN / ESG OFFSET CERTIFICATE
                </p>
                <h3 className="text-xl font-bold mt-1">Chứng nhận bù đắp phát thải</h3>
              </div>
              <span
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                  displayedCertificate
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                    : "bg-amber-400/20 text-amber-200 border border-amber-300/40"
                }`}
              >
                {displayedCertificate ? "XÁC THỰC ON-CHAIN" : "MẪU MINH HỌA"}
              </span>
            </div>

            <div className="p-6 space-y-5">
              {/* Số lượng & Mã chứng nhận */}
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-gray-200 pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    {displayedCertificate ? `Mã chứng nhận: ${displayedCertificate.certificateCode}` : "MẪU MINH HỌA · CHƯA PHÁT HÀNH"}
                  </p>
                  <p className="text-4xl font-extrabold text-emerald-950 mt-1">
                    {displayedCertificate ? displayedCertificate.amountTco2e : "50"} <span className="text-2xl">tCO₂e</span>
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">Số lượng tín chỉ carbon đã đốt vĩnh viễn</p>
                </div>

                {/* QR Code SVG trỏ PolygonScan */}
                <div className="flex flex-col items-center">
                  <div className="p-2 bg-white border border-gray-200 rounded-xl">
                    {qrSvg ? (
                      <svg
                        role="img"
                        aria-label={`Mã QR tra cứu giao dịch ${displayedCertificate?.txHash ?? BENCHMARK_RETIRE_TX}`}
                        viewBox={`0 0 ${qrSvg.viewBoxSize} ${qrSvg.viewBoxSize}`}
                        className="w-28 h-28"
                      >
                        <rect width={qrSvg.viewBoxSize} height={qrSvg.viewBoxSize} fill="#ffffff" />
                        <path d={qrSvg.path} fill="#062c22" />
                      </svg>
                    ) : (
                      <div className="w-28 h-28 flex items-center justify-center text-[10px] text-gray-400">QR Error</div>
                    )}
                  </div>
                  <span className="text-[10px] text-gray-500 mt-1">Quét mã xem trên PolygonScan</span>
                </div>
              </div>

              {/* Thông tin chi tiết */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-gray-50 rounded-lg p-3">
                  <dt className="text-gray-500">Đơn vị thụ hưởng</dt>
                  <dd className="font-semibold text-gray-900 mt-0.5">
                    {displayedCertificate ? displayedCertificate.beneficiaryName : "Đại học Điện Lực (EPU)"}
                  </dd>
                </div>
                <div className="bg-gray-50 rounded-lg p-3">
                  <dt className="text-gray-500">Ví thực hiện</dt>
                  <dd className="font-mono font-semibold text-gray-900 mt-0.5 break-all">
                    {displayedCertificate ? shortenAddress(displayedCertificate.beneficiaryWallet) : shortenAddress(address ?? "0x6Ea660D087C90c8ff915E2646a5A282a53Cd8694")}
                  </dd>
                </div>
                <div className="bg-gray-50 rounded-lg p-3 sm:col-span-2">
                  <dt className="text-gray-500">Lý do bù đắp phát thải</dt>
                  <dd className="font-medium text-gray-900 mt-0.5">
                    {displayedCertificate ? displayedCertificate.reason : "Bù đắp phát thải cho báo cáo ESG năm 2026."}
                  </dd>
                </div>
                <div className="bg-gray-50 rounded-lg p-3">
                  <dt className="text-gray-500">Lô tín chỉ / Chuẩn</dt>
                  <dd className="font-semibold text-gray-900 mt-0.5">
                    Token #{displayedCertificate ? displayedCertificate.tokenId : tokenIdInput || "101"} ·{" "}
                    {displayedCertificate ? displayedCertificate.standard : "Verra VCS"}
                    {displayedCertificate?.vintageYear ? ` (${displayedCertificate.vintageYear})` : ""}
                  </dd>
                </div>
                <div className="bg-gray-50 rounded-lg p-3">
                  <dt className="text-gray-500">Thời gian xác nhận Block</dt>
                  <dd className="font-semibold text-gray-900 mt-0.5">
                    {displayedCertificate
                      ? `${formatViTimestamp(displayedCertificate.blockTimestampIso)} (#${displayedCertificate.blockNumber})`
                      : "Mạng Polygon Amoy (Chain ID 80002)"}
                  </dd>
                </div>
              </dl>

              {/* TxHash footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-200 text-xs">
                <div>
                  <span className="text-gray-500">TxHash: </span>
                  <span className="font-mono font-medium text-gray-800">
                    {shortenHash(displayedCertificate ? displayedCertificate.txHash : BENCHMARK_RETIRE_TX)}
                  </span>
                </div>
                <a
                  href={qrTargetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-emerald-700 hover:underline"
                >
                  Đối chiếu PolygonScan ↗
                </a>
              </div>
            </div>
          </div>

          {/* Hành động In / Lưu PDF & Tải JSON */}
          <div className="no-print flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!displayedCertificate}
              className="flex-1 rounded-xl bg-carbon-600 hover:bg-carbon-500 disabled:bg-gray-700 disabled:text-gray-400 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
            >
              🖨️ In / Lưu PDF Chứng nhận
            </button>
            <button
              type="button"
              onClick={() => displayedCertificate && downloadCertificateJson(displayedCertificate)}
              disabled={!displayedCertificate}
              className="flex-1 rounded-xl border border-gray-600 bg-gray-800 hover:border-carbon-500 disabled:opacity-50 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
            >
              ⬇️ Tải chứng nhận JSON
            </button>
          </div>

          {!displayedCertificate && (
            <p className="no-print text-xs text-gray-400 text-center">
              Nút In / Lưu PDF và Tải JSON sẽ mở khóa sau khi giao dịch tiêu hủy được xác nhận hoặc khi bạn tải một TxHash thật ở trên.
            </p>
          )}

          {/* Danh sách chứng nhận đã tạo trong phiên */}
          {certificates.length > 0 && (
            <div className="no-print bg-gray-800 border border-gray-700 rounded-2xl p-4 space-y-2">
              <h4 className="text-xs font-semibold text-gray-300 uppercase">Lịch sử chứng nhận trong phiên</h4>
              <div className="space-y-2">
                {certificates.map((cert) => (
                  <button
                    key={cert.txHash}
                    type="button"
                    onClick={() => setActiveCertificate(cert)}
                    className={`w-full text-left rounded-xl p-3 border text-xs transition-colors flex items-center justify-between gap-3 ${
                      activeCertificate?.txHash === cert.txHash
                        ? "bg-carbon-600/20 border-carbon-500 text-white"
                        : "bg-gray-900/60 border-gray-700 text-gray-300 hover:border-gray-500"
                    }`}
                  >
                    <div>
                      <p className="font-semibold">
                        {cert.certificateCode} · {cert.amountTco2e} tCO₂e (#{cert.tokenId})
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">{cert.beneficiaryName}</p>
                    </div>
                    <span className="font-mono text-[11px] text-carbon-400">{shortenHash(cert.txHash)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
