/**
 * hooks/useCarbonCredit.ts
 * Custom hooks tương tác với CarbonCredit1155.sol thông qua Wagmi/Viem.
 *
 * Cung cấp:
 *   - Đọc: balanceOf, uri, getLotDetails, getTokenCID, getBufferPoolBalance, getMetadataIntegrityHash
 *   - Ghi: mintProjectLot, retireCarbonCredit, safeTransferFrom, setApprovalForAll
 *   - Event: lắng nghe TransferSingle, CarbonCreditsRetired
 */

"use client";

import {
  useReadContract,
  useWriteContract,
  useWaitForTransactionReceipt,
  useWatchContractEvent,
} from "wagmi";
import { parseAbi } from "viem";
import { polygonAmoy } from "wagmi/chains";
import { CARBON_CREDIT_1155_ABI, getContractAddresses, requireContractAddress } from "../contracts";

const legacyCarbonCreditAbi = parseAbi([
  "function totalSupply(uint256) view returns (uint256)",
  "function totalRetired(uint256) view returns (uint256)",
]);

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

/** Lấy địa chỉ contract theo chainId hiện tại */
function getContractAddress(chainId?: number): `0x${string}` | undefined {
  return getContractAddresses(chainId)?.carbonCredit1155;
}

// ─────────────────────────────────────────────
// READ HOOKS
// ─────────────────────────────────────────────

/** Đọc số dư tín chỉ carbon của một tài khoản cho một token ID */
export function useCreditBalance(account?: `0x${string}`, tokenId?: bigint, chainId?: number) {
  return useReadContract({
    address: getContractAddress(chainId),
    abi: CARBON_CREDIT_1155_ABI,
    functionName: "balanceOf",
    chainId,
    args: account && tokenId !== undefined ? [account, tokenId] : undefined,
    query: {
      enabled: !!getContractAddress(chainId) && !!account && tokenId !== undefined,
    },
  });
}

/** Đọc metadata URI (IPFS) cho một token ID – kết quả dùng để fetch JSON theo METADATA_SCHEMA */
export function useCreditURI(tokenId?: bigint, chainId?: number) {
  return useReadContract({
    address: getContractAddress(chainId),
    abi: CARBON_CREDIT_1155_ABI,
    functionName: "uri",
    chainId,
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: {
      enabled: !!getContractAddress(chainId) && tokenId !== undefined,
    },
  });
}

/** Đọc thông tin chi tiết CarbonVintageLot từ CarbonCredit1155 (Amoy v2) */
export function useAmoyCreditLot(tokenId?: bigint, chainId?: number) {
  return useReadContract({
    address: getContractAddress(chainId),
    chainId,
    abi: CARBON_CREDIT_1155_ABI,
    functionName: "getLotDetails",
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: {
      enabled: chainId === polygonAmoy.id && !!getContractAddress(chainId) && tokenId !== undefined,
    },
  });
}

/** Đọc trực tiếp IPFS CID của lô tín chỉ từ CarbonCredit1155 */
export function useTokenCID(tokenId?: bigint, chainId?: number) {
  return useReadContract({
    address: getContractAddress(chainId),
    chainId,
    abi: CARBON_CREDIT_1155_ABI,
    functionName: "getTokenCID",
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: {
      enabled: !!getContractAddress(chainId) && tokenId !== undefined,
    },
  });
}

/** Đọc số dư Buffer Pool Vault của lô tín chỉ */
export function useBufferPoolBalance(tokenId?: bigint, chainId?: number) {
  return useReadContract({
    address: getContractAddress(chainId),
    chainId,
    abi: CARBON_CREDIT_1155_ABI,
    functionName: "getBufferPoolBalance",
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: {
      enabled: !!getContractAddress(chainId) && tokenId !== undefined,
    },
  });
}

/** Đọc mã băm SHA-256 metadata lưu on-chain */
export function useMetadataIntegrityHash(tokenId?: bigint, chainId?: number) {
  return useReadContract({
    address: getContractAddress(chainId),
    chainId,
    abi: CARBON_CREDIT_1155_ABI,
    functionName: "getMetadataIntegrityHash",
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: {
      enabled: !!getContractAddress(chainId) && tokenId !== undefined,
    },
  });
}

/** Đọc tổng cung tín chỉ đã phát hành cho token ID (fallback cho mạng legacy/Sepolia) */
export function useCreditTotalSupply(tokenId?: bigint, chainId?: number) {
  return useReadContract({
    address: getContractAddress(chainId),
    abi: legacyCarbonCreditAbi,
    functionName: "totalSupply",
    chainId,
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: {
      enabled: !!getContractAddress(chainId) && tokenId !== undefined,
    },
  });
}

/** Đọc tổng tín chỉ đã tiêu hủy (retired) cho token ID (fallback cho mạng legacy/Sepolia) */
export function useCreditTotalRetired(tokenId?: bigint, chainId?: number) {
  return useReadContract({
    address: getContractAddress(chainId),
    abi: legacyCarbonCreditAbi,
    functionName: "totalRetired",
    chainId,
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: {
      enabled: !!getContractAddress(chainId) && tokenId !== undefined,
    },
  });
}

/** Kiểm tra operator approval */
export function useIsApprovedForAll(
  account?: `0x${string}`,
  operator?: `0x${string}`,
  chainId?: number
) {
  return useReadContract({
    address: getContractAddress(chainId),
    abi: CARBON_CREDIT_1155_ABI,
    functionName: "isApprovedForAll",
    chainId,
    args: account && operator ? [account, operator] : undefined,
    query: {
      enabled: !!getContractAddress(chainId) && !!account && !!operator,
    },
  });
}

// ─────────────────────────────────────────────
// WRITE HOOKS
// ─────────────────────────────────────────────

/** Hook ghi: Đúc lô tín chỉ mới sau thẩm định VVB */
export function useMintProjectLot(chainId?: number) {
  const { writeContract, data: txHash, isPending, error } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({
    hash: txHash,
  });

  const mint = (
    to: `0x${string}`,
    tokenId: bigint,
    totalAmount: bigint,
    vintageYear: number,
    standardType: number,
    bufferBps: number,
    ipfsCID: string,
    metadataHash: `0x${string}`,
  ) => {
    writeContract({
      address: requireContractAddress(chainId, "carbonCredit1155"),
      abi: CARBON_CREDIT_1155_ABI,
      functionName: "mintProjectLot",
      args: [to, tokenId, totalAmount, vintageYear, standardType, bufferBps, ipfsCID, metadataHash],
    });
  };

  return { mint, txHash, isPending, isConfirming, isSuccess, error };
}

/** Hook ghi: Tiêu hủy tín chỉ để bù đắp phát thải */
export function useRetireCarbonCredit(chainId?: number) {
  const { writeContract, data: txHash, isPending, error } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({
    hash: txHash,
  });

  const retire = (tokenId: bigint, amount: bigint, reason: string) => {
    writeContract({
      address: requireContractAddress(chainId, "carbonCredit1155"),
      abi: CARBON_CREDIT_1155_ABI,
      functionName: "retireCarbonCredit",
      args: [tokenId, amount, reason],
    });
  };

  return { retire, txHash, isPending, isConfirming, isSuccess, error };
}

/** Hook ghi: Chuyển tín chỉ giữa các ví */
export function useTransferCredit(chainId?: number) {
  const { writeContract, data: txHash, isPending, error } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({
    hash: txHash,
  });

  const transfer = (
    from: `0x${string}`,
    to: `0x${string}`,
    tokenId: bigint,
    amount: bigint
  ) => {
    writeContract({
      address: requireContractAddress(chainId, "carbonCredit1155"),
      abi: CARBON_CREDIT_1155_ABI,
      functionName: "safeTransferFrom",
      args: [from, to, tokenId, amount, "0x"],
    });
  };

  return { transfer, txHash, isPending, isConfirming, isSuccess, error };
}

/** Hook ghi: Cấp quyền cho sàn đấu giá (CarbonDoubleAuction) thay mặt chuyển token */
export function useSetApprovalForAll(chainId?: number) {
  const { writeContract, data: txHash, isPending, error } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({
    hash: txHash,
  });

  const approve = (operator: `0x${string}`, approved: boolean) => {
    writeContract({
      address: requireContractAddress(chainId, "carbonCredit1155"),
      abi: CARBON_CREDIT_1155_ABI,
      functionName: "setApprovalForAll",
      args: [operator, approved],
    });
  };

  return { approve, txHash, isPending, isConfirming, isSuccess, error };
}

// ─────────────────────────────────────────────
// EVENT HOOKS
// ─────────────────────────────────────────────

/** Lắng nghe event CarbonCreditsRetired real-time (dùng cho dashboard ESG) */
export function useWatchCarbonRetiredEvents(
  onRetired: (log: {
    tokenId: bigint;
    beneficiary: `0x${string}`;
    operator: `0x${string}`;
    amount: bigint;
    reason: string;
  }) => void,
  chainId?: number
) {
  useWatchContractEvent({
    enabled: !!getContractAddress(chainId),
    address: getContractAddress(chainId),
    abi: CARBON_CREDIT_1155_ABI,
    eventName: "CarbonCreditsRetired",
    onLogs: (logs) => {
      for (const log of logs) {
        if (
          log.args.tokenId !== undefined &&
          log.args.beneficiary &&
          log.args.operator &&
          log.args.amount !== undefined
        ) {
          onRetired({
            tokenId: log.args.tokenId,
            beneficiary: log.args.beneficiary,
            operator: log.args.operator,
            amount: log.args.amount,
            reason: log.args.retirementReason ?? "",
          });
        }
      }
    },
  });
}
