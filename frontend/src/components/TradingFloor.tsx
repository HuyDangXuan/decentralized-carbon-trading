"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Hex } from "viem";
import { useAccount } from "wagmi";
import { polygonAmoy } from "wagmi/chains";
import { getContractAddresses } from "../contracts";
import { useAuctionApprovals } from "../hooks/useAuctionApprovals";
import { useEIP712Order } from "../hooks/useEIP712Order";
import {
  computeRequiredUsdcMicro,
  microUsdcToUsd,
  OrderType,
  parseCreditAmount,
  parseTokenId,
  TimeInForce,
  usdToMicroUsdc,
  type SignedOrder,
} from "../lib/orders";
import { cacheSignedOrder, loadCachedSignedOrders } from "../lib/signedOrderCache";
import {
  createOrderBookWS,
  isOrderCancellable,
  matchingApi,
  normalizeOrderBook,
  sessionAcceptsOrders,
  WS_EVENTS,
  type CurrentSession,
  type OracleCorridor,
  type OrderBookEntry,
  type OrderBookLevel,
  type OrderBookSnapshot,
  type OrderStatus,
  type SessionMatchDetail,
} from "../services/matchingApi";
import { DepthChart } from "./DepthChart";

const STATUS_LABELS: Record<OrderStatus, string> = {
  NEW: "Đang mở (Chờ khớp)",
  ACTIVE: "Đang chờ khớp",
  PARTIALLY_FILLED: "Khớp một phần",
  FILLED: "Đã khớp — chờ thanh toán",
  ROLLED_OVER: "Chuyển phiên tiếp",
  EXPIRED: "Hết hạn",
  CANCELLED: "Đã hủy",
  REJECTED: "Bị từ chối",
  ONCHAIN_PENDING: "Chờ xác nhận blockchain",
  SETTLED_FINAL: "Thanh toán đã xác nhận",
};

const STATUS_BADGE_CLASSES: Record<OrderStatus, string> = {
  NEW: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  ACTIVE: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  PARTIALLY_FILLED: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  FILLED: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  ROLLED_OVER: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  EXPIRED: "bg-gray-700/60 text-gray-300 border-gray-600",
  CANCELLED: "bg-gray-800 text-gray-400 border-gray-700",
  REJECTED: "bg-red-500/15 text-red-300 border-red-500/30",
  ONCHAIN_PENDING: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  SETTLED_FINAL: "bg-carbon-500/20 text-carbon-300 border-carbon-500/40",
};

function price(value: string): string {
  return microUsdcToUsd(BigInt(value));
}

function AuctionTimer({ session }: { session: CurrentSession | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (session?.mode === "manual") {
    return <p className="text-sm text-gray-400">Phiên {session.sessionId} · Khớp lệnh thủ công</p>;
  }
  if (!session || now === null) {
    return <p className="text-sm text-gray-400">Chưa nhận được thông tin phiên từ sàn.</p>;
  }
  const seconds = Math.max(0, Math.ceil(session.phaseEndsAt - now / 1000));
  const name = { CALL: "Gom lệnh", MATCH: "Khớp lệnh", SETTLE: "Thanh toán" }[session.phase];
  return (
    <div aria-live="off" className="text-right">
      <p className="text-xs text-gray-400">
        Phiên {session.sessionId} · Chu kỳ {session.durationSeconds / 60} phút · {name}
      </p>
      <p className="text-2xl font-mono text-carbon-400">
        {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}
      </p>
      {seconds === 0 && <p className="text-xs text-amber-300">Đang chờ sàn cập nhật giai đoạn tiếp theo.</p>}
    </div>
  );
}

function OrderSide({ levels, side }: { levels: OrderBookLevel[]; side: "BID" | "ASK" }) {
  const visible = levels.slice(0, 10);
  const largest = visible.reduce(
    (max, level) => (BigInt(level.remainingAmount) > max ? BigInt(level.remainingAmount) : max),
    1n
  );
  return (
    <div>
      <h3 className={`font-semibold mb-3 ${side === "BID" ? "text-green-400" : "text-red-400"}`}>
        {side === "BID" ? "Lệnh mua" : "Lệnh bán"}
      </h3>
      <div className="flex justify-between text-xs text-gray-400 mb-2">
        <span>Giá · USDC/tCO₂e</span>
        <span>Còn lại · tCO₂e</span>
      </div>
      {visible.length === 0 && <p className="text-sm text-gray-500 py-6">Chưa có lệnh.</p>}
      {visible.map((level) => (
        <div key={level.pricePerUnit} className="relative py-2 px-2 text-sm font-mono">
          <div
            aria-hidden
            className={`absolute inset-y-0 right-0 ${side === "BID" ? "bg-green-500/10" : "bg-red-500/10"}`}
            style={{ width: `${Number((BigInt(level.remainingAmount) * 100n) / largest)}%` }}
          />
          <div className="relative flex justify-between gap-4">
            <span>{price(level.pricePerUnit)}</span>
            <span>{level.remainingAmount}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function OracleCorridorCard({
  corridor,
  parsedPriceMicro,
}: {
  corridor: OracleCorridor | null;
  parsedPriceMicro: bigint | undefined;
}) {
  if (!corridor) return null;
  const pct = Math.round(corridor.deviationPct * 100);
  const floorMicro = BigInt(corridor.floorMicroUsdc);
  const ceilMicro = BigInt(corridor.ceilingMicroUsdc);
  const outOfBounds =
    parsedPriceMicro !== undefined && (parsedPriceMicro < floorMicro || parsedPriceMicro > ceilMicro);

  return (
    <div
      className={`rounded-xl border p-3 text-xs space-y-1.5 ${
        outOfBounds
          ? "border-red-500/50 bg-red-950/30 text-red-200"
          : "border-emerald-500/30 bg-emerald-950/20 text-emerald-100"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">Dải giá an toàn Oracle (±{pct}%)</span>
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-900/70 border border-gray-700 text-gray-300">
          {corridor.enforced ? "Đang siết biên độ" : "Tham khảo"}
        </span>
      </div>
      <div className="flex flex-wrap justify-between gap-2 font-mono text-[11px] text-gray-300">
        <span>Tham chiếu: ${price(corridor.referenceMicroUsdc)}</span>
        <span>
          Sàn–Trần: ${price(corridor.floorMicroUsdc)} – ${price(corridor.ceilingMicroUsdc)} USDC
        </span>
      </div>
      {outOfBounds && (
        <p role="alert" className="text-[11px] font-medium text-red-300">
          ⚠️ Giá đang nhập nằm ngoài biên độ Oracle cho phép (422 PRICE_OUT_OF_BOUNDS).
        </p>
      )}
    </div>
  );
}

interface TrackedOrder extends OrderBookEntry {
  chainId: number;
}

interface NoticeBanner {
  text: string;
  txHash?: Hex;
}

function resolveCandidateSessionIds(session: CurrentSession | null): string[] {
  if (!session || !/^\d+$/.test(session.sessionId)) return [];
  const current = Number(session.sessionId);
  const start = session.mode === "manual" ? current - 1 : current;
  const ids: string[] = [];
  for (let id = start; id >= 1 && ids.length < 3; id--) {
    ids.push(String(id));
  }
  return ids;
}

export function TradingFloor({ tokenId }: { tokenId: string }) {
  const { address, chainId, isConnected } = useAccount();
  const {
    signOrder,
    signCancelRequest,
    hardCancelOrder,
    emergencyCancelAll,
    isSigning,
    isCancellingOnChain,
    error: signingError,
  } = useEIP712Order();
  const {
    allowance,
    allowanceLoading,
    isApprovedForAll,
    approvalLoading,
    isApproving,
    approveStatus,
    approveUsdc,
    approveEvcc,
  } = useAuctionApprovals();

  const [book, setBook] = useState<OrderBookSnapshot | null>(null);
  const [session, setSession] = useState<CurrentSession | null>(null);
  const [corridor, setCorridor] = useState<OracleCorridor | null>(null);
  const [marketError, setMarketError] = useState("");
  const [sessionError, setSessionError] = useState("");
  const [notice, setNotice] = useState<NoticeBanner | null>(null);
  const [formError, setFormError] = useState("");
  const [actionError, setActionError] = useState("");
  const [side, setSide] = useState<OrderType>(OrderType.BID);
  const [amount, setAmount] = useState("1");
  const [limitPrice, setLimitPrice] = useState("14.50");
  const [tif, setTif] = useState<TimeInForce>(TimeInForce.GTC);
  const [validMinutes, setValidMinutes] = useState("60");
  const [submitting, setSubmitting] = useState(false);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const [orders, setOrders] = useState<TrackedOrder[]>([]);
  const [signedCache, setSignedCache] = useState<Record<string, SignedOrder>>({});
  const [matchesByOrderId, setMatchesByOrderId] = useState<Record<string, SessionMatchDetail>>({});
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");

  const scope = `${address ?? ""}:${chainId ?? ""}:${tokenId}`;
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const sessionRef = useRef<CurrentSession | null>(null);
  sessionRef.current = session;

  const refreshHistory = useCallback(async () => {
    if (!address || !chainId) return;
    setHistoryLoading(true);
    const listResult = await matchingApi.listOrders(address, tokenId);
    if (currentScope.current !== `${address}:${chainId}:${tokenId}`) return;
    setHistoryLoading(false);

    if (listResult.success && listResult.data) {
      setHistoryError("");
      const serverOrders = [...listResult.data].reverse();
      setOrders((previous) => {
        const merged = serverOrders.map((entry) => ({ ...entry, chainId }));
        const seenIds = new Set(merged.map((o) => o.orderId.toLowerCase()));
        // Keep recently submitted orders if server snapshot hasn't caught up yet
        for (const prior of previous) {
          if (
            prior.chainId === chainId &&
            prior.trader.toLowerCase() === address.toLowerCase() &&
            prior.tokenId === tokenId &&
            !seenIds.has(prior.orderId.toLowerCase())
          ) {
            merged.unshift(prior);
          }
        }
        return merged;
      });
    } else if (listResult.httpStatus !== 404) {
      setHistoryError(listResult.error ?? "Chưa đồng bộ được lịch sử lệnh từ sàn.");
    }

    const candidateSessions = resolveCandidateSessionIds(sessionRef.current);
    if (candidateSessions.length > 0) {
      const matchResults = await Promise.all(candidateSessions.map((id) => matchingApi.listSessionMatches(id)));
      const nextMap: Record<string, SessionMatchDetail> = {};
      for (const res of matchResults) {
        if (!res.success || !res.data) continue;
        for (const item of res.data) {
          nextMap[item.bidOrderId.toLowerCase()] = item;
          nextMap[item.askOrderId.toLowerCase()] = item;
        }
      }
      setMatchesByOrderId(nextMap);
    }
  }, [address, chainId, tokenId]);

  useEffect(() => {
    let active = true;
    let refreshing = false;
    let bookVersion = 0;
    setBook(null);
    setSession(null);
    setCorridor(null);

    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      const version = bookVersion;
      const [bookResult, sessionResult, corridorResult] = await Promise.all([
        matchingApi.getOrderBook(tokenId),
        matchingApi.getCurrentSession(tokenId),
        matchingApi.getOracleCorridor(tokenId),
      ]);
      refreshing = false;
      if (!active) return;
      if (version === bookVersion) {
        setBook(bookResult.success ? bookResult.data ?? null : null);
        setMarketError(bookResult.success ? "" : bookResult.error ?? "Không tải được sổ lệnh.");
      }
      setSession(sessionResult.success ? sessionResult.data ?? null : null);
      setSessionError(sessionResult.success ? "" : "Chưa tải được phiên; tạm dừng đặt lệnh.");
      if (corridorResult.success && corridorResult.data) {
        setCorridor(corridorResult.data);
      }
    };

    void refresh();
    const poll = setInterval(() => void refresh(), 10000);
    const ws = createOrderBookWS(tokenId);
    for (const event of WS_EVENTS) {
      ws.on(event, (wsMsg) => {
        if (event !== "orderbook.snapshot" && event !== "orderbook.update") {
          void refresh();
          void refreshHistory();
          return;
        }
        try {
          const snapshot = normalizeOrderBook(wsMsg.data, tokenId, wsMsg.tokenId);
          bookVersion++;
          setBook(snapshot);
          setMarketError("");
        } catch {
          void refresh();
        }
      });
    }
    ws.connect();
    return () => {
      active = false;
      clearInterval(poll);
      ws.disconnect();
    };
  }, [tokenId, refreshHistory]);

  useEffect(() => {
    setNotice(null);
    setFormError("");
    setActionError("");
    setHistoryError("");
    setMatchesByOrderId({});
    setSignedCache(loadCachedSignedOrders(chainId, address));
  }, [scope, chainId, address]);

  useEffect(() => {
    if (!address || !chainId) return;
    void refreshHistory();
    const poll = setInterval(() => void refreshHistory(), 6000);
    return () => clearInterval(poll);
  }, [address, chainId, tokenId, refreshHistory]);

  const contract = getContractAddresses(chainId)?.carbonDoubleAuction;
  const phaseOpen = sessionAcceptsOrders(session);
  let requiredUsdc: bigint | undefined;
  let parsedPriceMicro: bigint | undefined;
  try {
    parsedPriceMicro = usdToMicroUsdc(limitPrice);
    requiredUsdc = computeRequiredUsdcMicro(parseCreditAmount(amount), parsedPriceMicro);
  } catch {
    requiredUsdc = undefined;
  }

  const needsUsdcApprove =
    side === OrderType.BID && requiredUsdc !== undefined && allowance !== undefined && allowance < requiredUsdc;
  const needsEvccApprove = side === OrderType.ASK && isApprovedForAll === false;
  const canSign =
    isConnected &&
    chainId === polygonAmoy.id &&
    !!contract &&
    !!book &&
    phaseOpen &&
    !sessionError &&
    !needsUsdcApprove &&
    !needsEvccApprove;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current || !canSign) return;
    submittingRef.current = true;
    setSubmitting(true);
    setFormError("");
    setNotice(null);
    const originalScope = scope;
    try {
      if (!/^\d+$/.test(validMinutes) || Number(validMinutes) < 1 || Number(validMinutes) > 1440) {
        throw new Error("Thời hạn phải từ 1 đến 1440 phút.");
      }
      const signed = await signOrder({
        orderType: side,
        tokenId: parseTokenId(tokenId),
        amount: parseCreditAmount(amount),
        pricePerUnit: usdToMicroUsdc(limitPrice),
        timeInForce: tif,
        deadline: BigInt(Math.floor(Date.now() / 1000) + Number(validMinutes) * 60),
      });
      if (!signed) return;
      if (currentScope.current !== originalScope) throw new Error("Ví, mạng hoặc token đã đổi; lệnh chưa được gửi.");
      const current = await matchingApi.getCurrentSession(tokenId);
      if (!current.success || !current.data) throw new Error(current.error ?? "Không kiểm tra được trạng thái phiên.");
      if (!sessionAcceptsOrders(current.data)) throw new Error("Phiên đã đóng nhận lệnh. Hãy đợi phiên tiếp theo.");
      if (currentScope.current !== originalScope) throw new Error("Ví, mạng hoặc token đã đổi; lệnh chưa được gửi.");
      const result = await matchingApi.submitOrder(signed);
      if (!result.success || !result.data) {
        throw new Error(`${result.error ?? "Gửi lệnh thất bại."} Mã lệnh: ${signed.orderId}`);
      }
      cacheSignedOrder(signed);
      setSignedCache(loadCachedSignedOrders(signed.chainId, signed.trader));
      const accepted: TrackedOrder = {
        orderId: result.data.orderId,
        trader: signed.trader,
        orderType: side === OrderType.BID ? "BID" : "ASK",
        tokenId: signed.tokenId,
        amount: signed.amount,
        remainingAmount: signed.amount,
        filledAmount: "0",
        settledAmount: "0",
        pricePerUnit: signed.pricePerUnit,
        status: result.data.status,
        chainId: signed.chainId,
      };
      setOrders((previous) => [accepted, ...previous.filter((o) => o.orderId !== accepted.orderId)]);
      if (currentScope.current === originalScope) {
        setNotice({ text: "Sàn đã tiếp nhận lệnh. Khớp lệnh và thanh toán sẽ được xác nhận riêng." });
      }
      void refreshHistory();
    } catch (cause) {
      if (currentScope.current === originalScope) {
        setFormError(cause instanceof Error ? cause.message : "Không gửi được lệnh.");
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleSoftCancel(order: TrackedOrder) {
    if (cancellingOrderId || isSigning || isCancellingOnChain) return;
    setActionError("");
    setNotice(null);
    setCancellingOrderId(order.orderId);
    try {
      const signedCancel = await signCancelRequest(order.orderId as Hex);
      if (!signedCancel) return;
      const result = await matchingApi.cancelOrder(signedCancel);
      if (!result.success) {
        throw new Error(result.error ?? "Hủy mềm thất bại.");
      }
      setOrders((prev) =>
        prev.map((item) => (item.orderId === order.orderId ? { ...item, status: "CANCELLED" } : item))
      );
      setNotice({ text: `Đã hủy mềm lệnh ${order.orderId.slice(0, 10)}… khỏi Matching Engine.` });
      void refreshHistory();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Không thể hủy mềm lệnh.");
    } finally {
      setCancellingOrderId(null);
    }
  }

  async function handleHardCancel(order: TrackedOrder) {
    if (cancellingOrderId || isSigning || isCancellingOnChain) return;
    const cached = signedCache[order.orderId.toLowerCase()];
    if (!cached) {
      setActionError("Thiếu chữ ký gốc trong trình duyệt (đặt lệnh ở phiên khác). Hãy dùng Hủy mềm hoặc Hủy tất cả on-chain.");
      return;
    }
    setActionError("");
    setNotice(null);
    setCancellingOrderId(order.orderId);
    try {
      const txHash = await hardCancelOrder(cached);
      if (!txHash) return;
      setNotice({
        text: `Đã hủy cứng lệnh ${order.orderId.slice(0, 10)}… trên hợp đồng CarbonDoubleAuction v2.1.`,
        txHash,
      });
      void refreshHistory();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Giao dịch hủy cứng thất bại.");
    } finally {
      setCancellingOrderId(null);
    }
  }

  async function handleEmergencyCancelAll() {
    if (cancellingOrderId || isSigning || isCancellingOnChain) return;
    setActionError("");
    setNotice(null);
    try {
      const txHash = await emergencyCancelAll();
      if (!txHash) return;
      setNotice({
        text: "Đã tăng userNonces on-chain (incrementNonce). Toàn bộ chữ ký lệnh trước đó đã bị vô hiệu hóa.",
        txHash,
      });
      void refreshHistory();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Hủy khẩn cấp tất cả thất bại.");
    }
  }

  const visibleOrders = orders.filter(
    (order) =>
      order.trader.toLowerCase() === address?.toLowerCase() &&
      order.chainId === chainId &&
      order.tokenId === tokenId
  );

  return (
    <section className="mt-10 border-t border-gray-700 pt-8" aria-labelledby="trading-title">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h2 id="trading-title" className="text-xl font-bold">
            Sàn giao dịch tín chỉ
          </h2>
          <p className="text-sm text-gray-400 mt-1">Token #{tokenId} · 1 token = 1 tCO₂e · Thanh toán MockUSDC</p>
        </div>
        <AuctionTimer session={session} />
      </div>

      {marketError && (
        <p role="status" className="mb-4 text-sm text-amber-300">
          Chưa kết nối được sổ lệnh: {marketError}
        </p>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-gray-700 bg-gray-800/40 p-5">
          <DepthChart book={book} />
          {book?.lastClearingPrice && (
            <p className="text-sm mb-4 text-gray-300">
              Giá khớp phiên gần nhất: {price(book.lastClearingPrice)} USDC/tCO₂e
            </p>
          )}
          <div className="grid sm:grid-cols-2 gap-6">
            <OrderSide levels={book?.bids ?? []} side="BID" />
            <OrderSide levels={book?.asks ?? []} side="ASK" />
          </div>
          <p className="mt-5 text-xs text-gray-500">
            Khối lượng còn lại theo 10 mức giá tốt nhất mỗi phía. Lệnh GTC có hiệu lực tối đa 3 phiên.
          </p>
        </div>

        <form onSubmit={submit} className="rounded-xl border border-gray-700 p-5 space-y-4">
          <h3 className="font-semibold">Đặt lệnh giới hạn</h3>
          <OracleCorridorCard corridor={corridor} parsedPriceMicro={parsedPriceMicro} />

          <label className="block text-sm">
            Loại lệnh
            <select
              className="trading-input"
              value={side}
              onChange={(event) => setSide(Number(event.target.value) as OrderType)}
            >
              <option value={OrderType.BID}>Mua tín chỉ</option>
              <option value={OrderType.ASK}>Bán tín chỉ</option>
            </select>
          </label>
          <label className="block text-sm">
            Khối lượng · tCO₂e
            <input
              className="trading-input"
              inputMode="numeric"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            Giá giới hạn · USDC/tCO₂e
            <input
              className="trading-input"
              inputMode="decimal"
              value={limitPrice}
              onChange={(event) => setLimitPrice(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            Hiệu lực
            <select
              className="trading-input"
              value={tif}
              onChange={(event) => setTif(Number(event.target.value) as TimeInForce)}
            >
              <option value={TimeInForce.GTC}>GTC — chuyển tiếp tối đa 3 phiên</option>
              <option value={TimeInForce.IOC}>IOC — hủy phần dư sau phiên</option>
            </select>
          </label>
          <label className="block text-sm">
            Hết hạn sau · phút
            <input
              className="trading-input"
              inputMode="numeric"
              value={validMinutes}
              onChange={(event) => setValidMinutes(event.target.value)}
              required
            />
          </label>

          {isConnected && chainId === polygonAmoy.id && contract && (
            <div className="rounded-xl border border-gray-700 bg-gray-900/60 p-3.5 text-xs space-y-2">
              {side === OrderType.BID ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-300 font-medium">Quyền chi tiêu MockUSDC cho Sàn</span>
                    {allowanceLoading ? (
                      <span className="text-gray-400">Đang kiểm tra…</span>
                    ) : needsUsdcApprove ? (
                      <span className="text-amber-300 font-semibold">Cần Approve</span>
                    ) : allowance !== undefined && requiredUsdc !== undefined ? (
                      <span className="text-carbon-400 font-semibold">✓ Đã đủ hạn mức</span>
                    ) : null}
                  </div>
                  {allowance !== undefined && requiredUsdc !== undefined && (
                    <p className="text-[11px] font-mono text-gray-400">
                      Allowance: {microUsdcToUsd(allowance)} / Cần: {microUsdcToUsd(requiredUsdc)} USDC
                    </p>
                  )}
                  {needsUsdcApprove && requiredUsdc !== undefined && (
                    <button
                      type="button"
                      disabled={isApproving}
                      onClick={() => void approveUsdc(requiredUsdc)}
                      className="w-full rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-gray-950 transition-colors"
                    >
                      {isApproving ? "Đang Approve MockUSDC…" : `Approve MockUSDC (${microUsdcToUsd(requiredUsdc)} USDC)`}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-300 font-medium">Quyền chuyển nhượng EVCC cho Sàn</span>
                    {approvalLoading ? (
                      <span className="text-gray-400">Đang kiểm tra…</span>
                    ) : needsEvccApprove ? (
                      <span className="text-amber-300 font-semibold">Chưa Approve</span>
                    ) : isApprovedForAll === true ? (
                      <span className="text-carbon-400 font-semibold">✓ Đã cấp quyền Sàn</span>
                    ) : null}
                  </div>
                  {needsEvccApprove && (
                    <button
                      type="button"
                      disabled={isApproving}
                      onClick={() => void approveEvcc()}
                      className="w-full rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-gray-950 transition-colors"
                    >
                      {isApproving ? "Đang Approve EVCC…" : "Approve EVCC cho Sàn"}
                    </button>
                  )}
                </>
              )}
              {approveStatus && (
                <div
                  role="status"
                  className={`rounded-lg border p-2 text-[11px] ${
                    approveStatus.kind === "success"
                      ? "border-carbon-500/40 bg-carbon-500/10 text-carbon-200"
                      : approveStatus.kind === "error"
                        ? "border-red-500/40 bg-red-500/10 text-red-200"
                        : "border-amber-500/40 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  <p>{approveStatus.message}</p>
                  {approveStatus.txHash && (
                    <a
                      href={`https://amoy.polygonscan.com/tx/${approveStatus.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block mt-1 font-mono text-carbon-300 underline"
                    >
                      Xem Tx Approve trên PolygonScan ↗
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

          <p className="text-xs text-gray-400">
            Ký lệnh không tốn gas. Cấp quyền chuyển token trước khi thanh toán có thể cần giao dịch blockchain.
          </p>
          {!isConnected ? (
            <p className="text-sm text-amber-300">Kết nối ví để đặt lệnh.</p>
          ) : chainId !== polygonAmoy.id ? (
            <p className="text-sm text-amber-300">Chuyển sang Polygon Amoy để đặt lệnh.</p>
          ) : !contract ? (
            <p className="text-sm text-amber-300">Chưa cấu hình hợp đồng đấu giá trên Amoy.</p>
          ) : needsUsdcApprove ? (
            <p className="text-sm text-amber-300">Vui lòng bấm Approve MockUSDC trước khi ký lệnh mua.</p>
          ) : needsEvccApprove ? (
            <p className="text-sm text-amber-300">Vui lòng bấm Approve EVCC cho Sàn trước khi ký lệnh bán.</p>
          ) : !phaseOpen || sessionError ? (
            <p className="text-sm text-amber-300">Phiên chưa mở nhận lệnh.</p>
          ) : null}

          <button
            type="submit"
            disabled={!canSign || submitting || isSigning}
            className="w-full rounded-lg bg-carbon-600 hover:bg-carbon-500 py-3 font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSigning ? "Đang chờ ký trên ví…" : submitting ? "Đang gửi lệnh…" : "Ký và gửi lệnh"}
          </button>
          {(formError || signingError) && (
            <p role="alert" className="text-sm text-red-300 break-words">
              {formError || signingError?.message}
            </p>
          )}
        </form>
      </div>

      {notice && (
        <div className="fixed bottom-5 right-5 z-40 flex max-w-sm items-start gap-4 rounded-xl border border-carbon-500/50 bg-gray-900 p-4 shadow-xl">
          <div className="text-sm text-green-300 space-y-1">
            <p role="status">{notice.text}</p>
            {notice.txHash && (
              <a
                href={`https://amoy.polygonscan.com/tx/${notice.txHash}`}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-xs font-mono text-carbon-300 underline"
              >
                Xem Tx trên PolygonScan ↗
              </a>
            )}
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-xs text-gray-300 hover:text-white">
            Đóng
          </button>
        </div>
      )}

      <div className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="font-semibold">Lịch sử lệnh của tôi</h3>
            <p className="text-xs text-gray-400">
              Đồng bộ bền vững từ Matching Engine (F5 không mất). Hỗ trợ Hủy mềm off-chain & Hủy cứng on-chain v2.1.
            </p>
          </div>
          {isConnected && chainId === polygonAmoy.id && contract && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={historyLoading}
                onClick={() => void refreshHistory()}
                className="rounded-lg border border-gray-700 bg-gray-800/80 hover:bg-gray-700 px-3 py-1.5 text-xs font-medium text-gray-200 disabled:opacity-50"
              >
                {historyLoading ? "Đang tải…" : "↻ Làm mới"}
              </button>
              <button
                type="button"
                disabled={isSigning || isCancellingOnChain}
                onClick={() => void handleEmergencyCancelAll()}
                title="Gọi incrementNonce() trên CarbonDoubleAuction v2.1 để vô hiệu toàn bộ chữ ký trước đó"
                className="rounded-lg border border-red-500/40 bg-red-950/40 hover:bg-red-900/50 px-3 py-1.5 text-xs font-semibold text-red-200 disabled:opacity-50"
              >
                {isCancellingOnChain ? "Đang gửi Tx…" : "Hủy tất cả on-chain (incrementNonce)"}
              </button>
            </div>
          )}
        </div>

        {historyError && (
          <p role="status" className="text-sm text-amber-300 mb-3">
            {historyError}
          </p>
        )}
        {actionError && (
          <p role="alert" className="text-sm text-red-300 mb-3">
            {actionError}
          </p>
        )}

        <div className="overflow-x-auto rounded-xl border border-gray-800">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-900/70 text-xs text-gray-400">
              <tr>
                <th className="p-3">Lệnh</th>
                <th className="p-3">Loại</th>
                <th className="p-3">Giá USDC</th>
                <th className="p-3">Khớp / Còn / Tổng</th>
                <th className="p-3">Thanh toán</th>
                <th className="p-3">Trạng thái</th>
                <th className="p-3 text-right">Hủy lệnh</th>
              </tr>
            </thead>
            <tbody>
              {visibleOrders.map((order) => {
                const cancellable = isOrderCancellable(order.status);
                const hasCachedSig = !!signedCache[order.orderId.toLowerCase()];
                const matchDetail = matchesByOrderId[order.orderId.toLowerCase()];
                const filled = order.filledAmount ?? (BigInt(order.amount) - BigInt(order.remainingAmount)).toString();
                const busyThis = cancellingOrderId === order.orderId;

                return (
                  <tr key={order.orderId} className="border-t border-gray-800 hover:bg-gray-900/30">
                    <td className="p-3 font-mono text-xs" title={order.orderId}>
                      {order.orderId.slice(0, 10)}…
                    </td>
                    <td className="p-3">
                      <span className={order.orderType === "BID" ? "text-green-400 font-medium" : "text-red-400 font-medium"}>
                        {order.orderType === "BID" ? "Mua" : "Bán"}
                      </span>
                    </td>
                    <td className="p-3 font-mono">{price(order.pricePerUnit)}</td>
                    <td className="p-3 font-mono text-xs">
                      {filled} / {order.remainingAmount} / {order.amount}
                    </td>
                    <td className="p-3 text-xs">
                      <span>{order.settledAmount ?? "0"} tCO₂e</span>
                      {matchDetail?.txHash && (
                        <a
                          href={`https://amoy.polygonscan.com/tx/${matchDetail.txHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="block mt-0.5 font-mono text-carbon-300 underline"
                        >
                          Tx settle ↗
                        </a>
                      )}
                      {matchDetail?.settlementStatus === "failed" && matchDetail.failureReason && (
                        <span className="block mt-0.5 text-red-300" title={matchDetail.failureReason}>
                          Lỗi: {matchDetail.failureReason}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-medium ${STATUS_BADGE_CLASSES[order.status]}`}
                      >
                        {STATUS_LABELS[order.status]}
                        {order.rolloverCount !== undefined && order.rolloverCount > 0 ? ` (${order.rolloverCount}/3)` : ""}
                      </span>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      {cancellable ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyThis || isSigning || isCancellingOnChain}
                            onClick={() => void handleSoftCancel(order)}
                            className="rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-200 disabled:opacity-40"
                          >
                            {busyThis && isSigning ? "Đang ký…" : "Hủy mềm"}
                          </button>
                          <button
                            type="button"
                            disabled={!hasCachedSig || busyThis || isSigning || isCancellingOnChain}
                            onClick={() => void handleHardCancel(order)}
                            title={
                              hasCachedSig
                                ? "Gọi cancelOrder(order, signature) on-chain"
                                : "Không tìm thấy chữ ký gốc trong trình duyệt này — dùng Hủy mềm hoặc Hủy tất cả on-chain"
                            }
                            className="rounded-md border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 px-2.5 py-1 text-xs font-medium text-red-200 disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            {busyThis && isCancellingOnChain ? "Đang hủy…" : "Hủy cứng"}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-500">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {visibleOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-gray-500">
                    {isConnected
                      ? "Chưa có lệnh nào cho lô tín chỉ này trên sàn."
                      : "Kết nối ví MetaMask để xem lịch sử lệnh của bạn."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
