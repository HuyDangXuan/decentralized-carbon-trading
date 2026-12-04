import test from "node:test";
import assert from "node:assert/strict";
import {
  CARBON_DOUBLE_AUCTION_ABI,
  CONTRACT_ADDRESSES,
  MOCK_USDC_ABI,
} from "../src/contracts";
import { computeRequiredUsdcMicro, parseCreditAmount, usdToMicroUsdc } from "../src/lib/orders";

test("CarbonDoubleAuctionABI includes v2.1 security & event signatures", () => {
  const names = new Set(
    CARBON_DOUBLE_AUCTION_ABI
      .filter((item): item is { name: string } & typeof item => "name" in item)
      .map((item) => item.name),
  );
  for (const required of [
    "ORDER_TYPEHASH",
    "userNonces",
    "cancelOrder",
    "incrementNonce",
    "settleMatchedTrade",
    "batchSettleTrades",
    "TradeSettled",
    "TradeSettlementFailed",
  ]) {
    assert.ok(names.has(required), `Missing ABI entry: ${required}`);
  }

  const cancelFn = CARBON_DOUBLE_AUCTION_ABI.find(
    (item) => item.type === "function" && item.name === "cancelOrder",
  );
  assert.ok(cancelFn && cancelFn.type === "function");
  assert.deepEqual(
    cancelFn.inputs.map((inp) => inp.type),
    ["tuple", "bytes"],
  );
});

test("MockUSDCABI and Polygon Amoy v2.1 contract addresses are synchronized", () => {
  const usdcNames = new Set(
    MOCK_USDC_ABI
      .filter((item): item is { name: string } & typeof item => "name" in item)
      .map((item) => item.name),
  );
  for (const required of ["allowance", "approve", "balanceOf", "decimals", "mint"]) {
    assert.ok(usdcNames.has(required), `Missing MockUSDC ABI entry: ${required}`);
  }

  assert.equal(
    CONTRACT_ADDRESSES.polygonAmoy.carbonDoubleAuction.toLowerCase(),
    "0x45a7a90b137db756b5d9a3f9425754ccf15f5e56",
  );
  assert.equal(
    CONTRACT_ADDRESSES.polygonAmoy.carbonCredit1155.toLowerCase(),
    "0x851978601b47a61b8af3bcc1707b689fbc977697",
  );
  assert.equal(
    CONTRACT_ADDRESSES.polygonAmoy.mockUsdc.toLowerCase(),
    "0xe35681b0882d533458d22b344268642136ebd813",
  );
});

test("computeRequiredUsdcMicro multiplies integer amount and micro-USDC price safely", () => {
  const required = computeRequiredUsdcMicro(parseCreditAmount("25"), usdToMicroUsdc("14.5"));
  assert.equal(required, 362_500_000n);
  assert.throws(() => computeRequiredUsdcMicro(0n, 100n));
  assert.throws(() => computeRequiredUsdcMicro(1n, 0n));
});
