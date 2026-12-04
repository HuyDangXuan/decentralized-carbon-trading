const { ethers } = require("hardhat");

/**
 * SCRIPT CẤP QUYỀN, TÁCH QUYỀN (SEPARATION OF DUTIES) & THU HỒI QUYỀN BOT CỦA PHI
 * Dành cho: Nguyễn Hoàng Đức (Smart Contract Architect)
 *
 * Biến môi trường tùy chọn (.env):
 * - AUCTION_CONTRACT_ADDRESS: Địa chỉ CarbonDoubleAuction (mặc định: Amoy v2.0 hoặc truyền bản v2.1 mới)
 * - OPERATOR_WALLET: Địa chỉ ví Bot Operator (mặc định: 0xa4b198e0f6EB111F6B1dcc1c898C024222240EDE)
 * - REVOKE_OPERATOR_WALLET: (Tùy chọn) Địa chỉ ví Operator cũ cần thu hồi quyền khi lộ khóa / xoay khóa
 * - FUND_POL_AMOUNT: Số POL gửi thêm nếu cần (mặc định: "0", đặt ví dụ "0.1" khi cần tài trợ gas)
 *
 * Cách chạy:
 * npx hardhat run scripts/setup_operator_bot.js --network amoy
 */
async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("===============================================================================");
  console.log("🤖 QUẢN LÝ QUYỀN SETTLEMENT OPERATOR (SEPARATION OF DUTIES - POLYGON AMOY)");
  console.log("===============================================================================");
  console.log("Deployer (Admin) Address:", deployer.address);

  const PHI_BOT_WALLET = process.env.OPERATOR_WALLET || "0xa4b198e0f6EB111F6B1dcc1c898C024222240EDE";
  const REVOKE_WALLET = process.env.REVOKE_OPERATOR_WALLET || "";
  const AUCTION_ADDR = process.env.AUCTION_CONTRACT_ADDRESS || "0x6Ee8284848Cf08527175a321fF4B5C5b7e61c46f";
  const FUND_POL_AMOUNT = process.env.FUND_POL_AMOUNT || "0";

  if (PHI_BOT_WALLET.toLowerCase() === deployer.address.toLowerCase()) {
    throw new Error("Vi phạm Separation of Duties: Tuyệt đối không dùng ví Deployer làm ví Bot Operator!");
  }

  console.log("Auction Contract:        ", AUCTION_ADDR);
  console.log("Bot Operator Wallet:     ", PHI_BOT_WALLET);

  const initialPOL = await ethers.provider.getBalance(PHI_BOT_WALLET);
  console.log("Số dư POL hiện tại của Bot:", ethers.formatEther(initialPOL), "POL");

  const carbonAuction = await ethers.getContractAt("CarbonDoubleAuction", AUCTION_ADDR, deployer);
  const SETTLEMENT_ROLE = await carbonAuction.SETTLEMENT_OPERATOR_ROLE();
  const DEFAULT_ADMIN_ROLE = await carbonAuction.DEFAULT_ADMIN_ROLE();

  // Gas settings cho Amoy
  const feeData = await ethers.provider.getFeeData();
  const maxPriority = ethers.parseUnits("35", "gwei");
  const maxFee = (feeData.maxFeePerGas || ethers.parseUnits("50", "gwei")) + maxPriority;
  const gasOverrides = {
    maxPriorityFeePerGas: maxPriority,
    maxFeePerGas: maxFee,
  };

  // 0. Thu hồi quyền ví Operator cũ nếu có REVOKE_OPERATOR_WALLET (xoay khóa / lộ khóa)
  if (REVOKE_WALLET && ethers.isAddress(REVOKE_WALLET)) {
    console.log(`\n0. Thu hồi SETTLEMENT_OPERATOR_ROLE của ví cũ: ${REVOKE_WALLET}...`);
    const hadOldRole = await carbonAuction.hasRole(SETTLEMENT_ROLE, REVOKE_WALLET);
    if (hadOldRole) {
      const txRevoke = await carbonAuction.revokeRole(SETTLEMENT_ROLE, REVOKE_WALLET, gasOverrides);
      console.log("   - TxHash revokeRole:", txRevoke.hash);
      await txRevoke.wait();
      console.log("   ✅ Đã thu hồi quyền ví cũ thành công!");
    } else {
      console.log("   ℹ️ Ví cũ hiện không giữ SETTLEMENT_OPERATOR_ROLE.");
    }
  }

  // 1. Kiểm tra và Cấp riêng SETTLEMENT_OPERATOR_ROLE (KHÔNG cấp DEFAULT_ADMIN_ROLE)
  console.log("\n1. Cấp riêng SETTLEMENT_OPERATOR_ROLE trên CarbonDoubleAuction...");
  console.log("   - SETTLEMENT_OPERATOR_ROLE Hash:", SETTLEMENT_ROLE);

  const hasRoleAlready = await carbonAuction.hasRole(SETTLEMENT_ROLE, PHI_BOT_WALLET);
  let grantTxHash = "N/A (Đã có từ trước)";

  if (!hasRoleAlready) {
    const txGrant = await carbonAuction.grantRole(SETTLEMENT_ROLE, PHI_BOT_WALLET, gasOverrides);
    grantTxHash = txGrant.hash;
    console.log("   - TxHash grantRole:", txGrant.hash);
    console.log("   - Đang chờ xác thực trên Amoy...");
    await txGrant.wait();
    console.log("   ✅ Đã cấp quyền SETTLEMENT_OPERATOR_ROLE thành công!");
  } else {
    console.log("   ℹ️ Ví bot của Phi đã có quyền SETTLEMENT_OPERATOR_ROLE từ trước.");
  }

  // 2. Tài trợ POL cho bot nếu có cấu hình FUND_POL_AMOUNT > 0
  let sendPolTxHash = "N/A (Không gửi thêm)";
  if (Number(FUND_POL_AMOUNT) > 0) {
    console.log(`\n2. Chuyển ${FUND_POL_AMOUNT} POL phí gas cho ví bot...`);
    const txSendPOL = await deployer.sendTransaction({
      to: PHI_BOT_WALLET,
      value: ethers.parseEther(FUND_POL_AMOUNT),
      ...gasOverrides,
    });
    sendPolTxHash = txSendPOL.hash;
    console.log("   - TxHash send POL:", txSendPOL.hash);
    await txSendPOL.wait();
    console.log(`   ✅ Đã chuyển ${FUND_POL_AMOUNT} POL cho ví bot thành công!`);
  }

  // 3. Kiểm tra Separation of Duties cuối cùng
  const finalHasOperator = await carbonAuction.hasRole(SETTLEMENT_ROLE, PHI_BOT_WALLET);
  const finalHasAdmin = await carbonAuction.hasRole(DEFAULT_ADMIN_ROLE, PHI_BOT_WALLET);
  const finalPOL = await ethers.provider.getBalance(PHI_BOT_WALLET);

  if (finalHasAdmin) {
    throw new Error("CẢNH BÁO BẢO MẬT: Ví Bot Operator đang giữ DEFAULT_ADMIN_ROLE!");
  }

  console.log("\n===============================================================================");
  console.log("🎉 XÁC NHẬN PHÂN QUYỀN TÁCH BIỆT CHO BOT CỦA PHI!");
  console.log("===============================================================================");
  console.log(`- Địa chỉ ví bot:                ${PHI_BOT_WALLET}`);
  console.log(`- Quyền SETTLEMENT_OPERATOR_ROLE: ${finalHasOperator ? "✅ HỢP LỆ" : "❌ THẤT BẠI"}`);
  console.log(`- Quyền DEFAULT_ADMIN_ROLE:      ${finalHasAdmin ? "❌ VI PHẠM" : "✅ KHÔNG CÓ (An toàn)"}`);
  console.log(`- TxHash grantRole:              ${grantTxHash}`);
  console.log(`- Số dư POL ví bot:              ${ethers.formatEther(finalPOL)} POL`);
  console.log(`- TxHash chuyển POL:             ${sendPolTxHash}`);
  console.log("===============================================================================");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Lỗi khi setup bot cho Phi:", error);
    process.exit(1);
  });
