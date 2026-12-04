import { microUsdcToUsd, TimeInForce, type SignedCancelRequest, type SignedOrder } from "../lib/orders";

const API_BASE_URL = "/matching";
const WS_BASE_URL = process.env.NEXT_PUBLIC_MATCHING_WS_URL ?? "ws://localhost:8000";
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  errorCode?: string;
  httpStatus?: number;
  timestamp: number;
}
export const ORDER_STATUSES = ["NEW", "ACTIVE", "PARTIALLY_FILLED", "FILLED", "ROLLED_OVER", "EXPIRED", "CANCELLED", "REJECTED", "ONCHAIN_PENDING", "SETTLED_FINAL"] as const;
export type OrderStatus = typeof ORDER_STATUSES[number];
export const CANCELLABLE_ORDER_STATUSES: readonly OrderStatus[] = ["NEW", "ACTIVE", "PARTIALLY_FILLED", "ROLLED_OVER"];
export function isOrderCancellable(status: OrderStatus): boolean {
  return CANCELLABLE_ORDER_STATUSES.includes(status);
}
export interface OrderBookEntry {
  orderId: string; trader: string; orderType: "BID" | "ASK"; tokenId: string;
  amount: string; remainingAmount: string; pricePerUnit: string; status: OrderStatus;
  createdAt?: number; rolloverCount?: number;
  filledAmount?: string; settledAmount?: string; deadline?: string; timeInForce?: "GTC" | "IOC";
}
export interface OracleCorridor {
  tokenId: string;
  projectType: string;
  deviationPct: number;
  referenceMicroUsdc: string;
  floorMicroUsdc: string;
  ceilingMicroUsdc: string;
  enforced: boolean;
}
export interface SessionMatchDetail {
  bidOrderId: string;
  askOrderId: string;
  tokenId: string;
  amount: string;
  clearingPrice: string;
  tradeHash: string | null;
  settlementStatus: "pending" | "settled" | "failed";
  txHash?: string | null;
  failureReason?: string | null;
}
export interface OrderBookLevel { pricePerUnit: string; remainingAmount: string; orderCount: number }
export interface OrderBookSnapshot { tokenId: string; bids: OrderBookLevel[]; asks: OrderBookLevel[]; lastClearingPrice?: string }
export type CurrentSession = { sessionId: string; tokenId: string } & ({
  mode: "manual";
} | {
  mode: "scheduled";
  phase: "CALL" | "MATCH" | "SETTLE";
  cutoffAt: number; phaseEndsAt: number; durationSeconds: 300 | 900;
});
export function sessionAcceptsOrders(session: CurrentSession | null, now = Date.now() / 1000): boolean {
  return !!session && (session.mode === "manual" || (session.phase === "CALL" && session.cutoffAt > now));
}
export interface MatchedPair { bidOrderId: string; askOrderId: string; matchAmount: string; clearingPrice: string; tradeHash: string }
export interface SessionResult { sessionId: string; tokenId: string; clearingPrice: string; totalMatchedAmount: string; matchCount: number; matches: MatchedPair[]; executedAt: number }
export interface SubmitOrderResponse { orderId: string; status: OrderStatus; message?: string }
type JsonObject = Record<string, unknown>;
function object(value: unknown): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Phản hồi API không đúng cấu trúc.");
  return value as JsonObject;
}
function field(data: JsonObject, camel: string, snake: string): unknown { return data[camel] ?? data[snake]; }
function string(value: unknown, label: string): string {
  if (typeof value !== "string" || !value) throw new Error(`API thiếu ${label}.`);
  return value;
}
function uint(value: unknown, label: string): string {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return String(value);
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  throw new Error(`API trả ${label} không phải chuỗi số nguyên an toàn.`);
}
function safeInteger(value: unknown, label: string): number {
  const parsed = uint(value, label);
  if (BigInt(parsed) > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`API trả ${label} vượt giới hạn số nguyên an toàn.`);
  return Number(parsed);
}
function status(value: unknown): OrderStatus {
  if (!ORDER_STATUSES.includes(value as OrderStatus)) throw new Error("API trả trạng thái lệnh chưa được hỗ trợ.");
  return value as OrderStatus;
}
export function normalizeOrder(value: unknown): OrderBookEntry {
  const data = object(value);
  const type = field(data, "orderType", "order_type");
  if (![0, 1, "BID", "ASK"].includes(type as string | number)) throw new Error("API trả loại lệnh không hợp lệ.");
  const amount = uint(data.amount, "amount");
  const remaining = uint(field(data, "remainingAmount", "remaining_amount"), "remaining_amount");
  if (BigInt(remaining) > BigInt(amount)) throw new Error("Khối lượng còn lại vượt tổng khối lượng lệnh.");
  const filled = field(data, "filledAmount", "filled_amount");
  const settled = field(data, "settledAmount", "settled_amount");
  const deadline = data.deadline;
  const tif = field(data, "timeInForce", "time_in_force");
  return {
    orderId: string(field(data, "orderId", "order_id"), "order_id"),
    trader: string(data.trader ?? data.trader_address, "trader"),
    orderType: type === 0 || type === "BID" ? "BID" : "ASK",
    tokenId: uint(field(data, "tokenId", "token_id"), "token_id"),
    amount,
    remainingAmount: remaining,
    pricePerUnit: uint(field(data, "pricePerUnit", "price_per_unit"), "price_per_unit"),
    status: status(data.status),
    ...(field(data, "rolloverCount", "rollover_count") !== undefined ? { rolloverCount: safeInteger(field(data, "rolloverCount", "rollover_count"), "rollover_count") } : {}),
    ...(filled !== undefined ? { filledAmount: uint(filled, "filled_amount") } : {}),
    ...(settled !== undefined ? { settledAmount: uint(settled, "settled_amount") } : {}),
    ...(deadline !== undefined ? { deadline: uint(deadline, "deadline") } : {}),
    ...(tif === "GTC" || tif === "IOC" ? { timeInForce: tif } : {}),
  };
}
function normalizeBookSide(rows: unknown[], tokenId: string, side: "BID" | "ASK"): OrderBookLevel[] {
  const levels = new Map<string, OrderBookLevel>();
  for (const row of rows) {
    const raw = object(row);
    let level: OrderBookLevel;
    if (raw.price !== undefined) {
      level = {
        pricePerUnit: uint(raw.price, "price"),
        remainingAmount: uint(raw.amount, "amount"),
        orderCount: safeInteger(raw.orders, "orders"),
      };
    } else {
      const order = normalizeOrder(raw);
      if (order.orderType !== side || order.tokenId !== tokenId) throw new Error("Sổ lệnh có lệnh sai phía mua/bán hoặc khác lô.");
      level = { pricePerUnit: order.pricePerUnit, remainingAmount: order.remainingAmount, orderCount: 1 };
    }
    if (BigInt(level.pricePerUnit) <= 0n || BigInt(level.remainingAmount) <= 0n || level.orderCount <= 0) {
      throw new Error("Mức giá trong sổ lệnh phải có giá, khối lượng và số lệnh dương.");
    }
    const key = BigInt(level.pricePerUnit).toString();
    const prior = levels.get(key);
    levels.set(key, {
      pricePerUnit: key,
      remainingAmount: (BigInt(prior?.remainingAmount ?? "0") + BigInt(level.remainingAmount)).toString(),
      orderCount: safeInteger((BigInt(prior?.orderCount ?? 0) + BigInt(level.orderCount)).toString(), "orders"),
    });
  }
  return [...levels.values()].sort((a, b) => {
    const delta = BigInt(a.pricePerUnit) - BigInt(b.pricePerUnit);
    return delta === 0n ? 0 : (delta > 0n ? 1 : -1) * (side === "BID" ? -1 : 1);
  });
}

export function normalizeOrderBook(value: unknown, tokenId: string, eventTokenId?: unknown): OrderBookSnapshot {
  const data = object(value);
  const returnedId = field(data, "tokenId", "token_id");
  if ([returnedId, eventTokenId].some(id => id !== undefined && uint(id, "token_id") !== tokenId)) {
    throw new Error("API trả sổ lệnh của token khác.");
  }
  if (!Array.isArray(data.bids) || !Array.isArray(data.asks)) throw new Error("API thiếu bids/asks.");
  const lastPrice = field(data, "lastClearingPrice", "last_clearing_price");
  return {
    tokenId, bids: normalizeBookSide(data.bids, tokenId, "BID"), asks: normalizeBookSide(data.asks, tokenId, "ASK"),
    ...(lastPrice !== undefined ? { lastClearingPrice: uint(lastPrice, "last_clearing_price") } : {}),
  };
}
function describeError(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(item => typeof item === "object" && item ? String((item as JsonObject).msg ?? "Dữ liệu không hợp lệ") : String(item)).join("; ");
  return "Matching Engine từ chối yêu cầu.";
}

function formatErrorMessage(data: JsonObject, httpStatus: number): { error: string; errorCode?: string } {
  const errorCode = typeof data.error_code === "string"
    ? data.error_code
    : typeof data.errorCode === "string"
      ? data.errorCode
      : undefined;

  if (errorCode === "PRICE_OUT_OF_BOUNDS") {
    const baseDetail = typeof data.detail === "string" ? data.detail : "Giá đặt nằm ngoài biên độ Oracle cho phép.";
    const floorRaw = field(data, "floorMicroUsdc", "floor_micro_usdc");
    const ceilRaw = field(data, "ceilingMicroUsdc", "ceiling_micro_usdc");
    if (floorRaw !== undefined && ceilRaw !== undefined) {
      try {
        const floorUsd = microUsdcToUsd(BigInt(uint(floorRaw, "floor_micro_usdc")));
        const ceilUsd = microUsdcToUsd(BigInt(uint(ceilRaw, "ceiling_micro_usdc")));
        return { errorCode, error: `${baseDetail} (Biên độ hợp lệ: ${floorUsd} – ${ceilUsd} USDC/tCO₂e)` };
      } catch {
        return { errorCode, error: baseDetail };
      }
    }
    return { errorCode, error: baseDetail };
  }

  return { errorCode, error: describeError(data.detail ?? data.error ?? `HTTP ${httpStatus}`) };
}

export function normalizeOracleCorridor(value: unknown, expectedTokenId?: string): OracleCorridor {
  const data = object(value);
  const rawToken = field(data, "tokenId", "token_id");
  const tokenId = rawToken !== undefined ? uint(rawToken, "token_id") : (expectedTokenId ?? "0");
  if (expectedTokenId && tokenId !== expectedTokenId) {
    throw new Error("API trả dải giá Oracle của token khác.");
  }
  const deviationRaw = field(data, "deviationPct", "deviation_pct");
  const deviationPct = typeof deviationRaw === "number" && Number.isFinite(deviationRaw) ? deviationRaw : 0.2;
  return {
    tokenId,
    projectType: typeof data.project_type === "string" ? data.project_type : typeof data.projectType === "string" ? data.projectType : "DEFAULT",
    deviationPct,
    referenceMicroUsdc: uint(field(data, "referenceMicroUsdc", "reference_micro_usdc"), "reference_micro_usdc"),
    floorMicroUsdc: uint(field(data, "floorMicroUsdc", "floor_micro_usdc"), "floor_micro_usdc"),
    ceilingMicroUsdc: uint(field(data, "ceilingMicroUsdc", "ceiling_micro_usdc"), "ceiling_micro_usdc"),
    enforced: Boolean(data.enforced),
  };
}

export class MatchingApiClient {
  constructor(private baseUrl = API_BASE_URL, private fetcher: typeof fetch = (input, init) => fetch(input, init), private timeoutMs = 10000) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }
  private async request<T>(method: string, path: string, body: unknown, parse: (value: unknown) => T): Promise<ApiResponse<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let httpStatus: number | undefined;
    try {
      const response = await this.fetcher(`${this.baseUrl}/api/v1${path}`, {
        method, signal: controller.signal,
        ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
        cache: "no-store",
      });
      httpStatus = response.status;
      const rawText = await response.text();
      let payload: unknown;
      try {
        payload = JSON.parse(rawText);
      } catch {
        if (!response.ok) {
          return {
            success: false,
            error: `Máy chủ Matching Engine chưa phản hồi (HTTP ${response.status}).`,
            httpStatus: response.status,
            timestamp: Date.now(),
          };
        }
        throw new Error("Phản hồi API không phải JSON hợp lệ.");
      }
      const data = object(payload);
      if (!response.ok || data.success === false) {
        const formatted = formatErrorMessage(data, response.status);
        return {
          success: false,
          error: formatted.error,
          ...(formatted.errorCode ? { errorCode: formatted.errorCode } : {}),
          httpStatus: response.status,
          timestamp: Date.now(),
        };
      }
      return { success: true, data: parse(data.success === true ? data.data : payload), httpStatus: response.status, timestamp: Date.now() };
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "Lỗi không xác định";
      return {
        success: false,
        error: controller.signal.aborted ? "Matching Engine phản hồi quá lâu. Kiểm tra trạng thái lệnh trước khi gửi lại." : detail,
        ...(httpStatus !== undefined ? { httpStatus } : {}),
        timestamp: Date.now(),
      };
    } finally { clearTimeout(timer); }
  }
  submitOrder(order: SignedOrder): Promise<ApiResponse<SubmitOrderResponse>> {
    return this.request("POST", "/orders", {
      order: {
        orderId: order.orderId, trader: order.trader, orderType: order.orderType,
        tokenId: order.tokenId, amount: order.amount, pricePerUnit: order.pricePerUnit,
        nonce: order.nonce, deadline: order.deadline,
        ...(order.signsTimeInForce ? { timeInForce: order.timeInForce } : {}),
      },
      signature: order.signature,
      time_in_force: order.timeInForce === TimeInForce.IOC ? "IOC" : "GTC",
    }, value => {
      const data = object(value);
      const orderId = string(field(data, "orderId", "order_id"), "order_id");
      if (orderId.toLowerCase() !== order.orderId.toLowerCase()) throw new Error("API xác nhận sai mã lệnh.");
      return { orderId, status: status(data.status), ...(typeof data.message === "string" ? { message: data.message } : {}) };
    });
  }
  getOrder(orderId: string): Promise<ApiResponse<OrderBookEntry>> {
    return this.request("GET", `/orders/${encodeURIComponent(orderId)}`, undefined, value => {
      const order = normalizeOrder(value);
      if (order.orderId.toLowerCase() !== orderId.toLowerCase()) throw new Error("API trả sai mã lệnh.");
      return order;
    });
  }
  listOrders(trader: string, tokenId?: string): Promise<ApiResponse<OrderBookEntry[]>> {
    const params = new URLSearchParams({ trader });
    if (tokenId !== undefined && tokenId !== "") params.set("tokenId", tokenId);
    return this.request("GET", `/orders?${params.toString()}`, undefined, value => {
      const data = object(value);
      if (!Array.isArray(data.orders)) throw new Error("API thiếu danh sách lệnh orders.");
      const normalized = data.orders.map(item => normalizeOrder(item));
      return normalized.filter(order => !tokenId || order.tokenId === tokenId);
    });
  }
  cancelOrder(cancel: Pick<SignedCancelRequest, "orderId" | "signature" | "cancelNonce" | "deadline"> & Partial<Pick<SignedCancelRequest, "trader" | "chainId" | "verifyingContract">>): Promise<ApiResponse<SubmitOrderResponse>> {
    return this.request("DELETE", `/orders/${encodeURIComponent(cancel.orderId)}`, {
      signature: cancel.signature,
      cancelNonce: cancel.cancelNonce,
      deadline: cancel.deadline,
      ...(cancel.trader ? { trader: cancel.trader } : {}),
      ...(cancel.chainId ? { chainId: cancel.chainId } : {}),
      ...(cancel.verifyingContract ? { verifyingContract: cancel.verifyingContract } : {}),
    }, value => {
      const data = object(value);
      return { orderId: string(field(data, "orderId", "order_id"), "order_id"), status: status(data.status) };
    });
  }
  getOracleCorridor(tokenId: string): Promise<ApiResponse<OracleCorridor>> {
    return this.request("GET", `/oracle/corridor/${encodeURIComponent(tokenId)}`, undefined, value => normalizeOracleCorridor(value, tokenId));
  }
  listSessionMatches(sessionId: string): Promise<ApiResponse<SessionMatchDetail[]>> {
    return this.request("GET", `/sessions/${encodeURIComponent(sessionId)}/matches`, undefined, value => {
      const data = object(value);
      const rows = Array.isArray(data.matches) ? data.matches : [];
      return rows.map(row => {
        const item = object(row);
        const settlementRaw = String(item.settlement_status ?? "pending").toLowerCase();
        const settlementStatus = settlementRaw === "settled" || settlementRaw === "failed" ? settlementRaw : "pending";
        return {
          bidOrderId: string(field(item, "bidOrderId", "bid_order_id"), "bidOrderId"),
          askOrderId: string(field(item, "askOrderId", "ask_order_id"), "askOrderId"),
          tokenId: uint(field(item, "tokenId", "token_id"), "tokenId"),
          amount: uint(item.amount, "amount"),
          clearingPrice: uint(field(item, "clearingPrice", "clearing_price"), "clearingPrice"),
          tradeHash: typeof item.tradeHash === "string" ? item.tradeHash : null,
          settlementStatus,
          txHash: typeof item.tx_hash === "string" ? item.tx_hash : null,
          failureReason: typeof item.failure_reason === "string" ? item.failure_reason : null,
        };
      });
    });
  }
  getOrderBook(tokenId: string): Promise<ApiResponse<OrderBookSnapshot>> {
    return this.request("GET", `/orderbook/${encodeURIComponent(tokenId)}`, undefined, value => normalizeOrderBook(value, tokenId));
  }
  getCurrentSession(tokenId: string): Promise<ApiResponse<CurrentSession>> {
    return this.request("GET", `/sessions/current?token_id=${encodeURIComponent(tokenId)}`, undefined, value => {
      const data = object(value);
      const phase = data.phase;
      if (phase === undefined && data.next_session_id !== undefined && data.last_session_id !== undefined) {
        const next = uint(data.next_session_id, "next_session_id");
        const last = uint(data.last_session_id, "last_session_id");
        if (BigInt(next) !== BigInt(last) + 1n) throw new Error("API trả thứ tự phiên không hợp lệ.");
        return { mode: "manual", sessionId: next, tokenId };
      }
      if (!["CALL", "MATCH", "SETTLE"].includes(phase as string)) throw new Error("API trả giai đoạn phiên không hợp lệ.");
      const duration = safeInteger(field(data, "durationSeconds", "duration_seconds"), "duration_seconds");
      if (duration !== 300 && duration !== 900) throw new Error("Chu kỳ phiên phải là 300 hoặc 900 giây theo ADR-001.");
      return {
        mode: "scheduled", sessionId: string(field(data, "sessionId", "session_id"), "session_id"), tokenId,
        phase: phase as "CALL" | "MATCH" | "SETTLE", durationSeconds: duration,
        cutoffAt: safeInteger(field(data, "cutoffAt", "cutoff_at"), "cutoff_at"),
        phaseEndsAt: safeInteger(field(data, "phaseEndsAt", "phase_ends_at"), "phase_ends_at"),
      };
    });
  }
}

export const WS_EVENTS = ["orderbook.snapshot", "orderbook.update", "match.executed", "settlement.confirmed", "settlement.failed", "session.completed", "price.update"] as const;
export type WSEventType = typeof WS_EVENTS[number];
export interface WSMessage { event: WSEventType; data: unknown; tokenId?: unknown }
const aliases: Record<string, WSEventType> = { orderbook_update: "orderbook.update", trade_executed: "match.executed", session_completed: "session.completed", price_update: "price.update" };
export class OrderBookWebSocket {
  private ws: WebSocket | null = null;
  private handlers = new Map<WSEventType, Set<(message: WSMessage) => void>>();
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private attempts = 0;
  private stopped = true;
  constructor(private tokenId: string, private baseUrl = WS_BASE_URL, private createSocket = (url: string) => new WebSocket(url), private reconnectDelay = 2000) {}
  connect(): void {
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    this.stopped = false;
    try {
      const socket = this.createSocket(`${this.baseUrl.replace(/\/$/, "")}/ws/orderbook/${encodeURIComponent(this.tokenId)}`);
      this.ws = socket;
      socket.onopen = () => { this.attempts = 0; };
      socket.onmessage = event => {
        if (this.stopped || this.ws !== socket) return;
        try {
          const raw = object(JSON.parse(event.data));
          const name = typeof raw.event === "string" ? aliases[raw.event] ?? raw.event : "";
          if (!WS_EVENTS.includes(name as WSEventType)) return;
          const message: WSMessage = { event: name as WSEventType, data: raw.data, tokenId: field(raw, "tokenId", "token_id") };
          this.handlers.get(message.event)?.forEach(handler => handler(message));
        } catch { /* Ignore malformed messages; REST polling remains authoritative. */ }
      };
      socket.onclose = () => { if (this.ws === socket) { this.ws = null; this.reconnect(); } };
      socket.onerror = () => { /* onclose schedules reconnect. */ };
    } catch { this.reconnect(); }
  }
  on(event: WSEventType, handler: (message: WSMessage) => void): void {
    const handlers = this.handlers.get(event) ?? new Set(); handlers.add(handler); this.handlers.set(event, handlers);
  }
  disconnect(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    const socket = this.ws;
    this.ws = null;
    if (socket) { socket.onclose = null; socket.onmessage = null; socket.onopen = null; socket.close(); }
    this.handlers.clear();
  }
  private reconnect(): void {
    if (this.stopped || this.attempts >= 5) return;
    clearTimeout(this.reconnectTimer);
    const delay = this.reconnectDelay * 2 ** this.attempts++;
    this.reconnectTimer = setTimeout(() => { if (!this.stopped) this.connect(); }, delay);
  }
  get isConnected(): boolean { return this.ws?.readyState === 1; }
}
export const matchingApi = new MatchingApiClient();
export function createOrderBookWS(tokenId: string): OrderBookWebSocket { return new OrderBookWebSocket(tokenId); }
