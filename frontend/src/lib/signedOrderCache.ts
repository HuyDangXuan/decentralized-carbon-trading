import type { SignedOrder } from "./orders";

const STORAGE_PREFIX = "carbonchain.signedOrders.v1:";
const MAX_CACHED_ORDERS = 100;

function storageKey(chainId: number, trader: string): string {
  return `${STORAGE_PREFIX}${chainId}:${trader.toLowerCase()}`;
}

export function loadCachedSignedOrders(chainId: number | undefined, trader: string | undefined): Record<string, SignedOrder> {
  if (typeof window === "undefined" || !chainId || !trader) return {};
  try {
    const raw = window.localStorage.getItem(storageKey(chainId, trader));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, SignedOrder> = {};
    for (const [id, order] of Object.entries(parsed as Record<string, SignedOrder>)) {
      if (order && typeof order === "object" && typeof order.signature === "string" && typeof order.nonce === "string") {
        out[id.toLowerCase()] = order;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function cacheSignedOrder(order: SignedOrder): void {
  if (typeof window === "undefined") return;
  try {
    const existing = loadCachedSignedOrders(order.chainId, order.trader);
    const updated = { [order.orderId.toLowerCase()]: order, ...existing };
    const entries = Object.entries(updated).slice(0, MAX_CACHED_ORDERS);
    window.localStorage.setItem(storageKey(order.chainId, order.trader), JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* Ignore localStorage quota or private-browsing errors. */
  }
}
