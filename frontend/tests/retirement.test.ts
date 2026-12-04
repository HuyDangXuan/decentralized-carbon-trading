import test from "node:test";
import assert from "node:assert/strict";
import { encodeAbiParameters, encodeEventTopics, type Log } from "viem";
import { CARBON_CREDIT_1155_ABI } from "../src/contracts/CarbonCredit1155ABI";
import { buildQrSvgPath, encodeQrMatrix } from "../src/lib/qrCode";
import {
  buildBlockExplorerTxUrl,
  buildRetirementCertificate,
  formatRetirementReason,
  getCarbonStandardLabel,
  MAX_UINT128,
  parseCombinedRetirementReason,
  parseRetiredEventFromLogs,
  parseRetirementAmount,
  resolveIpfsUrl,
} from "../src/lib/retirement";

const SAMPLE_TX = "0x007c649d04977c061b132081743af2a23b0ec55a1af116b8a1064f217b4e128e" as const;
const CREDIT_ADDR = "0x851978601b47a61B8aF3bcC1707B689Fbc977697" as const;
const USER_ADDR = "0xF6dD392EE535fdeDC37C0f3517b3795806f0B5d5" as const;

test("CarbonCredit1155ABI matches CarbonCredit1155.sol retirement and mint signatures", () => {
  const retireFn = CARBON_CREDIT_1155_ABI.find(
    (item) => item.type === "function" && item.name === "retireCarbonCredit",
  );
  assert.ok(retireFn && retireFn.type === "function");
  assert.deepEqual(
    retireFn.inputs.map((inp) => inp.type),
    ["uint256", "uint128", "string"],
  );
  assert.equal(
    CARBON_CREDIT_1155_ABI.some(
      (item) => item.type === "function" && (item as { name?: string }).name === "mintCarbonCredit",
    ),
    false,
  );
  assert.equal(
    CARBON_CREDIT_1155_ABI.some((item) => item.type === "function" && item.name === "mintProjectLot"),
    true,
  );
});

test("parseRetirementAmount validates positive uint128 and balance limits", () => {
  assert.equal(parseRetirementAmount("25", 100n), 25n);
  assert.equal(parseRetirementAmount("100", 100n), 100n);
  assert.equal(parseRetirementAmount(MAX_UINT128.toString()), MAX_UINT128);
  for (const bad of ["0", "-1", "1.5", "abc", ""]) {
    assert.throws(() => parseRetirementAmount(bad, 100n));
  }
  assert.throws(() => parseRetirementAmount("101", 100n), /Số dư khả dụng chỉ còn 100 EVCC/);
  assert.throws(() => parseRetirementAmount((MAX_UINT128 + 1n).toString()));
});

test("formatRetirementReason and parseCombinedRetirementReason round-trip beneficiary and reason", () => {
  const combined = formatRetirementReason("Đại học Điện Lực", "Bù đắp phát thải ESG 2026");
  assert.equal(combined, "[Đại học Điện Lực] Bù đắp phát thải ESG 2026");
  assert.deepEqual(parseCombinedRetirementReason(combined), {
    beneficiary: "Đại học Điện Lực",
    reason: "Bù đắp phát thải ESG 2026",
  });
  assert.throws(() => formatRetirementReason("   ", "Reason"));
  assert.throws(() => formatRetirementReason("EVN", "  "));
});

test("parseRetiredEventFromLogs decodes CarbonCreditsRetired event from receipt logs", () => {
  const topics = encodeEventTopics({
    abi: CARBON_CREDIT_1155_ABI,
    eventName: "CarbonCreditsRetired",
    args: {
      tokenId: 101n,
      beneficiary: USER_ADDR,
      operator: USER_ADDR,
    },
  });
  const data = encodeAbiParameters(
    [{ type: "uint128" }, { type: "string" }],
    [25n, "[EVN] Net Zero 2026"],
  );
  const fakeLogs = [
    {
      address: CREDIT_ADDR,
      topics,
      data,
      blockHash: `0x${"11".repeat(32)}`,
      blockNumber: 100n,
      logIndex: 0,
      removed: false,
      transactionHash: SAMPLE_TX,
      transactionIndex: 0,
    } as unknown as Log,
  ];
  const decoded = parseRetiredEventFromLogs(fakeLogs, CREDIT_ADDR);
  assert.ok(decoded);
  assert.equal(decoded.tokenId, 101n);
  assert.equal(decoded.beneficiary.toLowerCase(), USER_ADDR.toLowerCase());
  assert.equal(decoded.amount, 25n);
  assert.equal(decoded.retirementReason, "[EVN] Net Zero 2026");
});

test("QR code matrix encodes PolygonScan Tx URL with valid finder and timing patterns", () => {
  const url = buildBlockExplorerTxUrl(SAMPLE_TX, 80002);
  assert.equal(url, `https://amoy.polygonscan.com/tx/${SAMPLE_TX}`);
  const matrix = encodeQrMatrix(url);
  assert.equal(matrix.version, 6);
  assert.equal(matrix.size, 41);

  // Kiểm tra góc định vị trên-trái (7x7) và điểm đen cố định (4*V + 9, 8)
  for (let i = 0; i < 7; i++) {
    assert.equal(matrix.modules[0][i], true);
    assert.equal(matrix.modules[6][i], true);
    assert.equal(matrix.modules[i][0], true);
    assert.equal(matrix.modules[i][6], true);
  }
  assert.equal(matrix.modules[4 * matrix.version + 9][8], true);

  const svg = buildQrSvgPath(matrix, 2);
  assert.equal(svg.viewBoxSize, 45);
  assert.ok(svg.path.startsWith("M"));
});

test("resolveIpfsUrl and buildRetirementCertificate handle IPFS and JSON certificate output", () => {
  assert.equal(
    resolveIpfsUrl("ipfs://QmCarbon12345"),
    "https://gateway.pinata.cloud/ipfs/QmCarbon12345",
  );
  assert.equal(resolveIpfsUrl("javascript:alert(1)"), null);
  assert.equal(getCarbonStandardLabel(0), "Verra VCS");

  const cert = buildRetirementCertificate({
    tokenId: 101n,
    amount: 25n,
    beneficiaryName: "Đại học Điện Lực",
    beneficiaryWallet: USER_ADDR,
    operatorWallet: USER_ADDR,
    reason: "Bù đắp phát thải ESG 2026",
    rawReasonOnChain: "[Đại học Điện Lực] Bù đắp phát thải ESG 2026",
    chainId: 80002,
    contractAddress: CREDIT_ADDR,
    txHash: SAMPLE_TX,
    blockNumber: 53085600n,
    blockTimestampSec: 1796340000n,
    standardType: 0,
    vintageYear: 2026,
  });

  assert.equal(cert.certificateCode, "CC-ESG-101-007C649D");
  assert.equal(cert.standard, "Verra VCS");
  assert.equal(cert.amountTco2e, "25");
  assert.equal(cert.explorerUrl, `https://amoy.polygonscan.com/tx/${SAMPLE_TX}`);
});
