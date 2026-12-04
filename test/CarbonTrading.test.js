const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("EPU Decentralized Carbon Trading - Phase 2 Test Suite", function () {
  let admin, verifier, developer, buyer, seller, vault, malicious;
  let mockUSDC, carbonCredit, carbonAuction;

  const BASE_URI = "https://gateway.pinata.cloud/ipfs/";
  const SAMPLE_CID = "QmCarbonVNForest2026NorthWestProtectedArea12345";
  const SAMPLE_HASH = ethers.keccak256(ethers.toUtf8Bytes("sample_metadata_hash"));

  const TOKEN_ID_FOREST = 101;
  const TOTAL_MINT_AMOUNT = 1000n; // 1,000 tCO2e
  const VINTAGE_YEAR = 2026;
  const STANDARD_VERRA = 0;
  const BUFFER_BPS_15 = 1500; // 15%

  // Đơn vị tiền tệ: Micro-USDC (6 decimals)
  // 10 USD = 10,000,000 micro-USDC
  const PRICE_10_USD = 10_000_000n;
  const PRICE_11_USD = 11_000_000n;
  const PRICE_12_USD = 12_000_000n;

  beforeEach(async function () {
    [admin, verifier, developer, buyer, seller, vault, malicious] = await ethers.getSigners();

    // 1. Deploy MockUSDC (6 decimals)
    const MockUSDC = await ethers.getContractFactory("MockUSDC");
    mockUSDC = await MockUSDC.deploy();
    await mockUSDC.waitForDeployment();

    // 2. Deploy CarbonCredit1155
    const CarbonCredit1155 = await ethers.getContractFactory("CarbonCredit1155");
    carbonCredit = await CarbonCredit1155.deploy(BASE_URI, vault.address);
    await carbonCredit.waitForDeployment();

    // Gán quyền VERIFIER_ROLE cho verifier
    const VERIFIER_ROLE = await carbonCredit.VERIFIER_ROLE();
    await carbonCredit.grantRole(VERIFIER_ROLE, verifier.address);

    // 3. Deploy CarbonDoubleAuction
    const CarbonDoubleAuction = await ethers.getContractFactory("CarbonDoubleAuction");
    carbonAuction = await CarbonDoubleAuction.deploy(
      await carbonCredit.getAddress(),
      await mockUSDC.getAddress()
    );
    await carbonAuction.waitForDeployment();

    // Gán quyền AUCTION_CONTRACT_ROLE cho sàn đấu giá trên hợp đồng CarbonCredit
    const AUCTION_ROLE = await carbonCredit.AUCTION_CONTRACT_ROLE();
    await carbonCredit.grantRole(AUCTION_ROLE, await carbonAuction.getAddress());

    // Cấp tiền MockUSDC cho Buyer: 100,000 USDC = 100,000,000,000 micro-USDC
    await mockUSDC.mint(buyer.address, 100_000_000_000n);

    // Buyer approve cho sàn đấu giá rút MockUSDC
    await mockUSDC.connect(buyer).approve(await carbonAuction.getAddress(), ethers.MaxUint256);
  });

  // =========================================================================
  //                     TEST PHÂN HỆ 1: MOCK USDC (6 DECIMALS)
  // =========================================================================
  describe("1. MockUSDC Specification", function () {
    it("phải có đúng 6 decimals (Micro-USDC)", async function () {
      expect(await mockUSDC.decimals()).to.equal(6);
    });

    it("phải cấp số dư chính xác cho tài khoản thử nghiệm", async function () {
      const balance = await mockUSDC.balanceOf(buyer.address);
      expect(balance).to.equal(100_000_000_000n);
    });
  });

  // =========================================================================
  //           TEST PHÂN HỆ 2: CARBONCREDIT1155 (STORAGE, RBAC, BUFFER)
  // =========================================================================
  describe("2. CarbonCredit1155 Specification (V2)", function () {
    it("chỉ có VERIFIER_ROLE mới được phép gọi mintProjectLot", async function () {
      await expect(
        carbonCredit.connect(malicious).mintProjectLot(
          developer.address,
          TOKEN_ID_FOREST,
          TOTAL_MINT_AMOUNT,
          VINTAGE_YEAR,
          STANDARD_VERRA,
          BUFFER_BPS_15,
          SAMPLE_CID,
          SAMPLE_HASH
        )
      ).to.be.revertedWithCustomError(carbonCredit, "AccessControlUnauthorizedAccount");
    });

    it("tự động trích lập đúng 15% vào Buffer Pool Vault và 85% cho Developer", async function () {
      await carbonCredit.connect(verifier).mintProjectLot(
        developer.address,
        TOKEN_ID_FOREST,
        TOTAL_MINT_AMOUNT,
        VINTAGE_YEAR,
        STANDARD_VERRA,
        BUFFER_BPS_15,
        SAMPLE_CID,
        SAMPLE_HASH
      );

      // 15% của 1000 = 150 token chuyển vào Vault
      const vaultBalance = await carbonCredit.balanceOf(vault.address, TOKEN_ID_FOREST);
      expect(vaultBalance).to.equal(150n);

      // 85% còn lại = 850 token cấp cho Developer
      const devBalance = await carbonCredit.balanceOf(developer.address, TOKEN_ID_FOREST);
      expect(devBalance).to.equal(850n);

      // Kiểm tra Packed Struct trong storage
      const lot = await carbonCredit.getLotDetails(TOKEN_ID_FOREST);
      expect(lot.projectDeveloper).to.equal(developer.address);
      expect(lot.totalIssued).to.equal(1000n);
      expect(lot.circulatingSupply).to.equal(850n);
      expect(lot.bufferPoolAmount).to.equal(150n);
      expect(lot.vintageYear).to.equal(2026);
      expect(lot.bufferPoolBps).to.equal(1500);
      expect(lot.isActive).to.equal(true);
    });

    it("trả về đúng đường dẫn IPFS CID qua hàm uri()", async function () {
      await carbonCredit.connect(verifier).mintProjectLot(
        developer.address,
        TOKEN_ID_FOREST,
        TOTAL_MINT_AMOUNT,
        VINTAGE_YEAR,
        STANDARD_VERRA,
        BUFFER_BPS_15,
        SAMPLE_CID,
        SAMPLE_HASH
      );

      const tokenURI = await carbonCredit.uri(TOKEN_ID_FOREST);
      expect(tokenURI).to.equal(BASE_URI + SAMPLE_CID);
    });

    it("cho phép tiêu hủy tín chỉ (Retire/Burn - FR-14) và ghi nhận lý do", async function () {
      // Mint tín chỉ
      await carbonCredit.connect(verifier).mintProjectLot(
        developer.address,
        TOKEN_ID_FOREST,
        TOTAL_MINT_AMOUNT,
        VINTAGE_YEAR,
        STANDARD_VERRA,
        BUFFER_BPS_15,
        SAMPLE_CID,
        SAMPLE_HASH
      );

      // Developer tiêu hủy 100 tín chỉ
      await expect(
        carbonCredit.connect(developer).retireCarbonCredit(
          TOKEN_ID_FOREST,
          100n,
          "Bù đắp phát thải Scope 1 - Quý 4/2026"
        )
      )
        .to.emit(carbonCredit, "CarbonCreditsRetired")
        .withArgs(
          TOKEN_ID_FOREST,
          developer.address,
          developer.address,
          100n,
          "Bù đắp phát thải Scope 1 - Quý 4/2026"
        );

      // Số dư giảm còn 750
      expect(await carbonCredit.balanceOf(developer.address, TOKEN_ID_FOREST)).to.equal(750n);

      const lot = await carbonCredit.getLotDetails(TOKEN_ID_FOREST);
      expect(lot.totalRetired).to.equal(100n);
      expect(lot.circulatingSupply).to.equal(750n);
    });

    it("cho phép giải tỏa Buffer Pool khi có sự cố đảo ngược phát thải (Reversal)", async function () {
      await carbonCredit.connect(verifier).mintProjectLot(
        developer.address,
        TOKEN_ID_FOREST,
        TOTAL_MINT_AMOUNT,
        VINTAGE_YEAR,
        STANDARD_VERRA,
        BUFFER_BPS_15,
        SAMPLE_CID,
        SAMPLE_HASH
      );

      const proofHash = ethers.keccak256(ethers.toUtf8Bytes("forest_fire_report_2026"));
      await expect(
        carbonCredit.connect(verifier).compensateReversal(TOKEN_ID_FOREST, 50n, proofHash)
      )
        .to.emit(carbonCredit, "BufferCompensated")
        .withArgs(TOKEN_ID_FOREST, 50n, proofHash);

      // Vault bị đốt 50 token, còn 100 token
      expect(await carbonCredit.balanceOf(vault.address, TOKEN_ID_FOREST)).to.equal(100n);
    });
  });

  // =========================================================================
  //       TEST PHÂN HỆ 3: CARBONDOUBLEAUCTION (EIP-712 & 7 CHỐT CHẶN)
  // =========================================================================
  describe("3. CarbonDoubleAuction Specification (EIP-712 & 7 Checkpoints)", function () {
    let domain, types;

    beforeEach(async function () {
      // Đúc 1,000 tín chỉ cho Seller
      await carbonCredit.connect(verifier).mintProjectLot(
        seller.address,
        TOKEN_ID_FOREST,
        TOTAL_MINT_AMOUNT,
        VINTAGE_YEAR,
        STANDARD_VERRA,
        BUFFER_BPS_15,
        SAMPLE_CID,
        SAMPLE_HASH
      );

      // Seller ủy quyền ERC-1155 cho Sàn đấu giá
      await carbonCredit.connect(seller).setApprovalForAll(await carbonAuction.getAddress(), true);

      // Thiết lập Domain EIP-712
      const auctionAddress = await carbonAuction.getAddress();
      domain = {
        name: "EPU Carbon Double Auction",
        version: "2.0",
        chainId: 80002,
        verifyingContract: auctionAddress,
      };

      types = {
        Order: [
          { name: "orderId", type: "bytes32" },
          { name: "trader", type: "address" },
          { name: "orderType", type: "uint8" },
          { name: "tokenId", type: "uint256" },
          { name: "amount", type: "uint128" },
          { name: "pricePerUnit", type: "uint128" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      };
    });

    async function createAndSignOrder(signer, orderType, amount, price, deadlineOffset = 3600) {
      const block = await ethers.provider.getBlock("latest");
      const deadline = block.timestamp + deadlineOffset;
      const nonce = await carbonAuction.userNonces(signer.address);

      const orderId = ethers.keccak256(
        ethers.AbiCoder.defaultAbiCoder().encode(
          ["address", "uint8", "uint256", "uint128", "uint256"],
          [signer.address, orderType, TOKEN_ID_FOREST, amount, block.timestamp]
        )
      );

      const order = {
        orderId: orderId,
        trader: signer.address,
        orderType: orderType, // 0: BID, 1: ASK
        tokenId: TOKEN_ID_FOREST,
        amount: amount,
        pricePerUnit: price,
        nonce: nonce,
        deadline: deadline,
      };

      const signature = await signer.signTypedData(domain, types, order);
      return { order, signature };
    }

    it("CHỐT #1: Revert nếu chữ ký EIP-712 không hợp lệ (mạo danh)", async function () {
      const bid = await createAndSignOrder(buyer, 0, 100n, PRICE_12_USD);
      const ask = await createAndSignOrder(seller, 1, 100n, PRICE_10_USD);

      // Đánh tráo chữ ký của bên mua bằng chữ ký của kẻ tấn công (malicious)
      const fakeSig = await malicious.signTypedData(domain, types, bid.order);

      const trade = {
        bidOrder: bid.order,
        askOrder: ask.order,
        bidSignature: fakeSig,
        askSignature: ask.signature,
        matchAmount: 100n,
        clearingPrice: PRICE_11_USD,
      };

      await expect(carbonAuction.settleMatchedTrade(1n, trade)).to.be.revertedWithCustomError(
        carbonAuction,
        "InvalidSignature"
      );
    });

    it("CHỐT #2: Revert nếu lệnh đã quá hạn (Deadline Expired)", async function () {
      // Tạo lệnh có hạn deadline -10 giây
      const bid = await createAndSignOrder(buyer, 0, 100n, PRICE_12_USD, -10);
      const ask = await createAndSignOrder(seller, 1, 100n, PRICE_10_USD, 3600);

      const trade = {
        bidOrder: bid.order,
        askOrder: ask.order,
        bidSignature: bid.signature,
        askSignature: ask.signature,
        matchAmount: 100n,
        clearingPrice: PRICE_11_USD,
      };

      await expect(carbonAuction.settleMatchedTrade(1n, trade)).to.be.revertedWithCustomError(
        carbonAuction,
        "SignatureExpired"
      );
    });

    it("CHỐT #3: Revert nếu cùng địa chỉ ví (Chống Wash Trading / Tự giao dịch)", async function () {
      // Buyer tự mua tự bán
      const bid = await createAndSignOrder(buyer, 0, 100n, PRICE_12_USD);
      const ask = await createAndSignOrder(buyer, 1, 100n, PRICE_10_USD);

      const trade = {
        bidOrder: bid.order,
        askOrder: ask.order,
        bidSignature: bid.signature,
        askSignature: ask.signature,
        matchAmount: 100n,
        clearingPrice: PRICE_11_USD,
      };

      await expect(carbonAuction.settleMatchedTrade(1n, trade)).to.be.revertedWithCustomError(
        carbonAuction,
        "SelfTradingNotAllowed"
      );
    });

    it("CHỐT #4: Revert nếu giá khớp P* nằm ngoài dải [ask, bid]", async function () {
      const bid = await createAndSignOrder(buyer, 0, 100n, PRICE_11_USD);
      const ask = await createAndSignOrder(seller, 1, 100n, PRICE_10_USD);

      // Đặt giá khớp $13 > Bid $11
      const trade = {
        bidOrder: bid.order,
        askOrder: ask.order,
        bidSignature: bid.signature,
        askSignature: ask.signature,
        matchAmount: 100n,
        clearingPrice: 13_000_000n,
      };

      await expect(carbonAuction.settleMatchedTrade(1n, trade)).to.be.revertedWithCustomError(
        carbonAuction,
        "PriceMismatch"
      );
    });

    it("CHỐT #5 & #7: Khớp lệnh thành công Atomic Swap T+0 và chống nộp trùng", async function () {
      const matchQty = 50n; // 50 tCO2e
      const clearingP = PRICE_11_USD; // 11 USDC / tCO2e -> Tổng: 550 USDC = 550,000,000 micro-USDC

      const bid = await createAndSignOrder(buyer, 0, 100n, PRICE_12_USD);
      const ask = await createAndSignOrder(seller, 1, 100n, PRICE_10_USD);

      const trade = {
        bidOrder: bid.order,
        askOrder: ask.order,
        bidSignature: bid.signature,
        askSignature: ask.signature,
        matchAmount: matchQty,
        clearingPrice: clearingP,
      };

      const buyerInitialUSDC = await mockUSDC.balanceOf(buyer.address);
      const sellerInitialUSDC = await mockUSDC.balanceOf(seller.address);
      const sellerInitialCarbon = await carbonCredit.balanceOf(seller.address, TOKEN_ID_FOREST);

      // Thực thi thanh toán Atomic
      const tx = await carbonAuction.settleMatchedTrade(1n, trade);
      const receipt = await tx.wait();

      console.log(`\n  ⚡ Gas tiêu thụ cho 1 cặp lệnh Atomic Swap: ${receipt.gasUsed.toString()} gas`);

      // Kiểm tra chuyển tiền: Buyer mất 550 USDC, Seller nhận 550 USDC
      const totalCost = matchQty * clearingP;
      expect(await mockUSDC.balanceOf(buyer.address)).to.equal(buyerInitialUSDC - totalCost);
      expect(await mockUSDC.balanceOf(seller.address)).to.equal(sellerInitialUSDC + totalCost);

      // Kiểm tra chuyển tín chỉ: Seller mất 50 token, Buyer nhận 50 token
      expect(await carbonCredit.balanceOf(seller.address, TOKEN_ID_FOREST)).to.equal(sellerInitialCarbon - matchQty);
      expect(await carbonCredit.balanceOf(buyer.address, TOKEN_ID_FOREST)).to.equal(matchQty);

      // CHỐT #7: Thử nộp lại đúng giao dịch này trong cùng sessionId -> Phải Revert
      await expect(carbonAuction.settleMatchedTrade(1n, trade)).to.be.revertedWithCustomError(
        carbonAuction,
        "TradeAlreadyExecuted"
      );
    });

    it("CHỐT #6: Revert nếu lệnh đã bị chính chủ hủy qua cancelOrder(order, signature) và chặn ví lạ", async function () {
      const bid = await createAndSignOrder(buyer, 0, 100n, PRICE_12_USD);
      const ask = await createAndSignOrder(seller, 1, 100n, PRICE_10_USD);

      // Ví lạ (kể cả admin/operator hoặc kẻ tấn công) cố hủy lệnh của buyer -> PHẢI Revert
      await expect(
        carbonAuction.connect(malicious).cancelOrder(bid.order, bid.signature)
      ).to.be.revertedWithCustomError(carbonAuction, "UnauthorizedOrderCancel");

      await expect(
        carbonAuction.connect(admin).cancelOrder(bid.order, bid.signature)
      ).to.be.revertedWithCustomError(carbonAuction, "UnauthorizedOrderCancel");

      // Chính Buyer chủ động hủy lệnh kèm chữ ký hợp lệ -> Thành công
      await expect(carbonAuction.connect(buyer).cancelOrder(bid.order, bid.signature))
        .to.emit(carbonAuction, "OrderCancelled")
        .withArgs(buyer.address, bid.order.orderId);

      // Chính chủ gọi cancelOrder nhưng đưa chữ ký sai -> Revert InvalidSignature
      const fakeSig = await malicious.signTypedData(domain, types, bid.order);
      await expect(
        carbonAuction.connect(buyer).cancelOrder(bid.order, fakeSig)
      ).to.be.revertedWithCustomError(carbonAuction, "InvalidSignature");

      const trade = {
        bidOrder: bid.order,
        askOrder: ask.order,
        bidSignature: bid.signature,
        askSignature: ask.signature,
        matchAmount: 100n,
        clearingPrice: PRICE_11_USD,
      };

      await expect(carbonAuction.settleMatchedTrade(1n, trade)).to.be.revertedWithCustomError(
        carbonAuction,
        "OrderAlreadyCancelledOrFilled"
      );
    });

    it("V2.1: Tách quyền Operator (Separation of Duties) & thu hồi quyền khi lộ khóa", async function () {
      const SETTLEMENT_ROLE = await carbonAuction.SETTLEMENT_OPERATOR_ROLE();
      const DEFAULT_ADMIN_ROLE = await carbonAuction.DEFAULT_ADMIN_ROLE();
      const operator = developer; // Dùng ví developer làm ví Bot Operator riêng biệt

      // Cấp riêng SETTLEMENT_OPERATOR_ROLE cho ví bot (KHÔNG cấp DEFAULT_ADMIN_ROLE)
      await carbonAuction.connect(admin).grantRole(SETTLEMENT_ROLE, operator.address);
      expect(await carbonAuction.hasRole(SETTLEMENT_ROLE, operator.address)).to.equal(true);
      expect(await carbonAuction.hasRole(DEFAULT_ADMIN_ROLE, operator.address)).to.equal(false);

      // Bot Operator không có quyền admin (pause sẽ bị revert)
      await expect(
        carbonAuction.connect(operator).pause()
      ).to.be.revertedWithCustomError(carbonAuction, "AccessControlUnauthorizedAccount");

      // Bot Operator gọi settleMatchedTrade thành công
      const bid = await createAndSignOrder(buyer, 0, 20n, PRICE_12_USD);
      const ask = await createAndSignOrder(seller, 1, 20n, PRICE_10_USD);
      await expect(
        carbonAuction.connect(operator).settleMatchedTrade(1n, {
          bidOrder: bid.order,
          askOrder: ask.order,
          bidSignature: bid.signature,
          askSignature: ask.signature,
          matchAmount: 20n,
          clearingPrice: PRICE_11_USD,
        })
      ).to.emit(carbonAuction, "TradeSettled");

      // Admin thu hồi quyền Bot khi xoay khóa (revokeRole) -> Bot bị chặn ngay lập tức
      await carbonAuction.connect(admin).revokeRole(SETTLEMENT_ROLE, operator.address);
      const bid2 = await createAndSignOrder(buyer, 0, 25n, PRICE_12_USD);
      const ask2 = await createAndSignOrder(seller, 1, 25n, PRICE_10_USD);
      await expect(
        carbonAuction.connect(operator).settleMatchedTrade(2n, {
          bidOrder: bid2.order,
          askOrder: ask2.order,
          bidSignature: bid2.signature,
          askSignature: ask2.signature,
          matchAmount: 25n,
          clearingPrice: PRICE_11_USD,
        })
      ).to.be.revertedWithCustomError(carbonAuction, "AccessControlUnauthorizedAccount");
    });

    it("V2.1: Phân biệt sessionId trong tradeHash cho phép lệnh GTC khớp lại cùng lượng/giá ở phiên sau", async function () {
      const bid = await createAndSignOrder(buyer, 0, 100n, PRICE_12_USD);
      const ask = await createAndSignOrder(seller, 1, 100n, PRICE_10_USD);

      const partialTrade = {
        bidOrder: bid.order,
        askOrder: ask.order,
        bidSignature: bid.signature,
        askSignature: ask.signature,
        matchAmount: 40n,
        clearingPrice: PRICE_11_USD,
      };

      // Phiên 1: khớp 40 tCO2e -> Thành công
      await expect(carbonAuction.settleMatchedTrade(1n, partialTrade))
        .to.emit(carbonAuction, "TradeSettled");

      // Nộp lại đúng cặp lệnh, lượng 40 và giá đó ở Phiên 1 -> Revert TradeAlreadyExecuted
      await expect(carbonAuction.settleMatchedTrade(1n, partialTrade))
        .to.be.revertedWithCustomError(carbonAuction, "TradeAlreadyExecuted");

      // Phiên 2: cùng cặp lệnh GTC còn dư 60 tCO2e, khớp tiếp 40 tCO2e ở cùng giá -> Thành công
      await expect(carbonAuction.settleMatchedTrade(2n, partialTrade))
        .to.emit(carbonAuction, "TradeSettled");

      expect(await carbonAuction.getRemainingAmount(bid.order.orderId, 100n)).to.equal(20n);
    });

    it("V2.1: Phát TradeSettlementFailed kèm reason khi 1 trade trong batch lỗi allowance", async function () {
      // Trade 0: hợp lệ (buyer đã approve)
      const bid0 = await createAndSignOrder(buyer, 0, 10n, PRICE_12_USD);
      const ask0 = await createAndSignOrder(seller, 1, 10n, PRICE_10_USD);

      // Trade 1: malicious có USDC nhưng CHƯA approve cho CarbonDoubleAuction
      await mockUSDC.mint(malicious.address, 10_000_000_000n);
      const bid1 = await createAndSignOrder(malicious, 0, 10n, PRICE_12_USD);
      const ask1 = await createAndSignOrder(seller, 1, 20n, PRICE_10_USD);

      // Trade 2: hợp lệ (tạo orderId khác bằng amount khác)
      const bid2 = await createAndSignOrder(buyer, 0, 15n, PRICE_12_USD);
      const ask2 = await createAndSignOrder(seller, 1, 15n, PRICE_10_USD);

      const batchTrades = [
        {
          bidOrder: bid0.order,
          askOrder: ask0.order,
          bidSignature: bid0.signature,
          askSignature: ask0.signature,
          matchAmount: 10n,
          clearingPrice: PRICE_11_USD,
        },
        {
          bidOrder: bid1.order,
          askOrder: ask1.order,
          bidSignature: bid1.signature,
          askSignature: ask1.signature,
          matchAmount: 10n,
          clearingPrice: PRICE_11_USD,
        },
        {
          bidOrder: bid2.order,
          askOrder: ask2.order,
          bidSignature: bid2.signature,
          askSignature: ask2.signature,
          matchAmount: 15n,
          clearingPrice: PRICE_11_USD,
        },
      ];

      const tx = await carbonAuction.batchSettleTrades(10n, batchTrades);
      const receipt = await tx.wait();

      await expect(tx)
        .to.emit(carbonAuction, "BatchSettlementCompleted")
        .withArgs(10n, 3n, 2n);

      // Kiểm tra event TradeSettlementFailed của trade index 1 có reason non-empty
      const failedLogs = receipt.logs
        .map((log) => {
          try {
            return carbonAuction.interface.parseLog(log);
          } catch {
            return null;
          }
        })
        .filter((parsed) => parsed && parsed.name === "TradeSettlementFailed");

      expect(failedLogs.length).to.equal(1);
      expect(failedLogs[0].args.sessionId).to.equal(10n);
      expect(failedLogs[0].args.index).to.equal(1n);
      expect(failedLogs[0].args.bidOrderId).to.equal(bid1.order.orderId);
      expect(failedLogs[0].args.askOrderId).to.equal(ask1.order.orderId);
      expect(failedLogs[0].args.reason).to.not.equal("0x");
    });

    for (const BATCH_SIZE of [5, 10, 20]) {
      it(`Thanh toán hàng loạt Batch ${BATCH_SIZE} cặp lệnh thành công 100% và đo gas thực tế`, async function () {
        const batchTrades = [];

        for (let i = 0; i < BATCH_SIZE; i++) {
          const bid = await createAndSignOrder(buyer, 0, BigInt(10 + i), PRICE_12_USD);
          const ask = await createAndSignOrder(seller, 1, BigInt(10 + i), PRICE_10_USD);
          batchTrades.push({
            bidOrder: bid.order,
            askOrder: ask.order,
            bidSignature: bid.signature,
            askSignature: ask.signature,
            matchAmount: BigInt(10 + i),
            clearingPrice: PRICE_11_USD,
          });
        }

        const tx = await carbonAuction.batchSettleTrades(BigInt(BATCH_SIZE), batchTrades);
        await expect(tx)
          .to.emit(carbonAuction, "BatchSettlementCompleted")
          .withArgs(BigInt(BATCH_SIZE), BigInt(BATCH_SIZE), BigInt(BATCH_SIZE));

        const receipt = await tx.wait();
        const avgGasPerTrade = Number(receipt.gasUsed) / BATCH_SIZE;
        console.log(`\n  🚀 BATCH SETTLEMENT (${BATCH_SIZE} cặp lệnh, 100% thành công):`);
        console.log(`     - Tổng gas tiêu thụ: ${receipt.gasUsed.toString()} gas`);
        console.log(`     - Gas trung bình / 1 cặp lệnh: ${Math.round(avgGasPerTrade)} gas`);

        // Tiết kiệm đáng kể so với gọi đơn lẻ (~231k gas/lệnh)
        expect(avgGasPerTrade).to.be.lessThan(150000);
      });
    }
  });
});

