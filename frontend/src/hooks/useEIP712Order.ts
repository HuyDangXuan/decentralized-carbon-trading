"use client";
import { useCallback, useRef, useState } from "react";
import type { Hex } from "viem";
import { useAccount, usePublicClient, useSignTypedData, useWalletClient, useWriteContract } from "wagmi";
import { AUCTION_NONCE_FUNCTION, CARBON_DOUBLE_AUCTION_ABI, requireContractAddress } from "../contracts";
import {
  buildCancelMessage,
  buildOrderMessage,
  CANCEL_TYPES,
  getEIP712Domain,
  resolveOrderSigning,
  toContractOrderTuple,
  type OrderParams,
  type SignedCancelRequest,
  type SignedOrder,
} from "../lib/orders";
export { OrderType, TimeInForce, usdToMicroUsdc, microUsdcToUsd } from "../lib/orders";
export type { OrderParams, SignedCancelRequest, SignedOrder } from "../lib/orders";

export interface UseEIP712OrderReturn {
  signOrder: (params: OrderParams) => Promise<SignedOrder | null>;
  signCancelRequest: (orderId: Hex, deadline?: bigint) => Promise<SignedCancelRequest | null>;
  hardCancelOrder: (order: SignedOrder) => Promise<Hex | null>;
  emergencyCancelAll: () => Promise<Hex | null>;
  isSigning: boolean;
  isCancellingOnChain: boolean;
  error: Error | null;
  lastSignedOrder: SignedOrder | null;
}

export function useEIP712Order(): UseEIP712OrderReturn {
  const { address, chainId } = useAccount();
  const publicClient = usePublicClient({ chainId });
  const { data: walletClient } = useWalletClient({ chainId });
  const { signTypedDataAsync } = useSignTypedData();
  const { writeContractAsync } = useWriteContract();
  const [isSigning, setIsSigning] = useState(false);
  const [isCancellingOnChain, setIsCancellingOnChain] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [lastSignedOrder, setLastSignedOrder] = useState<SignedOrder | null>(null);
  const busy = useRef(false);
  const cancelCounter = useRef(0);
  const wallet = useRef({ address, chainId });
  wallet.current = { address, chainId };

  const resolveAuctionReady = useCallback(async () => {
    if (!address || !chainId || !publicClient || !walletClient) {
      throw new Error("Kết nối ví trên Polygon Amoy hoặc Sepolia trước khi ký.");
    }
    const verifyingContract = requireContractAddress(chainId, "carbonDoubleAuction");
    const domain = getEIP712Domain(chainId, verifyingContract);
    const code = await publicClient.getBytecode({ address: verifyingContract });
    if (!code || code === "0x") {
      throw new Error("Địa chỉ cấu hình không chứa hợp đồng trên mạng này.");
    }
    const stillSameWallet = () => wallet.current.address === address && wallet.current.chainId === chainId;
    if (!stillSameWallet() || (await walletClient.getChainId()) !== chainId) {
      throw new Error("Ví hoặc mạng đã đổi; hãy thực hiện lại.");
    }
    return { address, chainId, publicClient, verifyingContract, domain, stillSameWallet };
  }, [address, chainId, publicClient, walletClient]);

  const signOrder = useCallback(async (params: OrderParams): Promise<SignedOrder | null> => {
    if (busy.current) return null;
    busy.current = true;
    setIsSigning(true);
    setError(null);
    setLastSignedOrder(null);
    try {
      const ctx = await resolveAuctionReady();
      const typeHash = await ctx.publicClient.readContract({
        address: ctx.verifyingContract,
        abi: CARBON_DOUBLE_AUCTION_ABI,
        functionName: "ORDER_TYPEHASH",
      });
      const signing = resolveOrderSigning(typeHash);
      const nonce = await ctx.publicClient.readContract({
        address: ctx.verifyingContract,
        abi: CARBON_DOUBLE_AUCTION_ABI,
        functionName: AUCTION_NONCE_FUNCTION,
        args: [ctx.address],
      });
      if (typeof nonce !== "bigint") throw new Error("Không đọc được nonce hiện tại từ hợp đồng.");
      const message = buildOrderMessage(ctx.address, params, nonce);
      if (!ctx.stillSameWallet()) throw new Error("Ví hoặc mạng đã đổi; hãy tạo lại lệnh.");
      const signature = signing.signsTimeInForce
        ? await signTypedDataAsync({
            account: ctx.address,
            domain: ctx.domain,
            types: signing.types,
            primaryType: "Order",
            message: { ...message, timeInForce: params.timeInForce },
          })
        : await signTypedDataAsync({
            account: ctx.address,
            domain: ctx.domain,
            types: signing.types,
            primaryType: "Order",
            message,
          });
      if (!ctx.stillSameWallet()) throw new Error("Ví hoặc mạng đã đổi trong lúc ký; lệnh chưa được gửi.");
      if (message.deadline <= BigInt(Math.floor(Date.now() / 1000))) {
        throw new Error("Lệnh đã hết hạn trong lúc chờ ký; hãy tạo lệnh mới.");
      }
      const signed: SignedOrder = {
        orderId: message.orderId,
        trader: ctx.address,
        orderType: message.orderType,
        timeInForce: params.timeInForce,
        tokenId: message.tokenId.toString(),
        amount: message.amount.toString(),
        pricePerUnit: message.pricePerUnit.toString(),
        nonce: message.nonce.toString(),
        deadline: message.deadline.toString(),
        signature,
        signsTimeInForce: signing.signsTimeInForce,
        chainId: ctx.chainId,
        verifyingContract: ctx.verifyingContract,
      };
      setLastSignedOrder(signed);
      return signed;
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error(String(cause)));
      return null;
    } finally {
      busy.current = false;
      setIsSigning(false);
    }
  }, [resolveAuctionReady, signTypedDataAsync]);

  const signCancelRequest = useCallback(async (orderId: Hex, deadline?: bigint): Promise<SignedCancelRequest | null> => {
    if (busy.current) return null;
    busy.current = true;
    setIsSigning(true);
    setError(null);
    try {
      const ctx = await resolveAuctionReady();
      const cancelNonce = BigInt(Date.now()) * 1000n + BigInt(cancelCounter.current++ % 1000);
      const message = buildCancelMessage(orderId, cancelNonce, deadline);
      const signature = await signTypedDataAsync({
        account: ctx.address,
        domain: ctx.domain,
        types: CANCEL_TYPES,
        primaryType: "CancelRequest",
        message,
      });
      if (!ctx.stillSameWallet()) throw new Error("Ví hoặc mạng đã đổi trong lúc ký hủy lệnh.");
      return {
        orderId: message.orderId,
        trader: ctx.address,
        cancelNonce: message.cancelNonce.toString(),
        deadline: message.deadline.toString(),
        signature,
        chainId: ctx.chainId,
        verifyingContract: ctx.verifyingContract,
      };
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error(String(cause)));
      return null;
    } finally {
      busy.current = false;
      setIsSigning(false);
    }
  }, [resolveAuctionReady, signTypedDataAsync]);

  const hardCancelOrder = useCallback(async (order: SignedOrder): Promise<Hex | null> => {
    if (busy.current) return null;
    busy.current = true;
    setIsCancellingOnChain(true);
    setError(null);
    try {
      const ctx = await resolveAuctionReady();
      const hash = await writeContractAsync({
        address: ctx.verifyingContract,
        abi: CARBON_DOUBLE_AUCTION_ABI,
        functionName: "cancelOrder",
        args: [toContractOrderTuple(order), order.signature],
      });
      await ctx.publicClient.waitForTransactionReceipt({ hash });
      return hash;
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error(String(cause)));
      return null;
    } finally {
      busy.current = false;
      setIsCancellingOnChain(false);
    }
  }, [resolveAuctionReady, writeContractAsync]);

  const emergencyCancelAll = useCallback(async (): Promise<Hex | null> => {
    if (busy.current) return null;
    busy.current = true;
    setIsCancellingOnChain(true);
    setError(null);
    try {
      const ctx = await resolveAuctionReady();
      const hash = await writeContractAsync({
        address: ctx.verifyingContract,
        abi: CARBON_DOUBLE_AUCTION_ABI,
        functionName: "incrementNonce",
      });
      await ctx.publicClient.waitForTransactionReceipt({ hash });
      return hash;
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error(String(cause)));
      return null;
    } finally {
      busy.current = false;
      setIsCancellingOnChain(false);
    }
  }, [resolveAuctionReady, writeContractAsync]);

  return {
    signOrder,
    signCancelRequest,
    hardCancelOrder,
    emergencyCancelAll,
    isSigning,
    isCancellingOnChain,
    error,
    lastSignedOrder,
  };
}
