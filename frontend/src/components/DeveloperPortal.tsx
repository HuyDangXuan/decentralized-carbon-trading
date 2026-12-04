"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { isAddress } from "viem";
import { useAccount } from "wagmi";
import { polygonAmoy } from "wagmi/chains";
import { useAmoyCreditLot } from "../hooks/useCarbonCredit";
import {
  buildCarbonMetadata,
  DEFAULT_BUFFER_BPS,
  getStandardInfo,
  MAX_BUFFER_BPS,
  MIN_BUFFER_BPS,
  parseMintParameters,
  pinMetadataToIpfs,
  PROJECT_TYPE_OPTIONS,
  STANDARD_OPTIONS,
  validateCarbonMetadata,
  type CarbonCreditMetadata,
  type CarbonStandardName,
  type PinMetadataResponse,
  type ProjectTypeCode,
} from "../lib/ipfs";
import { loadDossiers, upsertDossier, type PddDossier } from "../lib/pddStore";

const STATUS_BADGES: Record<PddDossier["status"], { label: string; cls: string }> = {
  PENDING_VERIFICATION: { label: "Chờ VVB thẩm tra", cls: "bg-amber-500/20 text-amber-300 border-amber-500/40" },
  NEEDS_REVISION: { label: "Cần bổ sung", cls: "bg-red-500/20 text-red-300 border-red-500/40" },
  MINTED: { label: "Đã đúc on-chain", cls: "bg-carbon-600/20 text-carbon-300 border-carbon-500/40" },
};

export function DeveloperPortal() {
  const { address, chainId, isConnected } = useAccount();
  const readChainId = chainId ?? polygonAmoy.id;

  const [tokenIdInput, setTokenIdInput] = useState("102");
  const [projectId, setProjectId] = useState("VN-FOR-2026-102");
  const [projectName, setProjectName] = useState("Trồng rừng phòng hộ Tây Bắc (Đợt 2)");
  const [standard, setStandard] = useState<CarbonStandardName>("Verra VCS");
  const [projectType, setProjectType] = useState<ProjectTypeCode>("FORESTRY_AFOLU");
  const [methodology, setMethodology] = useState("VM0015 - Avoided Unplanned Deforestation");
  const [country, setCountry] = useState("VN");
  const [region, setRegion] = useState("Sơn La");
  const [vintageYear, setVintageYear] = useState("2026");
  const [totalIssued, setTotalIssued] = useState("1000");
  const [bufferBps, setBufferBps] = useState(DEFAULT_BUFFER_BPS);
  const [developerAddress, setDeveloperAddress] = useState("0xF6dD392EE535fdeDC37C0f3517b3795806f0B5d5");
  const [developerName, setDeveloperName] = useState("Công ty TNHH Trồng Rừng Xanh Tây Bắc");
  const [mrvNotes, setMrvNotes] = useState("Báo cáo kiểm kê phát thải định kỳ MRV & hồ sơ PDD sẵn sàng đối chiếu.");

  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState("");
  const [pinResult, setPinResult] = useState<PinMetadataResponse | null>(null);
  const [builtMetadata, setBuiltMetadata] = useState<CarbonCreditMetadata | null>(null);
  const [submitMessage, setSubmitMessage] = useState("");
  const [showJson, setShowJson] = useState(false);

  const [dossiers, setDossiers] = useState<PddDossier[]>([]);

  useEffect(() => {
    void loadDossiers().then(setDossiers);
  }, []);

  let parsedTokenId: bigint | undefined;
  try {
    if (/^\d+$/.test(tokenIdInput.trim())) parsedTokenId = BigInt(tokenIdInput.trim());
  } catch {
    parsedTokenId = undefined;
  }

  const { data: existingLot } = useAmoyCreditLot(parsedTokenId, readChainId);
  const tokenAlreadyExists = Boolean(
    existingLot && (existingLot.totalIssued > 0n || existingLot.projectDeveloper !== "0x0000000000000000000000000000000000000000"),
  );

  // Tính nhẩm phân bổ 85% / 15%
  let previewSplit: { circulatingAmount: bigint; bufferAmount: bigint } | null = null;
  let formValidationError = "";
  try {
    const stdInfo = getStandardInfo(standard);
    const parsed = parseMintParameters({
      to: developerAddress,
      tokenId: tokenIdInput,
      totalAmount: totalIssued,
      vintageYear: Number(vintageYear),
      standardType: stdInfo.standardType,
      bufferBps,
    });
    previewSplit = {
      circulatingAmount: parsed.circulatingAmount,
      bufferAmount: parsed.bufferAmount,
    };
  } catch (err) {
    formValidationError = err instanceof Error ? err.message : "Thông số không hợp lệ.";
  }

  async function handlePinMetadata(e: FormEvent) {
    e.preventDefault();
    setPinBusy(true);
    setPinError("");
    setSubmitMessage("");

    try {
      const metadata = buildCarbonMetadata({
        tokenId: tokenIdInput.trim(),
        projectId,
        projectName,
        standard,
        projectType,
        methodology,
        country,
        region,
        vintageYear: Number(vintageYear),
        totalIssuedTco2e: totalIssued.trim(),
        bufferPoolBps: bufferBps,
        developerAddress: developerAddress.trim(),
        developerName,
        mrvNotes,
      });

      const schemaErrors = validateCarbonMetadata(metadata);
      if (schemaErrors.length > 0) {
        throw new Error(schemaErrors[0]);
      }

      const pinned = await pinMetadataToIpfs(metadata);
      setBuiltMetadata(metadata);
      setPinResult(pinned);
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Không tạo/ghim được Metadata IPFS.");
      setPinResult(null);
    } finally {
      setPinBusy(false);
    }
  }

  function handleSubmitToVerifier() {
    if (!pinResult || !builtMetadata) return;
    if (!isAddress(developerAddress.trim())) {
      setPinError("Địa chỉ ví nhận tín chỉ không hợp lệ.");
      return;
    }

    const stdInfo = getStandardInfo(standard);
    const nowIso = new Date().toISOString();
    const dossier: PddDossier = {
      id: builtMetadata.properties.project_id,
      tokenId: tokenIdInput.trim(),
      projectId: builtMetadata.properties.project_id,
      projectName: projectName.trim(),
      standard,
      standardType: stdInfo.standardType,
      projectType,
      methodology: methodology.trim(),
      country: country.trim().toUpperCase(),
      region: region.trim(),
      vintageYear: Number(vintageYear),
      totalAmount: totalIssued.trim(),
      bufferBps,
      recipientAddress: developerAddress.trim() as `0x${string}`,
      developerName: developerName.trim() || undefined,
      mrvNotes: mrvNotes.trim() || undefined,
      metadata: builtMetadata,
      canonicalJson: pinResult.canonicalJson,
      metadataHash: pinResult.metadataHash,
      ipfsCID: pinResult.ipfsCID,
      pinMode: pinResult.mode,
      status: "PENDING_VERIFICATION",
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const next = upsertDossier(dossiers, dossier);
    setDossiers(next);
    setSubmitMessage(
      `Đã nộp hồ sơ ${dossier.projectId} (Token #${dossier.tokenId}) sang hàng đợi Thẩm tra VVB!`,
    );
  }

  function loadForRevision(dossier: PddDossier) {
    setTokenIdInput(dossier.tokenId);
    setProjectId(dossier.projectId);
    setProjectName(dossier.projectName);
    setStandard(dossier.standard);
    setProjectType(dossier.projectType);
    setMethodology(dossier.methodology);
    setCountry(dossier.country);
    setRegion(dossier.region);
    setVintageYear(String(dossier.vintageYear));
    setTotalIssued(dossier.totalAmount);
    setBufferBps(dossier.bufferBps);
    setDeveloperAddress(dossier.recipientAddress);
    setDeveloperName(dossier.developerName ?? "");
    setMrvNotes(dossier.mrvNotes ?? "");
    setPinResult(null);
    setBuiltMetadata(null);
    setSubmitMessage("");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-carbon-400 uppercase tracking-wider">
            📁 Portal 1 · Project Developer &amp; Pinata IPFS
          </span>
          <h2 className="text-2xl font-bold text-white mt-1">
            Hồ sơ Dự án Tín chỉ Carbon (PDD &amp; MRV)
          </h2>
          <p className="text-sm text-gray-400 mt-1">
            Chuẩn hóa siêu dữ liệu theo <code className="text-carbon-300">METADATA_SCHEMA.json</code>, băm toàn vẹn{" "}
            <code className="text-carbon-300">SHA-256 bytes32</code>, ghim IPFS và chuyển sang VVB thẩm định.
          </p>
        </div>

        <Link
          href="/verifier"
          className="rounded-xl border border-carbon-500/50 bg-carbon-600/15 px-4 py-2 text-xs font-semibold text-carbon-300 hover:bg-carbon-600/25 transition-colors"
        >
          Mở Portal 2 (Thẩm tra VVB) →
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form soạn hồ sơ PDD */}
        <section className="lg:col-span-7 bg-gray-800 border border-gray-700 rounded-2xl p-6 space-y-5">
          <div>
            <h3 className="text-lg font-semibold text-white">Thông tin hồ sơ dự án &amp; MRV</h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Các trường được kiểm tra chặt chẽ trước khi băm SHA-256 và ghim lên Pinata IPFS.
            </p>
          </div>

          <form onSubmit={handlePinMetadata} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="dev-project-id" className="block text-xs font-medium text-gray-300">
                  Mã dự án (project_id)
                </label>
                <input
                  id="dev-project-id"
                  type="text"
                  value={projectId}
                  onChange={(e) => {
                    setProjectId(e.target.value);
                    setPinResult(null);
                  }}
                  className="trading-input font-mono"
                  placeholder="VN-FOR-2026-102"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="dev-token-id" className="block text-xs font-medium text-gray-300">
                    Token ID dự kiến
                  </label>
                  {parsedTokenId !== undefined && (
                    <span className={`text-[11px] font-medium ${tokenAlreadyExists ? "text-amber-300" : "text-carbon-400"}`}>
                      {tokenAlreadyExists ? "⚠️ ID đã tồn tại trên Amoy" : "✓ Sẵn sàng đúc"}
                    </span>
                  )}
                </div>
                <input
                  id="dev-token-id"
                  type="number"
                  min={1}
                  value={tokenIdInput}
                  onChange={(e) => setTokenIdInput(e.target.value)}
                  className="trading-input font-mono"
                  placeholder="102"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="dev-project-name" className="block text-xs font-medium text-gray-300">
                Tên dự án giảm phát thải
              </label>
              <input
                id="dev-project-name"
                type="text"
                value={projectName}
                onChange={(e) => {
                  setProjectName(e.target.value);
                  setPinResult(null);
                }}
                className="trading-input"
                placeholder="Trồng rừng phòng hộ Tây Bắc"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="dev-standard" className="block text-xs font-medium text-gray-300">
                  Tiêu chuẩn chứng nhận
                </label>
                <select
                  id="dev-standard"
                  value={standard}
                  onChange={(e) => {
                    setStandard(e.target.value as CarbonStandardName);
                    setPinResult(null);
                  }}
                  className="trading-input"
                >
                  {STANDARD_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.label}>
                      {opt.label} (type #{opt.standardType})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="dev-project-type" className="block text-xs font-medium text-gray-300">
                  Lĩnh vực (project_type)
                </label>
                <select
                  id="dev-project-type"
                  value={projectType}
                  onChange={(e) => {
                    setProjectType(e.target.value as ProjectTypeCode);
                    setPinResult(null);
                  }}
                  className="trading-input"
                >
                  {PROJECT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="dev-methodology" className="block text-xs font-medium text-gray-300">
                  Phương pháp luận (Methodology)
                </label>
                <input
                  id="dev-methodology"
                  type="text"
                  value={methodology}
                  onChange={(e) => {
                    setMethodology(e.target.value);
                    setPinResult(null);
                  }}
                  className="trading-input"
                  required
                />
              </div>
              <div>
                <label htmlFor="dev-vintage" className="block text-xs font-medium text-gray-300">
                  Năm Vintage
                </label>
                <input
                  id="dev-vintage"
                  type="number"
                  min={2000}
                  max={2100}
                  value={vintageYear}
                  onChange={(e) => {
                    setVintageYear(e.target.value);
                    setPinResult(null);
                  }}
                  className="trading-input font-mono"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="dev-country" className="block text-xs font-medium text-gray-300">
                  Quốc gia (ISO-2)
                </label>
                <input
                  id="dev-country"
                  type="text"
                  maxLength={2}
                  value={country}
                  onChange={(e) => {
                    setCountry(e.target.value.toUpperCase());
                    setPinResult(null);
                  }}
                  className="trading-input font-mono uppercase"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="dev-region" className="block text-xs font-medium text-gray-300">
                  Khu vực / Tỉnh thành
                </label>
                <input
                  id="dev-region"
                  type="text"
                  value={region}
                  onChange={(e) => {
                    setRegion(e.target.value);
                    setPinResult(null);
                  }}
                  className="trading-input"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="dev-amount" className="block text-xs font-medium text-gray-300">
                  Sản lượng đề nghị đúc (tCO₂e)
                </label>
                <input
                  id="dev-amount"
                  type="number"
                  min={1}
                  step={1}
                  value={totalIssued}
                  onChange={(e) => {
                    setTotalIssued(e.target.value);
                    setPinResult(null);
                  }}
                  className="trading-input font-mono"
                  required
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="dev-buffer" className="block text-xs font-medium text-gray-300">
                    Quỹ dự phòng Buffer Pool
                  </label>
                  <span className="text-xs font-mono text-amber-300">{(bufferBps / 100).toFixed(2)}% ({bufferBps} bps)</span>
                </div>
                <input
                  id="dev-buffer"
                  type="range"
                  min={MIN_BUFFER_BPS}
                  max={MAX_BUFFER_BPS}
                  step={100}
                  value={bufferBps}
                  onChange={(e) => {
                    setBufferBps(Number(e.target.value));
                    setPinResult(null);
                  }}
                  className="mt-3 w-full accent-carbon-500"
                />
              </div>
            </div>

            {/* Phân bổ dự kiến */}
            {previewSplit && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-gray-700 bg-gray-900/60 p-3.5 text-xs">
                <div>
                  <p className="text-gray-400">Tín chỉ lưu hành dự kiến ({((10000 - bufferBps) / 100).toFixed(0)}%)</p>
                  <p className="text-lg font-bold text-carbon-400 mt-0.5">{previewSplit.circulatingAmount.toString()} EVCC</p>
                </div>
                <div>
                  <p className="text-gray-400">Khóa Buffer Pool Vault ({(bufferBps / 100).toFixed(0)}%)</p>
                  <p className="text-lg font-bold text-amber-300 mt-0.5">{previewSplit.bufferAmount.toString()} EVCC</p>
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="dev-wallet" className="block text-xs font-medium text-gray-300">
                  Địa chỉ ví nhận tín chỉ (Project Owner)
                </label>
                {isConnected && address && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeveloperAddress(address);
                      setPinResult(null);
                    }}
                    className="text-[11px] text-carbon-400 hover:underline"
                  >
                    Dùng ví đang kết nối
                  </button>
                )}
              </div>
              <input
                id="dev-wallet"
                type="text"
                value={developerAddress}
                onChange={(e) => {
                  setDeveloperAddress(e.target.value);
                  setPinResult(null);
                }}
                className="trading-input font-mono text-xs"
                placeholder="0x..."
                required
              />
            </div>

            <div>
              <label htmlFor="dev-org" className="block text-xs font-medium text-gray-300">
                Tên tổ chức phát triển (tuỳ chọn)
              </label>
              <input
                id="dev-org"
                type="text"
                value={developerName}
                onChange={(e) => {
                  setDeveloperName(e.target.value);
                  setPinResult(null);
                }}
                className="trading-input"
              />
            </div>

            <div>
              <label htmlFor="dev-notes" className="block text-xs font-medium text-gray-300">
                Tài liệu &amp; Ghi chú MRV
              </label>
              <textarea
                id="dev-notes"
                rows={2}
                value={mrvNotes}
                onChange={(e) => {
                  setMrvNotes(e.target.value);
                  setPinResult(null);
                }}
                className="trading-input resize-none"
              />
            </div>

            {(formValidationError || pinError) && (
              <p role="alert" className="text-xs text-red-300">
                {pinError || formValidationError}
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={pinBusy || Boolean(formValidationError)}
                className="flex-1 rounded-xl border border-carbon-500/60 bg-carbon-600/20 hover:bg-carbon-600/30 disabled:opacity-50 px-4 py-2.5 text-sm font-semibold text-carbon-200 transition-colors"
              >
                {pinBusy ? "Đang tính SHA-256 & Ghim IPFS..." : "1. Ghim IPFS & Tính SHA-256"}
              </button>

              <button
                type="button"
                onClick={handleSubmitToVerifier}
                disabled={!pinResult || !builtMetadata}
                className="flex-1 rounded-xl bg-carbon-600 hover:bg-carbon-500 disabled:bg-gray-700 disabled:text-gray-400 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
              >
                2. Nộp hồ sơ thẩm tra VVB
              </button>
            </div>

            {submitMessage && (
              <div role="status" className="rounded-xl border border-carbon-500/50 bg-carbon-500/10 p-3 text-xs text-carbon-200 flex items-center justify-between gap-3">
                <span>{submitMessage}</span>
                <Link href="/verifier" className="font-semibold text-carbon-300 underline whitespace-nowrap">
                  Mở VVB Portal ↗
                </Link>
              </div>
            )}
          </form>
        </section>

        {/* Kết quả IPFS & Hàng đợi hồ sơ của Chủ dự án */}
        <section className="lg:col-span-5 space-y-5">
          {/* Tiến độ & Kết quả IPFS */}
          <div className="bg-gray-800 border border-gray-700 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-white">Tiến độ &amp; Chứng thực IPFS</h3>

            <ol className="space-y-3 text-xs">
              <li className="flex items-start gap-2.5">
                <span className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold ${
                  !formValidationError ? "bg-carbon-600 text-white" : "bg-gray-700 text-gray-400"
                }`}>
                  1
                </span>
                <div>
                  <p className="font-semibold text-white">Chuẩn hóa Metadata JSON Schema</p>
                  <p className="text-gray-400">
                    {!formValidationError ? "Đạt chuẩn trường bắt buộc và tỷ lệ Buffer Pool." : formValidationError}
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-2.5">
                <span className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold ${
                  pinResult ? "bg-carbon-600 text-white" : "bg-gray-700 text-gray-400"
                }`}>
                  2
                </span>
                <div>
                  <p className="font-semibold text-white">Ghim Pinata IPFS &amp; Tính SHA-256</p>
                  <p className="text-gray-400">
                    {pinResult
                      ? pinResult.mode === "pinata"
                        ? "Đã ghim lên Pinata IPFS thật."
                        : "Đã tạo Mock CID mô phỏng local (chưa cấu hình PINATA_JWT)."
                      : "Bấm nút (1) để tạo IPFS CID và mã băm bytes32."}
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-2.5">
                <span className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold ${
                  submitMessage ? "bg-carbon-600 text-white" : "bg-gray-700 text-gray-400"
                }`}>
                  3
                </span>
                <div>
                  <p className="font-semibold text-white">Nộp hồ sơ sang VVB Portal</p>
                  <p className="text-gray-400">VVB sẽ đối chiếu SHA-256 và ký đúc <code className="text-carbon-300">mintProjectLot</code>.</p>
                </div>
              </li>
            </ol>

            {pinResult && (
              <div className="space-y-3 pt-3 border-t border-gray-700 text-xs">
                {pinResult.warning && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                    ⚠️ {pinResult.warning}
                  </div>
                )}

                <div className="bg-gray-900/70 rounded-xl p-3 space-y-2">
                  <div>
                    <p className="text-[10px] uppercase text-gray-400">IPFS CID</p>
                    <p className="font-mono text-carbon-300 break-all">{pinResult.ipfsCID}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-gray-400">SHA-256 Integrity Hash (bytes32)</p>
                    <p className="font-mono text-gray-200 break-all">{pinResult.metadataHash}</p>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => setShowJson((v) => !v)}
                      className="text-[11px] text-gray-300 hover:text-white underline"
                    >
                      {showJson ? "Ẩn JSON" : "Xem JSON chuẩn hóa"}
                    </button>
                    <a
                      href={pinResult.gatewayUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-carbon-400 hover:underline"
                    >
                      Mở IPFS Gateway ↗
                    </a>
                  </div>
                </div>

                {showJson && builtMetadata && (
                  <pre className="text-[10px] font-mono bg-gray-950 border border-gray-800 rounded-xl p-3 max-h-56 overflow-auto text-gray-300">
                    {JSON.stringify(builtMetadata, null, 2)}
                  </pre>
                )}
              </div>
            )}
          </div>

          {/* Danh sách hồ sơ đã tạo */}
          <div className="bg-gray-800 border border-gray-700 rounded-2xl p-6 space-y-3">
            <h3 className="text-base font-semibold text-white">Hồ sơ đã nộp ({dossiers.length})</h3>
            <div className="space-y-2.5">
              {dossiers.map((item) => {
                const badge = STATUS_BADGES[item.status];
                return (
                  <div key={item.id} className="rounded-xl border border-gray-700 bg-gray-900/60 p-3.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {item.projectId} · Lô #{item.tokenId}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] border ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-gray-300">{item.projectName}</p>
                    <p className="text-[11px] text-gray-400">
                      {item.totalAmount} tCO₂e · {item.standard} · Vintage {item.vintageYear}
                    </p>
                    {item.verifierNote && (
                      <p className="text-[11px] text-amber-200 bg-amber-500/10 rounded p-2">
                        Ghi chú VVB: {item.verifierNote}
                      </p>
                    )}
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => loadForRevision(item)}
                        className="text-[11px] text-carbon-400 hover:underline"
                      >
                        Nạp vào biểu mẫu
                      </button>
                      {item.mintTxHash && (
                        <a
                          href={`https://amoy.polygonscan.com/tx/${item.mintTxHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-mono text-carbon-300 underline"
                        >
                          PolygonScan ↗
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
