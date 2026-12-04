/**
 * Lưu trữ cục bộ hàng đợi hồ sơ PDD/MRV giữa Portal 1 (Project Developer)
 * và Portal 2 (Verifier / VVB) trong cùng trình duyệt.
 */

import type { Address, Hash, Hex } from "viem";
import {
  buildCarbonMetadata,
  buildMockCidFromHash,
  canonicalizeJson,
  computeSha256Bytes32,
  type CarbonCreditMetadata,
  type CarbonStandardName,
  type ProjectTypeCode,
} from "./ipfs";

export type DossierStatus = "PENDING_VERIFICATION" | "NEEDS_REVISION" | "MINTED";

export interface PddDossier {
  id: string;
  tokenId: string;
  projectId: string;
  projectName: string;
  standard: CarbonStandardName;
  standardType: number;
  projectType: ProjectTypeCode;
  methodology: string;
  country: string;
  region: string;
  vintageYear: number;
  totalAmount: string;
  bufferBps: number;
  recipientAddress: Address;
  developerName?: string;
  mrvNotes?: string;
  metadata: CarbonCreditMetadata;
  canonicalJson: string;
  metadataHash: Hex;
  ipfsCID: string;
  pinMode: "pinata" | "mock";
  status: DossierStatus;
  verifierNote?: string;
  mintTxHash?: Hash;
  createdAt: string;
  updatedAt: string;
}

const STORAGE_KEY = "carbonchain.pdd_dossiers.v1";

/** Tạo một hồ sơ mẫu mặc định khớp Wireframe `01`/`02` và `METADATA_SCHEMA.json`. */
export async function createSeedDossier(): Promise<PddDossier> {
  const input = {
    tokenId: "102",
    projectId: "VN-FOR-2026-102",
    projectName: "Trồng rừng phòng hộ Tây Bắc (Đợt 2)",
    standard: "Verra VCS" as const,
    projectType: "FORESTRY_AFOLU" as const,
    methodology: "VM0015 - Avoided Unplanned Deforestation",
    country: "VN",
    region: "Sơn La",
    vintageYear: 2026,
    totalIssuedTco2e: "1000",
    bufferPoolBps: 1500,
    developerAddress: "0xF6dD392EE535fdeDC37C0f3517b3795806f0B5d5",
    developerName: "Công ty TNHH Trồng Rừng Xanh Tây Bắc",
    mrvNotes: "Hồ sơ PDD & báo cáo MRV lô #102 sẵn sàng cho VVB kiểm tra SHA-256 và đúc thử nghiệm trên Polygon Amoy.",
  };
  const metadata = buildCarbonMetadata(input, 1796340000);
  const canonicalJson = canonicalizeJson(metadata);
  const metadataHash = await computeSha256Bytes32(canonicalJson);
  const ipfsCID = buildMockCidFromHash(metadataHash);
  const now = "2026-12-04T12:00:00.000Z";

  return {
    id: input.projectId,
    tokenId: input.tokenId,
    projectId: input.projectId,
    projectName: input.projectName,
    standard: input.standard,
    standardType: 0,
    projectType: input.projectType,
    methodology: input.methodology,
    country: input.country,
    region: input.region,
    vintageYear: input.vintageYear,
    totalAmount: input.totalIssuedTco2e,
    bufferBps: input.bufferPoolBps,
    recipientAddress: input.developerAddress as Address,
    developerName: input.developerName,
    mrvNotes: input.mrvNotes,
    metadata,
    canonicalJson,
    metadataHash,
    ipfsCID,
    pinMode: "mock",
    status: "PENDING_VERIFICATION",
    createdAt: now,
    updatedAt: now,
  };
}

export async function loadDossiers(): Promise<PddDossier[]> {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = [await createSeedDossier()];
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as PddDossier[];
  } catch {
    // Fallback to clean seed if localStorage corrupted
  }
  return [await createSeedDossier()];
}

export function saveDossiers(dossiers: PddDossier[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(dossiers));
}

export function upsertDossier(dossiers: PddDossier[], next: PddDossier): PddDossier[] {
  const updated = [next, ...dossiers.filter((item) => item.id !== next.id)];
  saveDossiers(updated);
  return updated;
}
