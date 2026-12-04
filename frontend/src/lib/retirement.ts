/**
 * Helpers chuẩn hóa dữ liệu tiêu hủy tín chỉ (ESG Retirement FR-14) và xuất chứng nhận.
 */

import { isAddress, parseEventLogs, type Address, type Hex, type Log } from "viem";
import { polygonAmoy, sepolia } from "viem/chains";
import { CARBON_CREDIT_1155_ABI } from "../contracts/CarbonCredit1155ABI";

export const MAX_UINT128 = (1n << 128n) - 1n;
export const DEFAULT_IPFS_GATEWAY = "https://gateway.pinata.cloud/ipfs/";

export const CARBON_STANDARD_LABELS: Record<number, string> = {
  0: "Verra VCS",
  1: "Gold Standard",
  2: "CDM",
  3: "Vietnam VCM",
};

export function getCarbonStandardLabel(standardType: number): string {
  return CARBON_STANDARD_LABELS[standardType] ?? `Chuẩn #${standardType}`;
}

/** Kiểm tra và chuyển đổi số lượng cần tiêu hủy (số nguyên dương <= uint128 & <= số dư). */
export function parseRetirementAmount(value: string, availableBalance?: bigint): bigint {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error("Số lượng tiêu hủy phải là số nguyên dương (tCO2e).");
  }
  const amount = BigInt(trimmed);
  if (amount < 1n || amount > MAX_UINT128) {
    throw new Error("Số lượng tiêu hủy vượt giới hạn uint128 hoặc bằng 0.");
  }
  if (availableBalance !== undefined && amount > availableBalance) {
    throw new Error(`Số dư khả dụng chỉ còn ${availableBalance.toString()} EVCC.`);
  }
  return amount;
}

/** Chuẩn hóa chuỗi lý do tiêu hủy gắn tên đơn vị thụ hưởng theo chuẩn kiểm toán ESG. */
export function formatRetirementReason(beneficiary: string, reason: string): string {
  const cleanBeneficiary = beneficiary.trim().replace(/[\r\n]+/g, " ");
  const cleanReason = reason.trim().replace(/[\r\n]+/g, " ");
  if (!cleanBeneficiary) {
    throw new Error("Vui lòng nhập tên Đơn vị thụ hưởng.");
  }
  if (!cleanReason) {
    throw new Error("Vui lòng nhập Lý do bù đắp phát thải.");
  }
  if (cleanBeneficiary.length > 120) {
    throw new Error("Tên Đơn vị thụ hưởng tối đa 120 ký tự.");
  }
  if (cleanReason.length > 360) {
    throw new Error("Lý do bù đắp tối đa 360 ký tự.");
  }
  return `[${cleanBeneficiary}] ${cleanReason}`;
}

/** Tách ngược `[Beneficiary] Reason` từ chuỗi on-chain trong event `CarbonCreditsRetired`. */
export function parseCombinedRetirementReason(raw: string): { beneficiary?: string; reason: string } {
  const match = raw.match(/^\[([^\]]+)\]\s*(.+)$/);
  if (!match) return { reason: raw };
  return { beneficiary: match[1].trim(), reason: match[2].trim() };
}

/** Tạo URL tra cứu giao dịch trên Block Explorer tương ứng (mặc định Polygon Amoy). */
export function buildBlockExplorerTxUrl(txHash: string, chainId: number = polygonAmoy.id): string {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    throw new Error("Mã giao dịch TxHash không hợp lệ.");
  }
  if (chainId === sepolia.id) {
    return `https://sepolia.etherscan.io/tx/${txHash}`;
  }
  return `https://amoy.polygonscan.com/tx/${txHash}`;
}

/** Chuyển đổi IPFS URI / CID thành HTTP Gateway URL an toàn. */
export function resolveIpfsUrl(cidOrUri: string, gateway = DEFAULT_IPFS_GATEWAY): string | null {
  const trimmed = cidOrUri.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("ipfs://")) {
    const path = trimmed.slice("ipfs://".length).replace(/^ipfs\//, "");
    return path ? `${gateway}${path}` : null;
  }
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
    } catch {
      return null;
    }
  }
  if (/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(trimmed)) {
    return `${gateway}${trimmed}`;
  }
  return null;
}

export interface DecodedRetirementEvent {
  tokenId: bigint;
  beneficiary: Address;
  operator: Address;
  amount: bigint;
  retirementReason: string;
}

/** Trích xuất sự kiện `CarbonCreditsRetired` từ transaction receipt logs. */
export function parseRetiredEventFromLogs(
  logs: readonly Log[],
  contractAddress: Address,
): DecodedRetirementEvent | null {
  if (!isAddress(contractAddress)) return null;
  const target = contractAddress.toLowerCase();
  const matchingLogs = logs.filter((log) => log.address?.toLowerCase() === target);
  const parsed = parseEventLogs({
    abi: CARBON_CREDIT_1155_ABI,
    eventName: "CarbonCreditsRetired",
    logs: matchingLogs as Log[],
  });
  const first = parsed[0];
  if (!first) return null;
  return {
    tokenId: first.args.tokenId,
    beneficiary: first.args.beneficiary,
    operator: first.args.operator,
    amount: first.args.amount,
    retirementReason: first.args.retirementReason,
  };
}

export function buildCertificateCode(tokenId: bigint, txHash: string): string {
  const suffix = txHash.startsWith("0x") ? txHash.slice(2, 10).toUpperCase() : txHash.slice(0, 8).toUpperCase();
  return `CC-ESG-${tokenId.toString()}-${suffix}`;
}

export interface RetirementCertificate {
  certificateCode: string;
  standard: string;
  vintageYear?: number;
  projectName?: string;
  tokenId: string;
  amountTco2e: string;
  beneficiaryName: string;
  beneficiaryWallet: Address;
  operatorWallet: Address;
  reason: string;
  rawReasonOnChain: string;
  chainId: number;
  networkName: string;
  contractAddress: Address;
  txHash: Hex;
  blockNumber: string;
  blockTimestampIso: string;
  explorerUrl: string;
}

export function buildRetirementCertificate(input: {
  tokenId: bigint;
  amount: bigint;
  beneficiaryName: string;
  beneficiaryWallet: Address;
  operatorWallet: Address;
  reason: string;
  rawReasonOnChain: string;
  chainId: number;
  contractAddress: Address;
  txHash: Hex;
  blockNumber: bigint;
  blockTimestampSec: bigint;
  standardType?: number;
  vintageYear?: number;
  projectName?: string;
}): RetirementCertificate {
  const explorerUrl = buildBlockExplorerTxUrl(input.txHash, input.chainId);
  const networkName = input.chainId === sepolia.id ? "Ethereum Sepolia Testnet" : "Polygon Amoy Testnet";
  return {
    certificateCode: buildCertificateCode(input.tokenId, input.txHash),
    standard: input.standardType !== undefined ? getCarbonStandardLabel(input.standardType) : "EPU Verified Carbon Credit",
    ...(input.vintageYear ? { vintageYear: input.vintageYear } : {}),
    ...(input.projectName ? { projectName: input.projectName } : {}),
    tokenId: input.tokenId.toString(),
    amountTco2e: input.amount.toString(),
    beneficiaryName: input.beneficiaryName,
    beneficiaryWallet: input.beneficiaryWallet,
    operatorWallet: input.operatorWallet,
    reason: input.reason,
    rawReasonOnChain: input.rawReasonOnChain,
    chainId: input.chainId,
    networkName,
    contractAddress: input.contractAddress,
    txHash: input.txHash,
    blockNumber: input.blockNumber.toString(),
    blockTimestampIso: new Date(Number(input.blockTimestampSec) * 1000).toISOString(),
    explorerUrl,
  };
}
