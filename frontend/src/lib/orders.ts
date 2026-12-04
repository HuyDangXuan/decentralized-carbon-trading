import { encodeAbiParameters, formatUnits, isAddress, keccak256, parseUnits, stringToHex, zeroAddress, type Address, type Hex } from "viem";

export enum OrderType { BID = 0, ASK = 1 }
export enum TimeInForce { GTC = 0, IOC = 1 }
export const MAX_UINT128 = (1n << 128n) - 1n;
const MAX_UINT256 = (1n << 256n) - 1n;
// Deployed CarbonDoubleAuction EIP-712 Order struct (8 fields). Field order is part of the signature.
export const ORDER_TYPES = {
  Order: [
    { name: "orderId", type: "bytes32" }, { name: "trader", type: "address" },
    { name: "orderType", type: "uint8" }, { name: "tokenId", type: "uint256" },
    { name: "amount", type: "uint128" }, { name: "pricePerUnit", type: "uint128" },
    { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
  ],
} as const;
export const ORDER_TYPE_STRING = "Order(bytes32 orderId,address trader,uint8 orderType,uint256 tokenId,uint128 amount,uint128 pricePerUnit,uint256 nonce,uint256 deadline)";
export const CANCEL_TYPES = {
  CancelRequest: [
    { name: "orderId", type: "bytes32" },
    { name: "cancelNonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;
// Extended SRS §3.4 schema (9 fields, includes timeInForce) for forward compatibility.
export const SRS_ORDER_TYPES = {
  Order: [
    { name: "orderId", type: "bytes32" }, { name: "trader", type: "address" },
    { name: "orderType", type: "uint8" }, { name: "tokenId", type: "uint256" },
    { name: "amount", type: "uint128" }, { name: "pricePerUnit", type: "uint128" },
    { name: "timeInForce", type: "uint8" }, { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;
export const SRS_ORDER_TYPE_STRING = "Order(bytes32 orderId,address trader,uint8 orderType,uint256 tokenId,uint128 amount,uint128 pricePerUnit,uint8 timeInForce,uint256 nonce,uint256 deadline)";
const AMOY_ORDER_TYPEHASH = keccak256(stringToHex(ORDER_TYPE_STRING));
const SRS_ORDER_TYPEHASH = keccak256(stringToHex(SRS_ORDER_TYPE_STRING));

export function resolveOrderSigning(typeHash: Hex) {
  if (typeHash === AMOY_ORDER_TYPEHASH) return { types: ORDER_TYPES, signsTimeInForce: false as const };
  if (typeHash === SRS_ORDER_TYPEHASH) return { types: SRS_ORDER_TYPES, signsTimeInForce: true as const };
  throw new Error("Cấu trúc EIP-712 của hợp đồng chưa được hỗ trợ.");
}
export interface OrderParams {
  orderType: OrderType;
  tokenId: bigint;
  amount: bigint;
  pricePerUnit: bigint;
  timeInForce: TimeInForce;
  deadline?: bigint;
}
export interface OrderMessage {
  orderId: Hex;
  trader: Address;
  orderType: OrderType;
  tokenId: bigint;
  amount: bigint;
  pricePerUnit: bigint;
  nonce: bigint;
  deadline: bigint;
}
export interface SignedOrder {
  orderId: Hex;
  trader: Address;
  orderType: OrderType;
  timeInForce: TimeInForce;
  tokenId: string;
  amount: string;
  pricePerUnit: string;
  nonce: string;
  deadline: string;
  signature: Hex;
  signsTimeInForce?: boolean;
  chainId: number;
  verifyingContract: Address;
}
export function getEIP712Domain(chainId: number, verifyingContract: Address) {
  if (chainId !== 80002 && chainId !== 11155111) throw new Error("Mạng không được hỗ trợ.");
  if (!isAddress(verifyingContract) || verifyingContract.toLowerCase() === zeroAddress) throw new Error("Địa chỉ hợp đồng đấu giá chưa hợp lệ.");
  return { name: "EPU Carbon Double Auction", version: "2.0", chainId, verifyingContract } as const;
}
export function parseCreditAmount(value: string): bigint {
  if (!/^\d+$/.test(value)) throw new Error("Khối lượng phải là số nguyên tCO2e.");
  const amount = BigInt(value);
  if (amount < 1n || amount > MAX_UINT128) throw new Error("Khối lượng vượt giới hạn uint128 hoặc bằng 0.");
  return amount;
}
export function parseTokenId(value: string): bigint {
  if (!/^\d+$/.test(value) || BigInt(value) > MAX_UINT256) throw new Error("Token ID phải là số nguyên uint256.");
  return BigInt(value);
}
export function usdToMicroUsdc(value: string): bigint {
  if (!/^\d+(\.\d{1,6})?$/.test(value)) throw new Error("Giá USDC phải dương, tối đa 6 chữ số thập phân.");
  const price = parseUnits(value, 6);
  if (price < 1n || price > MAX_UINT128) throw new Error("Giá vượt giới hạn uint128 hoặc bằng 0.");
  return price;
}
export function microUsdcToUsd(value: bigint): string { return formatUnits(value, 6); }
export function computeRequiredUsdcMicro(amount: bigint, pricePerUnit: bigint): bigint {
  if (amount < 1n || pricePerUnit < 1n) throw new Error("Khối lượng và giá phải lớn hơn 0.");
  return amount * pricePerUnit;
}
export function buildOrderMessage(trader: Address, params: OrderParams, nonce: bigint, now = BigInt(Math.floor(Date.now() / 1000))): OrderMessage {
  if (!isAddress(trader) || trader.toLowerCase() === zeroAddress) throw new Error("Địa chỉ ví không hợp lệ.");
  if (![OrderType.BID, OrderType.ASK].includes(params.orderType)) throw new Error("Loại lệnh không hợp lệ.");
  if (![TimeInForce.GTC, TimeInForce.IOC].includes(params.timeInForce)) throw new Error("GTC/IOC không hợp lệ.");
  parseCreditAmount(params.amount.toString());
  parseTokenId(params.tokenId.toString());
  if (params.pricePerUnit < 1n || params.pricePerUnit > MAX_UINT128) throw new Error("Giá phải thuộc uint128 dương.");
  if (nonce < 0n || nonce > MAX_UINT256) throw new Error("Nonce không hợp lệ.");
  const deadline = params.deadline ?? now + 3600n;
  if (deadline <= now || deadline > MAX_UINT256) throw new Error("Thời hạn lệnh phải nằm trong tương lai.");
  // Exact FR-04 formula. The deployed Amoy schema leaves timeInForce to the engine.
  // Identical seven-field orders share an ID and must be deduplicated by the API.
  const orderId = keccak256(encodeAbiParameters(
    [{ type: "address" }, { type: "uint8" }, { type: "uint256" }, { type: "uint128" }, { type: "uint128" }, { type: "uint256" }, { type: "uint256" }],
    [trader, params.orderType, params.tokenId, params.amount, params.pricePerUnit, nonce, deadline],
  ));
  return {
    orderId,
    trader,
    orderType: params.orderType,
    tokenId: params.tokenId,
    amount: params.amount,
    pricePerUnit: params.pricePerUnit,
    nonce,
    deadline,
  };
}

export interface CancelRequestMessage {
  orderId: Hex;
  cancelNonce: bigint;
  deadline: bigint;
}

export interface SignedCancelRequest {
  orderId: Hex;
  trader: Address;
  cancelNonce: string;
  deadline: string;
  signature: Hex;
  chainId: number;
  verifyingContract: Address;
}

const BYTES32_REGEX = /^0x[0-9a-fA-F]{64}$/;

export function buildCancelMessage(
  orderId: Hex,
  cancelNonce: bigint,
  deadline?: bigint,
  now = BigInt(Math.floor(Date.now() / 1000))
): CancelRequestMessage {
  if (!BYTES32_REGEX.test(orderId)) throw new Error("Mã lệnh orderId phải là bytes32 hợp lệ.");
  if (cancelNonce < 0n || cancelNonce > MAX_UINT256) throw new Error("cancelNonce không hợp lệ.");
  const resolvedDeadline = deadline ?? now + 600n;
  if (resolvedDeadline <= now || resolvedDeadline > MAX_UINT256) {
    throw new Error("Thời hạn hủy lệnh phải nằm trong tương lai.");
  }
  return {
    orderId: orderId.toLowerCase() as Hex,
    cancelNonce,
    deadline: resolvedDeadline,
  };
}

export function toContractOrderTuple(order: SignedOrder): OrderMessage {
  return {
    orderId: order.orderId,
    trader: order.trader,
    orderType: order.orderType,
    tokenId: BigInt(order.tokenId),
    amount: BigInt(order.amount),
    pricePerUnit: BigInt(order.pricePerUnit),
    nonce: BigInt(order.nonce),
    deadline: BigInt(order.deadline),
  };
}
