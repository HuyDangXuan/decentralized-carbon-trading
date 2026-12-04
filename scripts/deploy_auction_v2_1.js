const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

/**
 * SCRIPT REDEPLOY CARBONDOUBLEAUCTION V2.1 LÊN POLYGON AMOY TESTNET
 * Task Đ3.3:
 * - Giữ nguyên MockUSDC, CarbonCredit1155 (Lô #101), và EvccFaucet hiện tại
 * - Chỉ deploy mới CarbonDoubleAuction v2.1
 * - Cấp AUCTION_CONTRACT_ROLE cho v2.1 & thu hồi từ v2.0 cũ
 * - Cấp SETTLEMENT_OPERATOR_ROLE cho ví Bot của Phi (tách quyền Separation of Duties)
 * - Xuất Full ABI cho cả 4 contract ra contracts/abis/
 *
 * Cách chạy:
 * npx hardhat run scripts/deploy_auction_v2_1.js --network amoy
 */
async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("===============================================================================");
  console.log("🚀 REDEPLOY CARBONDOUBLEAUCTION V2.1 TRÊN POLYGON AMOY TESTNET");
  console.log("===============================================================================");
  console.log("Deployer (Admin) Address:", deployer.address);
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("POL Balance:             ", ethers.formatEther(balance), "POL");

  // Các địa chỉ giữ nguyên trên Amoy
  const MOCK_USDC_ADDR = "0xe35681b0882d533458d22B344268642136ebD813";
  const CARBON_CREDIT_ADDR = "0x851978601b47a61B8aF3bcC1707B689Fbc977697";
  const OLD_AUCTION_ADDR = "0x6Ee8284848Cf08527175a321fF4B5C5b7e61c46f";
  const PHI_BOT_WALLET = process.env.OPERATOR_WALLET || "0xa4b198e0f6EB111F6B1dcc1c898C024222240EDE";

  if (PHI_BOT_WALLET.toLowerCase() === deployer.address.toLowerCase()) {
    throw new Error("Vi phạm Separation of Duties: OPERATOR_WALLET không được trùng Deployer!");
  }

  // Gas overrides EIP-1559 cho Polygon Amoy
  const feeData = await ethers.provider.getFeeData();
  const maxPriority = ethers.parseUnits("35", "gwei");
  const maxFee = (feeData.maxFeePerGas || ethers.parseUnits("50", "gwei")) + maxPriority;
  const gasOverrides = {
    maxPriorityFeePerGas: maxPriority,
    maxFeePerGas: maxFee,
  };

  // 1. Deploy CarbonDoubleAuction v2.1
  console.log("\n1. Đang triển khai CarbonDoubleAuction v2.1...");
  const CarbonDoubleAuction = await ethers.getContractFactory("CarbonDoubleAuction");
  const auctionV21 = await CarbonDoubleAuction.deploy(CARBON_CREDIT_ADDR, MOCK_USDC_ADDR, gasOverrides);
  const deployTx = auctionV21.deploymentTransaction();
  console.log("   - Deploy TxHash:", deployTx.hash);
  await auctionV21.waitForDeployment();
  const newAuctionAddr = await auctionV21.getAddress();
  console.log("   ✅ CarbonDoubleAuction v2.1 deployed at:", newAuctionAddr);

  // 2. Phân quyền trên CarbonCredit1155
  console.log("\n2. Cập nhật AUCTION_CONTRACT_ROLE trên CarbonCredit1155...");
  const carbonCredit = await ethers.getContractAt("CarbonCredit1155", CARBON_CREDIT_ADDR, deployer);
  const AUCTION_ROLE = await carbonCredit.AUCTION_CONTRACT_ROLE();

  const txGrantAuction = await carbonCredit.grantRole(AUCTION_ROLE, newAuctionAddr, gasOverrides);
  await txGrantAuction.wait();
  console.log("   ✅ Đã cấp AUCTION_CONTRACT_ROLE cho v2.1. TxHash:", txGrantAuction.hash);

  let revokeOldTxHash = "N/A";
  const oldHasRole = await carbonCredit.hasRole(AUCTION_ROLE, OLD_AUCTION_ADDR);
  if (oldHasRole) {
    const txRevokeOld = await carbonCredit.revokeRole(AUCTION_ROLE, OLD_AUCTION_ADDR, gasOverrides);
    await txRevokeOld.wait();
    revokeOldTxHash = txRevokeOld.hash;
    console.log("   ✅ Đã thu hồi AUCTION_CONTRACT_ROLE của v2.0 cũ. TxHash:", revokeOldTxHash);
  } else {
    console.log("   ℹ️ Bản v2.0 cũ không còn AUCTION_CONTRACT_ROLE.");
  }

  // 3. Cấp SETTLEMENT_OPERATOR_ROLE cho ví Bot của Phi
  console.log("\n3. Cấp SETTLEMENT_OPERATOR_ROLE cho ví Bot của Phi...");
  const SETTLEMENT_ROLE = await auctionV21.SETTLEMENT_OPERATOR_ROLE();
  const DEFAULT_ADMIN_ROLE = await auctionV21.DEFAULT_ADMIN_ROLE();
  const txGrantBot = await auctionV21.grantRole(SETTLEMENT_ROLE, PHI_BOT_WALLET, gasOverrides);
  await txGrantBot.wait();

  const botIsOperator = await auctionV21.hasRole(SETTLEMENT_ROLE, PHI_BOT_WALLET);
  const botIsAdmin = await auctionV21.hasRole(DEFAULT_ADMIN_ROLE, PHI_BOT_WALLET);
  console.log(`   ✅ Đã cấp SETTLEMENT_OPERATOR_ROLE cho ${PHI_BOT_WALLET}`);
  console.log(`      - TxHash: ${txGrantBot.hash}`);
  console.log(`      - Separation of Duties: hasOperator=${botIsOperator}, hasAdmin=${botIsAdmin}`);

  // 4. Xuất Full ABI từ Hardhat artifacts ra contracts/abis/
  console.log("\n4. Xuất Full ABI từ artifacts ra contracts/abis/...");
  const abiDir = path.join(__dirname, "../contracts/abis");
  if (!fs.existsSync(abiDir)) fs.mkdirSync(abiDir, { recursive: true });

  const contractsToExport = [
    { name: "CarbonCredit1155", artifact: "contracts/CarbonCredit1155.sol/CarbonCredit1155.json" },
    { name: "CarbonDoubleAuction", artifact: "contracts/CarbonDoubleAuction.sol/CarbonDoubleAuction.json" },
    { name: "MockUSDC", artifact: "contracts/MockUSDC.sol/MockUSDC.json" },
    { name: "EvccFaucet", artifact: "contracts/EvccFaucet.sol/EvccFaucet.json" },
  ];

  let indexTsContent = "// Auto-generated Full ABIs from Hardhat Artifacts (v2.1)\n";
  for (const item of contractsToExport) {
    const artifactPath = path.join(__dirname, "../artifacts", item.artifact);
    const artifactJson = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
    const outPath = path.join(abiDir, `${item.name}.json`);
    fs.writeFileSync(outPath, JSON.stringify(artifactJson.abi, null, 2) + "\n");
    indexTsContent += `export const ${item.name}ABI = ${JSON.stringify(artifactJson.abi, null, 2)} as const;\n\n`;
    console.log(`   ✅ Exported ${item.name}.json (${artifactJson.abi.length} entries)`);
  }
  fs.writeFileSync(path.join(abiDir, "index.ts"), indexTsContent);
  console.log("   ✅ Exported contracts/abis/index.ts");

  console.log("\n===============================================================================");
  console.log("🎉 HOÀN TẤT REDEPLOY CARBONDOUBLEAUCTION V2.1!");
  console.log("===============================================================================");
  console.log("New CarbonDoubleAuction v2.1:", newAuctionAddr);
  console.log("Deploy TxHash:               ", deployTx.hash);
  console.log("Grant AUCTION_ROLE TxHash:   ", txGrantAuction.hash);
  console.log("Revoke v2.0 ROLE TxHash:     ", revokeOldTxHash);
  console.log("Grant Bot OPERATOR TxHash:   ", txGrantBot.hash);
  console.log("Verify command:");
  console.log(`npx hardhat verify --network amoy ${newAuctionAddr} ${CARBON_CREDIT_ADDR} ${MOCK_USDC_ADDR}`);
  console.log("===============================================================================");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Lỗi redeploy v2.1:", error);
    process.exit(1);
  });
