import { isAddress, zeroAddress, type Address } from "viem";
export { CARBON_CREDIT_1155_ABI } from "./CarbonCredit1155ABI";
export { CARBON_DOUBLE_AUCTION_ABI, AUCTION_ABI_READY, AUCTION_NONCE_FUNCTION } from "./CarbonDoubleAuctionABI";
export { MOCK_USDC_ABI } from "./MockUSDCABI";

function configuredAddress(value?: string): Address | undefined {
  return value && isAddress(value) && value.toLowerCase() !== zeroAddress ? value as Address : undefined;
}

const AMOY_DEFAULTS = {
  carbonCredit1155: "0x851978601b47a61B8aF3bcC1707B689Fbc977697" as Address,
  carbonDoubleAuction: "0x45A7A90b137db756B5d9a3F9425754CcF15f5e56" as Address,
  mockUsdc: "0xe35681b0882d533458d22B344268642136ebD813" as Address,
  evccFaucet: "0xcD5D000E52Ab50EbDC57Ea3356fC0A172d55F7ED" as Address,
} as const;

export const CONTRACT_ADDRESSES = {
  polygonAmoy: {
    carbonCredit1155:
      configuredAddress(process.env.NEXT_PUBLIC_CARBON_CREDIT_ADDRESS ?? process.env.NEXT_PUBLIC_AMOY_CARBON_CREDIT_ADDRESS)
      ?? AMOY_DEFAULTS.carbonCredit1155,
    carbonDoubleAuction:
      configuredAddress(process.env.NEXT_PUBLIC_CARBON_AUCTION_ADDRESS ?? process.env.NEXT_PUBLIC_AMOY_AUCTION_ADDRESS)
      ?? AMOY_DEFAULTS.carbonDoubleAuction,
    mockUsdc:
      configuredAddress(process.env.NEXT_PUBLIC_MOCK_USDC_ADDRESS)
      ?? AMOY_DEFAULTS.mockUsdc,
    evccFaucet:
      configuredAddress(process.env.NEXT_PUBLIC_AMOY_EVCC_FAUCET_ADDRESS)
      ?? configuredAddress(process.env.NEXT_PUBLIC_EVCC_FAUCET_ADDRESS)
      ?? AMOY_DEFAULTS.evccFaucet,
  },
  sepolia: {
    carbonCredit1155: configuredAddress(process.env.NEXT_PUBLIC_SEPOLIA_CARBON_CREDIT_ADDRESS),
    carbonDoubleAuction: configuredAddress(process.env.NEXT_PUBLIC_SEPOLIA_AUCTION_ADDRESS),
    mockUsdc: undefined,
    evccFaucet: undefined,
  },
} as const;

export function getContractAddresses(chainId?: number) {
  if (chainId === 80002) return CONTRACT_ADDRESSES.polygonAmoy;
  if (chainId === 11155111) return CONTRACT_ADDRESSES.sepolia;
  return undefined;
}

export function requireContractAddress(chainId: number | undefined, key: "carbonCredit1155" | "carbonDoubleAuction"): Address {
  const address = getContractAddresses(chainId)?.[key];
  if (!address) throw new Error("Chưa cấu hình hợp đồng cho mạng đang kết nối.");
  return address;
}
