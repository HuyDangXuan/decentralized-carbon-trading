# 📋 BẢNG GIAO VIỆC CÁ NHÂN (SPRINT 3.1): NGUYỄN HOÀNG ĐỨC
## PHÂN HỆ: SMART CONTRACT V2.1, VÁ LỖI BẢO MẬT & POLYGON AMOY REDEPLOY

* **Người phụ trách:** Nguyễn Hoàng Đức (MSV: `23810310060` – Lớp D18CNPM1)
* **Vai trò:** Smart Contract & On-chain Security Engineer
* **Thời gian thực hiện:** **04/12/2026 – 09/12/2026** *(Ưu tiên hoàn thành Đ3.1–Đ3.3 trước ngày **07/12/2026** để mở khóa cho Phi và Thắng)*
* **Nhánh làm việc:** `feat/duc-contract-v2-1-security` (tạo từ `origin/main` mới nhất)
* **Người giao việc & Nghiệm thu:** Đặng Xuân Huy (Chủ nhiệm đề tài)
* **AI Sub-Agent hỗ trợ:** `smart-contract-auditor`, `benchmark-evaluation-specialist`, `git-commit-agent`

---

## 🎯 MỤC TIÊU TỔNG QUÁT CỦA ĐỨC TRONG SPRINT 3.1

Trong Giai đoạn 2, quá trình kiểm toán nội bộ ([`docs/specs/THREAT_MODELING.md`](../../specs/THREAT_MODELING.md) và [`docs/discussions/PHI_STATUS_2026-11-17.md`](../../discussions/PHI_STATUS_2026-11-17.md)) đã chỉ ra **4 lỗ hổng/khiếm khuyết thực tế** trong `contracts/CarbonDoubleAuction.sol` và kịch bản triển khai. Sprint 3.1 yêu cầu Đức nâng cấp hợp đồng lên **v2.1**, redeploy lên Polygon Amoy, xuất Full ABI chuẩn cho Thắng/Phi và cập nhật số liệu benchmark gas.

---

### DANH SÁCH NHIỆM VỤ CHI TIẾT

#### 🔲 Task Đ3.1: Vá 3 lỗi kỹ thuật & bảo mật trong `CarbonDoubleAuction.sol` (Nâng cấp v2.1)
* **Hạn chót:** **06/12/2026**
* **Trạng thái:** `- [x] Đã hoàn thành (04/12/2026 - Commit a9649da)`
* **Tệp chỉnh sửa:** `contracts/CarbonDoubleAuction.sol`
* **Chi tiết kỹ thuật bắt buộc phải sửa:**
  1. **Fix lỗi `cancelOrder` không kiểm tra người gọi (dòng 377–380 hiện tại):**
     * *Hiện trạng lỗi:* `function cancelOrder(bytes32 orderId) external` cho phép **bất kỳ địa chỉ ví nào** cũng có thể truyền `orderId` của người khác để vô hiệu hóa lệnh đó (tấn công DoS/Griefing).
     * *Yêu cầu sửa:* Thay bằng cơ chế xác thực chính chủ lệnh (không cần tốn thêm storage lúc đặt lệnh):
       ```solidity
       error UnauthorizedOrderCancel(bytes32 orderId, address caller, address owner);

       function cancelOrder(Order calldata order, bytes calldata signature) external {
           if (msg.sender != order.trader) {
               revert UnauthorizedOrderCancel(order.orderId, msg.sender, order.trader);
           }
           _verifyOrderSignature(order, signature);
           cancelledOrders[order.orderId] = true;
           emit OrderCancelled(order.trader, order.orderId);
       }
       ```
       *(Giữ nguyên `incrementNonce()` làm cơ chế Emergency Mass Cancel).*
  2. **Bổ sung `sessionId` vào `batchSettleTrades` & `tradeHash` (dòng 180–202 & 291–296):**
     * *Hiện trạng lỗi:* `tradeHash = keccak256(abi.encodePacked(bid.orderId, ask.orderId, trade.matchAmount, trade.clearingPrice))` thiếu `sessionId`. Nếu cùng một cặp lệnh GTC (khớp nhiều phần qua nhiều phiên) khớp lại cùng khối lượng và cùng giá $P^*$ ở phiên kế tiếp, hợp đồng sẽ báo `TradeAlreadyExecuted` và bỏ qua im lặng.
     * *Yêu cầu sửa:*
       * Cập nhật hàm batch và hàm settle đơn lẻ nhận thêm `uint256 sessionId`:
         - `settleMatchedTrade(uint256 sessionId, MatchedTrade calldata trade)`
         - `batchSettleTrades(uint256 sessionId, MatchedTrade[] calldata trades)`
         - `executeSettlementExternal(uint256 sessionId, MatchedTrade calldata trade)`
       * Dùng `abi.encode` (an toàn hơn `abi.encodePacked`) cho `tradeHash`:
         ```solidity
         bytes32 tradeHash = keccak256(abi.encode(
             sessionId,
             bid.orderId,
             ask.orderId,
             trade.matchAmount,
             trade.clearingPrice
         ));
         ```
       * Cập nhật event `TradeSettled` và `BatchSettlementCompleted` bổ sung trường `uint256 indexed sessionId` (hoặc giữ tương thích rõ ràng trong ABI bàn giao).
  3. **Phát sự kiện chi tiết khi trade trong batch bị lỗi (dòng 193–198):**
     * *Hiện trạng lỗi:* `catch {}` nuốt trọn lỗi, khiến bot `settlement_submitter.py` và Frontend không biết trade nào bị lỗi và lỗi vì lý do gì.
     * *Yêu cầu sửa:* Khai báo event mới và emit trong khối `catch`:
       ```solidity
       event TradeSettlementFailed(
           uint256 indexed sessionId,
           uint256 indexed index,
           bytes32 indexed bidOrderId,
           bytes32 askOrderId,
           bytes reason
       );
       ```
       ```solidity
       try this.executeSettlementExternal(sessionId, trades[i]) {
           successCount++;
       } catch (bytes memory reason) {
           emit TradeSettlementFailed(
               sessionId,
               i,
               trades[i].bidOrder.orderId,
               trades[i].askOrder.orderId,
               reason
           );
       }
       ```
  4. **Kiểm tra cấu trúc EIP-712 (`ORDER_TYPEHASH`):**
     * Giữ nguyên `EIP712("EPU Carbon Double Auction", "2.0")` (hoặc nâng `"2.1"` nếu cần phân biệt domain replay giữa v2.0 và v2.1 trên cùng Amoy — **khuyến nghị dùng `"2.1"` hoặc giữ `"2.0"` vì `verifyingContract` mới đã khác địa chỉ**, chốt rõ trong PR để Phi và Thắng đồng bộ `DOMAIN_VERSION`).
     * Kiểm tra lại yêu cầu `Đ5`: có bổ sung `uint8 timeInForce` vào `Order` struct và `ORDER_TYPEHASH` hay giữ 8 trường hiện tại. Nếu bổ sung `timeInForce`, phải thông báo ngay cho Phi (`api_service.py`, `settlement_submitter.py`) và Thắng (`useEIP712Order.ts`) trước mốc **07/12/2026**.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * `npx hardhat compile` không có bất kỳ lỗi hoặc warning nghiêm trọng nào.
  * Mã nguồn sạch, tuân thủ Checks-Effects-Interactions và Custom Errors.

---

#### 🔲 Task Đ3.2: Bổ sung Hardhat Test Suite cho v2.1 & Tách quyền Operator
* **Hạn chót:** **07/12/2026**
* **Trạng thái:** `- [x] Đã hoàn thành (04/12/2026 - 22/22 tests PASS, Commit 9282bd5)`
* **Tệp chỉnh sửa:** `test/CarbonTrading.test.js`, `scripts/deploy_contracts.js`, `scripts/setup_operator_bot.js`
* **Mô tả công việc:**
  1. **Viết thêm các test case bắt buộc trong `test/CarbonTrading.test.js`:**
     * *Test bảo mật `cancelOrder`:* Ví lạ (kể cả Deployer/Operator) gọi `cancelOrder` cho lệnh của Trader A $\to$ **PHẢI revert** với `UnauthorizedOrderCancel`. Chính Trader A gọi kèm `order` + `signature` hợp lệ $\to$ thành công và lệnh bị chặn ở settlement (`OrderAlreadyCancelledOrFilled`).
     * *Test `sessionId` trong `tradeHash`:* Cùng một `bidOrder` và `askOrder` (còn dư khối lượng), cùng `matchAmount` và `clearingPrice`, nộp lần 1 ở `sessionId = 1` $\to$ thành công; nộp lại lần 2 ở `sessionId = 1` $\to$ revert `TradeAlreadyExecuted`; nộp ở `sessionId = 2` $\to$ **thành công**.
     * *Test `TradeSettlementFailed` trong `batchSettleTrades`:* Tạo batch 3 trades trong đó trade thứ 2 cố tình thiếu allowance USDC $\to$ `batchSettleTrades` không revert, `successCount == 2`, trade 0 & 2 phát `TradeSettled`, trade 1 phát `TradeSettlementFailed` chứa đúng `bidOrderId`, `askOrderId`, `reason` non-empty.
  2. **Kiểm tra & hoàn thiện tách quyền (Separation of Duties):**
     * Trong `scripts/deploy_contracts.js` / `scripts/setup_operator_bot.js`: Kiểm tra rõ ràng ví Bot Operator (`0xa4b198e0f6EB111F6B1dcc1c898C024222240EDE` hoặc địa chỉ truyền qua `.env`) **chỉ được cấp `SETTLEMENT_OPERATOR_ROLE`**, tuyệt đối **không** dùng ví Deployer làm bot và không cấp nhầm `DEFAULT_ADMIN_ROLE`.
     * Có script hoặc hướng dẫn `revokeRole(SETTLEMENT_OPERATOR_ROLE, oldOperator)` để phòng sự cố lộ khóa như Phi yêu cầu trong `PHI_STATUS_2026-11-17.md`.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * `npx hardhat test` đạt **100% PASS** (tổng $\ge 20$ test cases gồm 17 test cũ đã cập nhật chữ ký hàm + tối thiểu 3–4 test mới cho v2.1).
  * Chạy thử gas trên Hardhat local đảm bảo Batch 5/10/20 vẫn đạt chuẩn NFR-02 ($< 85,000$ gas/cặp lệnh trên EVM local).

---

#### 🔲 Task Đ3.3: Redeploy `CarbonDoubleAuction` v2.1 lên Polygon Amoy, Verify & Xuất Full ABI
* **Hạn chót:** **07/12/2026** *(Cột mốc chặn đường cho Phi & Thắng)*
* **Trạng thái:** `- [x] Đã hoàn thành (04/12/2026 - Redeploy v2.1 0x45A7...5e56, Verified PolygonScan, Export Full ABI, Commit df7e936)`
* **Tệp tạo/cập nhật:** `scripts/deploy_auction_v2_1.js` (tạo mới), `contracts/abis/CarbonDoubleAuction.json`, `contracts/abis/CarbonCredit1155.json`, `contracts/abis/MockUSDC.json`, `contracts/abis/EvccFaucet.json`, `contracts/abis/index.ts`, `docs/integration/DEPLOYED_ADDRESSES.md`
* **Mô tả công việc:**
  1. Giữ nguyên 3 hợp đồng đã ổn định trên Polygon Amoy (`MockUSDC`: `0xe35681b0882d533458d22B344268642136ebD813`, `CarbonCredit1155`: `0x851978601b47a61B8aF3bcC1707B689Fbc977697`, `EvccFaucet`: `0xcD5D000E52Ab50EbDC57Ea3356fC0A172d55F7ED`) để không mất trạng thái Lô #101 và lịch sử Faucet, **chỉ deploy mới hợp đồng `CarbonDoubleAuction` v2.1** trỏ vào `CarbonCredit1155` và `MockUSDC` hiện tại.
  2. Thực hiện phân quyền on-chain sau deploy:
     * Cấp `AUCTION_CONTRACT_ROLE` trên `CarbonCredit1155` cho địa chỉ `CarbonDoubleAuction` v2.1 mới (nếu cần) và thu hồi quyền của bản v2.0 cũ (hoặc ghi chú rõ trạng thái bản cũ).
     * Cấp `SETTLEMENT_OPERATOR_ROLE` trên `CarbonDoubleAuction` v2.1 cho ví Operator của Phi (`0xa4b198e0f6EB111F6B1dcc1c898C024222240EDE`).
  3. Verify mã nguồn `CarbonDoubleAuction` v2.1 trên PolygonScan Amoy (`npx hardhat verify --network amoy ...`).
  4. **Xuất Full ABI từ Hardhat Artifacts:**
     * Copy toàn bộ mảng `abi` từ `artifacts/contracts/CarbonDoubleAuction.sol/CarbonDoubleAuction.json`, `CarbonCredit1155.sol`, `MockUSDC.sol`, `EvccFaucet.sol` vào `contracts/abis/*.json`.
     * Thông báo ngay trên Git/nhóm để Thắng đồng bộ `frontend/src/contracts/` (đặc biệt là `mintProjectLot` và `retireCarbonCredit` đang bị thiếu ở Frontend).

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Contract `CarbonDoubleAuction` v2.1 hiển thị *Verified* trên `amoy.polygonscan.com`.
  * Tài liệu `docs/integration/DEPLOYED_ADDRESSES.md` ghi rõ địa chỉ v2.1 mới, đánh dấu bản v2.0 cũ là *Deprecated*, kèm link PolygonScan và TxHash cấp role.

---

#### 🔲 Task Đ3.4: Benchmark Gas v2.1 Thực tế trên Amoy & Cập nhật Spec
* **Hạn chót:** **09/12/2026**
* **Trạng thái:** `- [x] Đã hoàn thành (04/12/2026 - Benchmark 7 kịch bản v2.1 trên Amoy & đối soát Spec)`
* **Tệp chỉnh sửa:** `scripts/benchmark_amoy_gas.js`, `docs/BENCHMARK_RESULTS_AMOY.json`, `docs/specs/SMART_CONTRACT_SPEC.md`
* **Mô tả công việc:**
  1. Cập nhật `scripts/benchmark_amoy_gas.js` gọi đúng chữ ký hàm mới (`batchSettleTrades(sessionId, trades)`).
  2. Chạy đo lại gas trên Amoy cho các kịch bản Settle đơn lẻ, Batch 5, Batch 10, Batch 20 và thêm **1 kịch bản Batch có 1 trade lỗi** (để đo chi phí phát sinh của event `TradeSettlementFailed`).
  3. Đối chiếu con số **275,741 gas** mà Phi ghi nhận khi bot chạy 1 trade ngày 17/11 với con số benchmark **286,145 gas** (`settleMatchedTrade`) của Đ.4, giải thích rõ trong Mục 5 của `docs/specs/SMART_CONTRACT_SPEC.md` (do khác `matchAmount` / warm-cold storage slot / `batchSettleTrades` vs `settleMatchedTrade`).
  4. Cập nhật lại toàn bộ bảng số liệu và TxHash v2.1 vào `docs/BENCHMARK_RESULTS_AMOY.json` và `docs/specs/SMART_CONTRACT_SPEC.md`.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Có file JSON benchmark v2.1 kèm đủ TxHash thực tế trên Amoy.
  * Hoàn tất giải đáp toàn bộ các điểm còn mở của Phi với Đức trong `PHI_STATUS_2026-11-17.md` (mục *Cần Huy / Đức xác nhận*).

---

### NHẬT KÝ & GHI CHÚ CÁ NHÂN CỦA ĐỨC (SPRINT 3.1)

```markdown
- Ngày 04/12/2026:
  - Tiến độ: Hoàn thành 100% cả 4 task Đ3.1 – Đ3.4 của Sprint 3.1 (22/22 Hardhat tests PASS).
  - Địa chỉ CarbonDoubleAuction v2.1 trên Amoy: 0x45A7A90b137db756B5d9a3F9425754CcF15f5e56 (Verified trên PolygonScan)
  - TxHash verify & cấp role:
    - Deploy v2.1: 0xee0700e3025179a2afa07e236724853cce7cd3abbf690d1e41f14be33fc7443d
    - Grant AUCTION_CONTRACT_ROLE (v2.1): 0x95412463d5412cbd16ef5143e15279086bc5971a0f386846bdfa803f42b3d4d4
    - Revoke AUCTION_CONTRACT_ROLE (v2.0 cũ): 0x9d931e1f88626d9c12a1bc52e8b6364d2d87608447a2916283827214578286f2
    - Grant SETTLEMENT_OPERATOR_ROLE (Bot Phi): 0x65b570922d938556d152c37be39d3f1f13280e56780c7a91bfc30dbec5dae55c
  - Vấn đề phát sinh (nếu có): PolygonScan V1 API deprecated -> Đã chuyển hardhat.config.js sang chuẩn Etherscan V2 API và verify thành công.
```
