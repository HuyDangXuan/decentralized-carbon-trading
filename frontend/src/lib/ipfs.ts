/**
 * Tiện ích chuẩn hóa Metadata ERC-1155 theo `docs/METADATA_SCHEMA.json`,
 * tính mã băm SHA-256 (`bytes32 metadataHash`), và gọi API `/api/ipfs/pin`.
 */

import { isAddress, zeroAddress, type Address, type Hex } from "viem";

export const MAX_UINT128 = (1n << 128n) - 1n;
export const MIN_BUFFER_BPS = 1000;
export const MAX_BUFFER_BPS = 2000;
export const DEFAULT_BUFFER_BPS = 1500;

export const STANDARD_OPTIONS = [
  { label: "Verra VCS", standardType: 0, category: "Verra_VCS" },
  { label: "Verra VCS + CCB", standardType: 0, category: "Verra_VCS" },
  { label: "Verra VCS + SD VISta", standardType: 0, category: "Verra_VCS" },
  { label: "Gold Standard VER", standardType: 1, category: "Gold_Standard" },
  { label: "Gold Standard CER", standardType: 1, category: "Gold_Standard" },
  { label: "CDM", standardType: 2, category: "CDM" },
  { label: "Vietnam VCM", standardType: 3, category: "Vietnam_VCM" },
  { label: "Article 6.4", standardType: 3, category: "Article_6_4" },
] as const;

export type CarbonStandardName = (typeof STANDARD_OPTIONS)[number]["label"];

export const PROJECT_TYPE_OPTIONS = [
  { value: "FORESTRY_AFOLU", label: "Lâm nghiệp & Trồng rừng (FORESTRY_AFOLU)", assetClass: "forestry" },
  { value: "RENEWABLE_ENERGY", label: "Năng lượng tái tạo (RENEWABLE_ENERGY)", assetClass: "renewable_energy" },
  { value: "ENERGY_EFFICIENCY", label: "Tiết kiệm năng lượng (ENERGY_EFFICIENCY)", assetClass: "energy_efficiency" },
  { value: "COOKSTOVE", label: "Bếp cải tiến cộng đồng (COOKSTOVE)", assetClass: "cookstove" },
  { value: "WASTE_MANAGEMENT", label: "Xử lý chất thải (WASTE_MANAGEMENT)", assetClass: "waste_treatment" },
  { value: "BLUE_CARBON", label: "Rừng ngập mặn / Blue Carbon (BLUE_CARBON)", assetClass: "blue_carbon" },
  { value: "AGRICULTURE", label: "Nông nghiệp bền vững (AGRICULTURE)", assetClass: "agriculture" },
  { value: "TRANSPORT", label: "Giao thông xanh (TRANSPORT)", assetClass: "transport" },
  { value: "INDUSTRIAL_GAS", label: "Khí công nghiệp (INDUSTRIAL_GAS)", assetClass: "industrial_gas" },
  { value: "OTHER", label: "Lĩnh vực khác (OTHER)", assetClass: "other" },
] as const;

export type ProjectTypeCode = (typeof PROJECT_TYPE_OPTIONS)[number]["value"];

const STANDARD_MAP = new Map<string, (typeof STANDARD_OPTIONS)[number]>(
  STANDARD_OPTIONS.map((item) => [item.label, item]),
);
const PROJECT_TYPE_MAP = new Map<string, (typeof PROJECT_TYPE_OPTIONS)[number]>(
  PROJECT_TYPE_OPTIONS.map((item) => [item.value, item]),
);

const PROJECT_ID_RE = /^(?:[A-Z]{2,3}-[A-Z]{2,5}-\d{4}-\d{3,6}|VCS-\d+|GS-\d+)$/;
const COUNTRY_RE = /^[A-Z]{2}$/;
const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export interface DeveloperProjectInput {
  tokenId: string;
  projectId: string;
  projectName: string;
  standard: CarbonStandardName;
  projectType: ProjectTypeCode;
  methodology: string;
  country: string;
  region: string;
  vintageYear: number;
  totalIssuedTco2e: string;
  bufferPoolBps: number;
  developerAddress: string;
  developerName?: string;
  mrvNotes?: string;
  imageUri?: string;
}

export interface CarbonCreditMetadata {
  name: string;
  description: string;
  image: string;
  decimals: 0;
  unit: "tCO2e";
  price_unit: "USDC";
  price_decimals: 6;
  properties: {
    project_id: string;
    standard: CarbonStandardName;
    methodology: string;
    project_type: ProjectTypeCode;
    vintage_year: number;
    vintage_period: {
      start_date: string;
      end_date: string;
    };
    total_issued_tCO2e: number;
    country: string;
    region: string;
    developer: string;
    developer_name?: string;
    verifier: string;
    verified_at: number;
    status: "VERIFIED_ACTIVE";
    additionality: "PROVEN";
    permanence_risk_buffer: number;
    asset_class: string;
    standard_category: string;
    vintage_window: {
      start_year: number;
      end_year: number;
    };
    is_fungible_pool: boolean;
    fungibility_group_id: string;
    mrv_notes?: string;
  };
}

export interface PinMetadataResponse {
  ok: boolean;
  mode: "pinata" | "mock";
  ipfsCID: string;
  ipfsUri: string;
  gatewayUrl: string;
  metadataHash: Hex;
  canonicalJson: string;
  warning?: string;
  error?: string;
}

export function getStandardInfo(standard: string) {
  const info = STANDARD_MAP.get(standard);
  if (!info) {
    throw new Error(`Tiêu chuẩn "${standard}" không thuộc danh mục hỗ trợ trong METADATA_SCHEMA.json.`);
  }
  return info;
}

export function getProjectTypeInfo(projectType: string) {
  const info = PROJECT_TYPE_MAP.get(projectType);
  if (!info) {
    throw new Error(`Loại dự án "${projectType}" không thuộc danh mục hỗ trợ.`);
  }
  return info;
}

export function parseMintParameters(input: {
  to: string;
  tokenId: string;
  totalAmount: string;
  vintageYear: number;
  standardType: number;
  bufferBps: number;
}) {
  if (!isAddress(input.to) || input.to.toLowerCase() === zeroAddress) {
    throw new Error("Địa chỉ ví nhận tín chỉ (Project Owner) không hợp lệ.");
  }
  if (!/^\d+$/.test(input.tokenId.trim())) {
    throw new Error("Token ID phải là số nguyên không âm.");
  }
  const tokenId = BigInt(input.tokenId.trim());
  if (!/^\d+$/.test(input.totalAmount.trim())) {
    throw new Error("Khối lượng phát hành phải là số nguyên dương (tCO2e).");
  }
  const totalAmount = BigInt(input.totalAmount.trim());
  if (totalAmount < 1n || totalAmount > MAX_UINT128) {
    throw new Error("Khối lượng phát hành phải nằm trong khoảng [1, uint128 max].");
  }
  if (!Number.isInteger(input.vintageYear) || input.vintageYear < 2000 || input.vintageYear > 2100) {
    throw new Error("Năm Vintage phải là số nguyên trong khoảng 2000 - 2100.");
  }
  if (!Number.isInteger(input.standardType) || input.standardType < 0 || input.standardType > 3) {
    throw new Error("standardType phải nằm trong [0..3].");
  }
  if (!Number.isInteger(input.bufferBps) || input.bufferBps < MIN_BUFFER_BPS || input.bufferBps > MAX_BUFFER_BPS) {
    throw new Error("Tỷ lệ Buffer Pool phải từ 1000 đến 2000 bps (10% - 20%).");
  }

  const bufferAmount = (totalAmount * BigInt(input.bufferBps)) / 10000n;
  const circulatingAmount = totalAmount - bufferAmount;

  return {
    to: input.to as Address,
    tokenId,
    totalAmount,
    vintageYear: input.vintageYear,
    standardType: input.standardType,
    bufferBps: input.bufferBps,
    bufferAmount,
    circulatingAmount,
  };
}

/** Sắp xếp đệ quy mọi key để đảm bảo JSON chuẩn tắc (tương đương Python json.dumps(..., sort_keys=True)). */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalizeJson(v)}`).join(",")}}`;
}

/** Băm SHA-256 chuỗi UTF-8 thành `bytes32` hex (`0x...`) tương thích Solidity. */
export async function computeSha256Bytes32(content: string): Promise<Hex> {
  const encoded = new TextEncoder().encode(content);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  const bytes = new Uint8Array(digest);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `0x${hex}` as Hex;
}

export async function computeMetadataHash(metadata: unknown): Promise<{ canonicalJson: string; metadataHash: Hex }> {
  const canonicalJson = canonicalizeJson(metadata);
  const metadataHash = await computeSha256Bytes32(canonicalJson);
  return { canonicalJson, metadataHash };
}

/** Tạo mock CIDv0 hợp lệ (`Qm...`, 46 ký tự base58) xác định từ hash khi dev chưa có PINATA_JWT. */
export function buildMockCidFromHash(metadataHash: Hex): string {
  const cleanHex = metadataHash.replace(/^0x/, "");
  let chars = "Qm";
  for (let i = 0; i < 44; i++) {
    const byteHex = cleanHex.slice((i * 2) % cleanHex.length, ((i * 2) % cleanHex.length) + 2);
    const val = Number.parseInt(byteHex || "00", 16);
    chars += BASE58_ALPHABET[(val + i * 7) % BASE58_ALPHABET.length];
  }
  return chars;
}

/** Xây dựng gói Metadata JSON tuân thủ 100% `docs/METADATA_SCHEMA.json` và `scripts/validate_metadata.py`. */
export function buildCarbonMetadata(input: DeveloperProjectInput, verifiedAtSec = Math.floor(Date.now() / 1000)): CarbonCreditMetadata {
  const projectId = input.projectId.trim();
  const projectName = input.projectName.trim();
  const methodology = input.methodology.trim();
  const country = input.country.trim().toUpperCase();
  const region = input.region.trim();

  if (!PROJECT_ID_RE.test(projectId)) {
    throw new Error("Mã dự án không đúng định dạng (vd: VN-FOR-2026-001, VCS-1234, GS-5678).");
  }
  if (!projectName) throw new Error("Vui lòng nhập Tên dự án.");
  if (!methodology) throw new Error("Vui lòng nhập Phương pháp luận (Methodology).");
  if (!COUNTRY_RE.test(country)) throw new Error("Mã quốc gia phải gồm đúng 2 chữ cái in hoa (vd: VN).");
  if (!region) throw new Error("Vui lòng nhập Khu vực / Tỉnh thành triển khai.");

  const stdInfo = getStandardInfo(input.standard);
  const typeInfo = getProjectTypeInfo(input.projectType);

  const mintCheck = parseMintParameters({
    to: input.developerAddress,
    tokenId: input.tokenId || "0",
    totalAmount: input.totalIssuedTco2e,
    vintageYear: input.vintageYear,
    standardType: stdInfo.standardType,
    bufferBps: input.bufferPoolBps,
  });

  if (mintCheck.totalAmount > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Khối lượng vượt quá giới hạn số nguyên JSON an toàn.");
  }

  const image = (input.imageUri?.trim() || "ipfs://bafybeihdwdcefgh4dqkjv678projectcoverimage");
  if (!image.startsWith("ipfs://")) {
    throw new Error("Ảnh đại diện phải bắt đầu bằng ipfs:// theo chuẩn METADATA_SCHEMA.json.");
  }

  const fungibilityGroupId = `${typeInfo.assetClass}_${input.vintageYear}-${input.vintageYear}_${stdInfo.category}`;

  return {
    name: `Carbon Credit - ${projectName} (${input.vintageYear})`,
    description: `Verified Carbon Credit under standard ${input.standard}`,
    image,
    decimals: 0,
    unit: "tCO2e",
    price_unit: "USDC",
    price_decimals: 6,
    properties: {
      project_id: projectId,
      standard: input.standard,
      methodology,
      project_type: input.projectType,
      vintage_year: input.vintageYear,
      vintage_period: {
        start_date: `${input.vintageYear}-01-01`,
        end_date: `${input.vintageYear}-12-31`,
      },
      total_issued_tCO2e: Number(mintCheck.totalAmount),
      country,
      region,
      developer: mintCheck.to,
      ...(input.developerName?.trim() ? { developer_name: input.developerName.trim() } : {}),
      verifier: "EPU_Decentralized_Carbon_Auditor",
      verified_at: verifiedAtSec,
      status: "VERIFIED_ACTIVE",
      additionality: "PROVEN",
      permanence_risk_buffer: input.bufferPoolBps / 100,
      asset_class: typeInfo.assetClass,
      standard_category: stdInfo.category,
      vintage_window: {
        start_year: input.vintageYear,
        end_year: input.vintageYear,
      },
      is_fungible_pool: true,
      fungibility_group_id: fungibilityGroupId,
      ...(input.mrvNotes?.trim() ? { mrv_notes: input.mrvNotes.trim() } : {}),
    },
  };
}

/** Kiểm tra gói Metadata JSON so với các quy tắc bắt buộc của `docs/METADATA_SCHEMA.json`. */
export function validateCarbonMetadata(metadata: unknown): string[] {
  const errors: string[] = [];
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return ["Metadata phải là một JSON Object."];
  }
  const m = metadata as Record<string, unknown>;
  for (const field of ["name", "description", "image", "decimals", "unit", "price_unit", "price_decimals", "properties"]) {
    if (m[field] === undefined || m[field] === null || m[field] === "") {
      errors.push(`Thiếu trường bắt buộc ở root: ${field}`);
    }
  }
  if (typeof m.image === "string" && !m.image.startsWith("ipfs://")) {
    errors.push("Trường image phải bắt đầu bằng 'ipfs://'.");
  }
  if (m.decimals !== 0) errors.push("decimals phải bằng 0.");
  if (m.unit !== "tCO2e") errors.push("unit phải là 'tCO2e'.");
  if (m.price_unit !== "USDC") errors.push("price_unit phải là 'USDC'.");
  if (m.price_decimals !== 6) errors.push("price_decimals phải bằng 6.");

  const p = m.properties as Record<string, unknown> | undefined;
  if (!p || typeof p !== "object" || Array.isArray(p)) {
    errors.push("properties phải là một object.");
    return errors;
  }

  const requiredProps = [
    "project_id", "standard", "vintage_year", "total_issued_tCO2e",
    "developer", "verifier", "verified_at", "status", "methodology",
    "country", "region", "additionality", "permanence_risk_buffer",
    "asset_class", "standard_category", "vintage_window", "is_fungible_pool",
  ];
  for (const field of requiredProps) {
    if (p[field] === undefined || p[field] === null || p[field] === "") {
      errors.push(`Thiếu trường properties.${field}`);
    }
  }

  if (typeof p.project_id === "string" && !PROJECT_ID_RE.test(p.project_id)) {
    errors.push("properties.project_id không khớp định dạng chuẩn (vd: VN-FOR-2026-001).");
  }
  if (typeof p.standard === "string" && !STANDARD_MAP.has(p.standard)) {
    errors.push("properties.standard không hợp lệ.");
  }
  if (typeof p.country === "string" && !COUNTRY_RE.test(p.country)) {
    errors.push("properties.country phải gồm 2 chữ cái in hoa.");
  }
  if (typeof p.vintage_year !== "number" || p.vintage_year < 2000 || p.vintage_year > 2100) {
    errors.push("properties.vintage_year phải nằm trong [2000, 2100].");
  }
  if (typeof p.total_issued_tCO2e !== "number" || !Number.isInteger(p.total_issued_tCO2e) || p.total_issued_tCO2e < 1) {
    errors.push("properties.total_issued_tCO2e phải là số nguyên >= 1.");
  }
  if (typeof p.permanence_risk_buffer === "number") {
    const bps = p.permanence_risk_buffer * 100;
    if (!Number.isInteger(bps) || bps < MIN_BUFFER_BPS || bps > MAX_BUFFER_BPS) {
      errors.push("properties.permanence_risk_buffer phải tương ứng 1000-2000 bps (10%-20%).");
    }
  }

  return errors;
}

/** Gửi Metadata JSON tới Next.js Server API `/api/ipfs/pin` để ghim lên Pinata (hoặc mock CID khi thiếu JWT). */
export async function pinMetadataToIpfs(metadata: CarbonCreditMetadata): Promise<PinMetadataResponse> {
  const response = await fetch("/api/ipfs/pin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ metadata }),
  });
  const payload = (await response.json()) as PinMetadataResponse;
  if (!response.ok || !payload.ok) {
    throw new Error(payload.error || `Không ghim được metadata lên IPFS (HTTP ${response.status}).`);
  }
  return payload;
}
