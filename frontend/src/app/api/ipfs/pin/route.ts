/**
 * Server-side Next.js API Route để ghim Metadata JSON lên Pinata IPFS an toàn.
 * PINATA_JWT chỉ đọc ở phía server, tuyệt đối không lộ ra trình duyệt.
 */

import { NextResponse } from "next/server";
import {
  buildMockCidFromHash,
  computeMetadataHash,
  validateCarbonMetadata,
} from "../../../../lib/ipfs";

const PINATA_PIN_JSON_URL = "https://api.pinata.cloud/pinning/pinJSONToIPFS";
const DEFAULT_GATEWAY = "https://gateway.pinata.cloud/ipfs/";

export async function POST(request: Request) {
  let body: { metadata?: unknown };
  try {
    body = (await request.json()) as { metadata?: unknown };
  } catch {
    return NextResponse.json(
      { ok: false, error: "Payload JSON không hợp lệ." },
      { status: 400 },
    );
  }

  const metadata = body?.metadata;
  const validationErrors = validateCarbonMetadata(metadata);
  if (validationErrors.length > 0) {
    return NextResponse.json(
      { ok: false, error: `Metadata chưa đạt chuẩn schema: ${validationErrors[0]}` },
      { status: 400 },
    );
  }

  const { canonicalJson, metadataHash } = await computeMetadataHash(metadata);
  const parsedObj = JSON.parse(canonicalJson) as Record<string, unknown>;
  const pinataJwt = process.env.PINATA_JWT?.trim();

  if (!pinataJwt) {
    const mockCid = buildMockCidFromHash(metadataHash);
    return NextResponse.json({
      ok: true,
      mode: "mock",
      ipfsCID: mockCid,
      ipfsUri: `ipfs://${mockCid}`,
      gatewayUrl: `${DEFAULT_GATEWAY}${mockCid}`,
      metadataHash,
      canonicalJson,
      warning: "Chưa cấu hình PINATA_JWT trên server — đang dùng Mock CID mô phỏng local (Qm...).",
    });
  }

  try {
    const props = (parsedObj.properties ?? {}) as Record<string, unknown>;
    const pinName = `carbonchain-${String(props.project_id ?? "pdd")}.json`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);

    try {
      const pinataRes = await fetch(PINATA_PIN_JSON_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${pinataJwt}`,
        },
        body: JSON.stringify({
          pinataMetadata: { name: pinName },
          pinataContent: parsedObj,
        }),
        signal: controller.signal,
      });

      const pinataData = (await pinataRes.json()) as { IpfsHash?: string; error?: { details?: string } | string };
      if (!pinataRes.ok || !pinataData.IpfsHash) {
        const detail =
          typeof pinataData.error === "string"
            ? pinataData.error
            : pinataData.error?.details ?? `Pinata HTTP ${pinataRes.status}`;
        return NextResponse.json(
          { ok: false, error: `Pinata từ chối ghim IPFS: ${detail}` },
          { status: 502 },
        );
      }

      const cid = pinataData.IpfsHash;
      return NextResponse.json({
        ok: true,
        mode: "pinata",
        ipfsCID: cid,
        ipfsUri: `ipfs://${cid}`,
        gatewayUrl: `${DEFAULT_GATEWAY}${cid}`,
        metadataHash,
        canonicalJson,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không kết nối được tới Pinata API.";
    return NextResponse.json(
      { ok: false, error: `Lỗi kết nối Pinata IPFS: ${msg}` },
      { status: 502 },
    );
  }
}
