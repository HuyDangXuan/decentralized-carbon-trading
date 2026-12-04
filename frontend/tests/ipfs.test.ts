import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildCarbonMetadata,
  buildMockCidFromHash,
  canonicalizeJson,
  computeMetadataHash,
  MAX_UINT128,
  parseMintParameters,
  validateCarbonMetadata,
} from "../src/lib/ipfs";
import { createSeedDossier } from "../src/lib/pddStore";

const VALID_DEV = "0xF6dD392EE535fdeDC37C0f3517b3795806f0B5d5" as const;

test("parseMintParameters computes exact buffer split and rejects out-of-range inputs", () => {
  const parsed = parseMintParameters({
    to: VALID_DEV,
    tokenId: "102",
    totalAmount: "1000",
    vintageYear: 2026,
    standardType: 0,
    bufferBps: 1500,
  });
  assert.equal(parsed.circulatingAmount, 850n);
  assert.equal(parsed.bufferAmount, 150n);

  // Biên dưới/trên uint128 & bufferBps [1000..2000]
  const maxParsed = parseMintParameters({
    to: VALID_DEV,
    tokenId: "103",
    totalAmount: MAX_UINT128.toString(),
    vintageYear: 2026,
    standardType: 3,
    bufferBps: 2000,
  });
  assert.equal(maxParsed.circulatingAmount + maxParsed.bufferAmount, MAX_UINT128);

  assert.throws(() => parseMintParameters({ to: "0x0000000000000000000000000000000000000000", tokenId: "102", totalAmount: "100", vintageYear: 2026, standardType: 0, bufferBps: 1500 }));
  assert.throws(() => parseMintParameters({ to: VALID_DEV, tokenId: "102", totalAmount: "0", vintageYear: 2026, standardType: 0, bufferBps: 1500 }));
  assert.throws(() => parseMintParameters({ to: VALID_DEV, tokenId: "102", totalAmount: (MAX_UINT128 + 1n).toString(), vintageYear: 2026, standardType: 0, bufferBps: 1500 }));
  assert.throws(() => parseMintParameters({ to: VALID_DEV, tokenId: "102", totalAmount: "100", vintageYear: 2026, standardType: 0, bufferBps: 900 }));
  assert.throws(() => parseMintParameters({ to: VALID_DEV, tokenId: "102", totalAmount: "100", vintageYear: 2026, standardType: 0, bufferBps: 2100 }));
});

test("buildCarbonMetadata produces schema-valid metadata matching docs/METADATA_SCHEMA.json", () => {
  const metadata = buildCarbonMetadata({
    tokenId: "102",
    projectId: "VN-FOR-2026-102",
    projectName: "Trồng rừng phòng hộ Tây Bắc",
    standard: "Verra VCS + CCB",
    projectType: "FORESTRY_AFOLU",
    methodology: "VM0015",
    country: "vn",
    region: "Sơn La",
    vintageYear: 2026,
    totalIssuedTco2e: "5000",
    bufferPoolBps: 1500,
    developerAddress: VALID_DEV,
  }, 1796340000);

  assert.deepEqual(validateCarbonMetadata(metadata), []);
  assert.equal(metadata.properties.country, "VN");
  assert.equal(metadata.properties.standard_category, "Verra_VCS");
  assert.equal(metadata.properties.asset_class, "forestry");
  assert.equal(metadata.properties.permanence_risk_buffer, 15);
  assert.equal(metadata.properties.fungibility_group_id, "forestry_2026-2026_Verra_VCS");

  const verraSamplePath = resolve(process.cwd(), "../docs/examples/example_verra_vcs.json");
  const verraSample = JSON.parse(readFileSync(verraSamplePath, "utf8")) as unknown;
  assert.deepEqual(validateCarbonMetadata(verraSample), []);
});

test("computeMetadataHash produces key-order-independent bytes32 SHA-256 matching Node crypto", async () => {
  const objA = { b: 2, nested: { z: true, a: "x" }, a: 1 };
  const objB = { a: 1, nested: { a: "x", z: true }, b: 2 };

  const resA = await computeMetadataHash(objA);
  const resB = await computeMetadataHash(objB);
  assert.equal(resA.canonicalJson, resB.canonicalJson);
  assert.equal(resA.metadataHash, resB.metadataHash);
  assert.match(resA.metadataHash, /^0x[0-9a-f]{64}$/);

  const expected = "0x" + createHash("sha256").update(canonicalizeJson(objA), "utf8").digest("hex");
  assert.equal(resA.metadataHash, expected);

  const mockCid = buildMockCidFromHash(resA.metadataHash);
  assert.match(mockCid, /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/);
});

test("createSeedDossier builds a valid pending PDD dossier with matching SHA-256", async () => {
  const dossier = await createSeedDossier();
  const { metadataHash } = await computeMetadataHash(dossier.metadata);
  assert.equal(dossier.status, "PENDING_VERIFICATION");
  assert.equal(dossier.metadataHash, metadataHash);
  assert.deepEqual(validateCarbonMetadata(dossier.metadata), []);
});
