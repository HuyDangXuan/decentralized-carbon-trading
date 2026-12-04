"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BaseError, UserRejectedRequestError, type Hash } from "viem";
import { useAccount, useConfig, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { getAccount } from "wagmi/actions";
import { polygonAmoy } from "wagmi/chains";
import { CARBON_CREDIT_1155_ABI, getContractAddresses, MOCK_USDC_ABI } from "../contracts";
import { amoyFaucetFees } from "../contracts/faucet";

export function useAuctionApprovals() {
  const { address, chainId } = useAccount();
  const config = useConfig();
  const queryClient = useQueryClient();
  const publicClient = usePublicClient({ chainId });
  const { writeContractAsync } = useWriteContract();

  const contracts = getContractAddresses(chainId);
  const auctionAddress = contracts?.carbonDoubleAuction;
  const mockUsdcAddress = contracts?.mockUsdc;
  const carbonCreditAddress = contracts?.carbonCredit1155;

  const [isApproving, setIsApproving] = useState(false);
  const busy = useRef(false);
  const [approveStatus, setApproveStatus] = useState<{
    scope: string;
    kind: "info" | "success" | "error";
    message: string;
    txHash?: Hash;
  } | null>(null);

  const scope = `${address ?? ""}:${chainId ?? ""}`;
  const visibleStatus = approveStatus?.scope === scope ? approveStatus : null;

  const allowanceQuery = useReadContract({
    address: mockUsdcAddress,
    abi: MOCK_USDC_ABI,
    chainId,
    functionName: "allowance",
    args: address && auctionAddress ? [address, auctionAddress] : undefined,
    query: {
      enabled: Boolean(address && mockUsdcAddress && auctionAddress),
    },
  });

  const operatorApprovalQuery = useReadContract({
    address: carbonCreditAddress,
    abi: CARBON_CREDIT_1155_ABI,
    chainId,
    functionName: "isApprovedForAll",
    args: address && auctionAddress ? [address, auctionAddress] : undefined,
    query: {
      enabled: Boolean(address && carbonCreditAddress && auctionAddress),
    },
  });

  function refreshApprovalQueries() {
    void allowanceQuery.refetch();
    void operatorApprovalQuery.refetch();
    void queryClient.invalidateQueries({ queryKey: ["readContract"] });
  }

  async function executeApproval(kind: "usdc" | "evcc", requiredAmount?: bigint) {
    if (busy.current) return;
    if (!address || !chainId || !publicClient || !auctionAddress) {
      setApproveStatus({ scope, kind: "error", message: "Kết nối ví trên Polygon Amoy trước khi Approve." });
      return;
    }

    busy.current = true;
    setIsApproving(true);
    let hash: Hash | undefined;
    let knownFailure = false;
    let replaced = false;

    try {
      if (kind === "usdc") {
        if (!mockUsdcAddress) throw new Error("Chưa cấu hình MockUSDC trên mạng hiện tại.");
        const targetAmount = requiredAmount && requiredAmount > 0n ? requiredAmount : 1n;
        setApproveStatus({ scope, kind: "info", message: "Đang mô phỏng giao dịch Approve MockUSDC…" });
        const txArgs = {
          address: mockUsdcAddress,
          account: address,
          abi: MOCK_USDC_ABI,
          functionName: "approve" as const,
          args: [auctionAddress, targetAmount] as const,
        };
        await publicClient.simulateContract(txArgs);
        const estimatedFees = await publicClient.estimateFeesPerGas();
        const fees = chainId === polygonAmoy.id ? amoyFaucetFees(estimatedFees) : estimatedFees;
        const wallet = getAccount(config);
        if (wallet.address !== address || wallet.chainId !== chainId) {
          throw new Error("Ví hoặc mạng đã đổi. Hãy kiểm tra lại trước khi Approve.");
        }
        setApproveStatus({ scope, kind: "info", message: "Hãy xác nhận Approve MockUSDC trong MetaMask." });
        hash = await writeContractAsync({ ...txArgs, ...fees, chainId });
      } else {
        if (!carbonCreditAddress) throw new Error("Chưa cấu hình CarbonCredit1155 trên mạng hiện tại.");
        setApproveStatus({ scope, kind: "info", message: "Đang mô phỏng giao dịch Approve EVCC cho Sàn…" });
        const txArgs = {
          address: carbonCreditAddress,
          account: address,
          abi: CARBON_CREDIT_1155_ABI,
          functionName: "setApprovalForAll" as const,
          args: [auctionAddress, true] as const,
        };
        await publicClient.simulateContract(txArgs);
        const estimatedFees = await publicClient.estimateFeesPerGas();
        const fees = chainId === polygonAmoy.id ? amoyFaucetFees(estimatedFees) : estimatedFees;
        const wallet = getAccount(config);
        if (wallet.address !== address || wallet.chainId !== chainId) {
          throw new Error("Ví hoặc mạng đã đổi. Hãy kiểm tra lại trước khi Approve.");
        }
        setApproveStatus({ scope, kind: "info", message: "Hãy xác nhận Approve EVCC cho Sàn trong MetaMask." });
        hash = await writeContractAsync({ ...txArgs, ...fees, chainId });
      }

      setApproveStatus({ scope, kind: "info", message: "Đang chờ xác nhận Approve trên Polygon Amoy…", txHash: hash });
      const receipt = await publicClient.waitForTransactionReceipt({
        hash,
        onReplaced: ({ reason, transaction }) => {
          replaced = reason !== "repriced";
          if (!replaced) {
            hash = transaction.hash;
            setApproveStatus({ scope, kind: "info", message: "Giao dịch tăng phí gas, đang chờ xác nhận…", txHash: hash });
          }
        },
      });

      if (replaced || receipt.status !== "success") {
        knownFailure = true;
        throw new Error("Giao dịch Approve đã bị từ chối hoặc thay thế trên blockchain.");
      }

      refreshApprovalQueries();
      setApproveStatus({
        scope,
        kind: "success",
        message: kind === "usdc"
          ? "Đã cấp quyền MockUSDC cho Sàn v2.1 thành công!"
          : "Đã cấp quyền EVCC cho Sàn v2.1 thành công!",
        txHash: receipt.transactionHash,
      });
    } catch (cause) {
      const rejected = cause instanceof BaseError && Boolean(cause.walk((e) => e instanceof UserRejectedRequestError));
      const unconfirmed = Boolean(hash) && !knownFailure && !replaced;
      const msg = unconfirmed
        ? "Chưa xác nhận được giao dịch Approve; hãy kiểm tra PolygonScan trước khi gửi lại."
        : rejected
          ? "Bạn đã từ chối giao dịch Approve trong MetaMask."
          : cause instanceof BaseError
            ? cause.shortMessage
            : cause instanceof Error
              ? cause.message
              : "Không thể cấp quyền Approve.";
      setApproveStatus({ scope, kind: "error", message: msg, txHash: hash });
    } finally {
      busy.current = false;
      setIsApproving(false);
    }
  }

  return {
    allowance: allowanceQuery.data,
    allowanceLoading: allowanceQuery.isLoading,
    allowanceError: allowanceQuery.isError,
    isApprovedForAll: operatorApprovalQuery.data,
    approvalLoading: operatorApprovalQuery.isLoading,
    approvalError: operatorApprovalQuery.isError,
    isApproving,
    approveStatus: visibleStatus,
    approveUsdc: (requiredAmount: bigint) => executeApproval("usdc", requiredAmount),
    approveEvcc: () => executeApproval("evcc"),
    refreshApprovalQueries,
  };
}
