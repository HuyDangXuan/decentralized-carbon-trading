# 🚀 KẾ HOẠCH TRIỂN KHAI GIAI ĐOẠN 3: HOÀN THIỆN HỆ THỐNG, BẢO MẬT V2.1, 4 CỔNG DAPP & NGHIÊN CỨU THỰC NGHIỆM
## LỘ TRÌNH TỔNG THỂ (12/2026 – 04/2027) & KẾ HOẠCH CHI TIẾT SPRINT 3.1 (04/12/2026 – 18/12/2026)

> **Đề tài NCKH Sinh viên:** Hệ thống giao dịch tín chỉ carbon minh bạch và hiệu quả trên nền tảng Blockchain  
> **Đơn vị:** Khoa Công nghệ Thông tin – Trường Đại học Điện Lực (EPU)  
> **Giảng viên hướng dẫn:** TS. Nguyễn Thị Hồng Khánh  
> **Chủ nhiệm đề tài (Lead Architect):** Đặng Xuân Huy (MSV: `23810310007`)  
> **Thành viên nghiên cứu:**  
> - Nguyễn Hoàng Đức (MSV: `23810310060`) – *Smart Contract & On-chain Security Engineer*  
> - Nguyễn Bảo Phi (MSV: `23810310017`) – *Matching Engine, Persistence & Game Theory Engineer*  
> - Ngô Văn Thắng (MSV: `23810310401`) – *Fullstack Web3 DApp & IPFS Integration Engineer*  
> **Ngày ban hành:** 03/12/2026 | **Nhánh chuẩn (SSOT):** `main`

---

## I. ĐÁNH GIÁ HIỆN TRẠNG TỪ GIAI ĐOẠN 2 (BASELINE 03/12/2026)

Tính đến commit [`e2fd384`](../../README.md) trên `origin/main`, cả 4 nhánh phát triển đã được hợp nhất sạch với **149/149 bài kiểm thử tự động PASS** (17 Hardhat, 102 Matching Engine, 10 Metadata Schema, 20 Frontend). Tuy nhiên, qua rà soát kỹ thuật thực tế trên mã nguồn, hệ thống đang có **4 nhóm khoảng trống bắt buộc phải giải quyết ở Giai đoạn 3** trước khi nghiệm thu cấp Trường và công bố bài báo khoa học:

| Nhóm vấn đề | Hiện trạng thực tế trên `main` (03/12/2026) | Mục tiêu Giai đoạn 3 |
| :--- | :--- | :--- |
| **1. Bảo mật & Logic Smart Contract** | • `CarbonDoubleAuction.cancelOrder(orderId)` chưa kiểm tra người gọi (`msg.sender`), ai cũng có thể hủy lệnh người khác.<br/>• `tradeHash` chưa chứa `sessionId`, gây chặn nhầm nếu 2 phiên khác nhau khớp cùng cặp lệnh, cùng giá và lượng.<br/>• `batchSettleTrades` nuốt lỗi trong khối `catch {}` mà không phát event chi tiết.<br/>• Script deploy cấp cả `DEFAULT_ADMIN_ROLE` và `SETTLEMENT_OPERATOR_ROLE` cho cùng 1 ví. | Nâng cấp lên **`CarbonDoubleAuction` v2.1** vá triệt để 4 lỗi trên, tách quyền Operator, cập nhật full ABI và redeploy lên Polygon Amoy. |
| **2. Độ bền vững & Tự động hóa Backend MAS** | • `api_service.py` lưu sổ lệnh/phiên **in-memory** (khởi động lại sẽ mất phiên và đưa `session_id` về 1).<br/>• Chưa có vòng lặp tự động đóng/khớp phiên theo chu kỳ 5 phút/15 phút.<br/>• `oracle_agent.py`, `mrv_agent.py`, `retirement_agent.py` còn chạy độc lập dạng CLI giả lập, chưa gắn vào API.<br/>• Bot `settlement_submitter.py` trên Amoy mới test 1 phiên 1 trade, chưa test batch nhiều trade & `--recover-tx`. | Bổ sung **SQLite Persistence (NFR-09)**, **Scheduler tự động**, tích hợp **Oracle Price Collar (FR-05)**, chạy live batch nhiều trade + error recovery trên Amoy và chốt **Stress Test NFR-01/03** + số liệu **Thí nghiệm C ($m=32, 64$)**. |
| **3. Hoàn thiện 4 Cổng DApp Web3** | • Frontend mới có màn hình **Trading Floor + Faucet**; 3 cổng còn lại (**Project Developer**, **Verifier/VVB**, **ESG Retirement**) mới có mockup Figma, chưa có trang giao diện thật.<br/>• `CarbonCredit1155ABI.ts` còn giữ hàm mẫu cũ `mintCarbonCredit` thay vì `mintProjectLot` của contract v2.<br/>• Trading Floor chưa có nút Approve USDC/EVCC trực tiếp và chưa có Soft/Hard Cancel. | Xây dựng hoàn chỉnh **4 Cổng Portal** theo SRS §3.1 & Wireframe Figma, đồng bộ full ABI v2/v2.1, kết nối **Pinata IPFS** thật, xuất **Chứng nhận ESG có QR**. |
| **4. Hồ sơ Học thuật, CI/CD & Nghiệm thu** | • Mới có đề cương slide GĐ2 (`.md`), chưa có tệp `.pptx` và biên bản nghiệm thu demo.<br/>• Chưa có GitHub Actions CI tự động chạy test khi mở PR.<br/>• Chưa khởi tạo bản thảo bài báo khoa học (IMRaD) từ dữ liệu thực nghiệm. | Hoàn thiện `.pptx`, thiết lập **CI Pipeline**, nâng cấp `test_e2e_integration.py` (6 bước có Retire), và hoàn thành **Bản thảo Bài báo Khoa học**. |

---

## II. LỘ TRÌNH TỔNG THỂ GIAI ĐOẠN 3 (12/2026 – 04/2027)

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                      LỘ TRÌNH GIAI ĐOẠN 3 (5 THÁNG - 4 CỘT MỐC)                       │
└────────────────────────────────────────────────────────────────────────────────────────┘

  [SPRINT 3.1: 04/12 – 18/12/2026] ──► Vá lỗi Contract v2.1, SQLite Persistence & Oracle,
  (KỸ THUẬT CỐT LÕI & 4 PORTALS)       Hoàn thiện 4 Cổng DApp (Dev, VVB, Trade, ESG Retire)
                                       & CI/CD + E2E 6 bước trên Polygon Amoy.

  [SPRINT 3.2: 21/12 – 15/01/2027] ──► Stress Test 1,000+ orders/s (NFR-01/03), Chốt toàn
  (TẢI CAO & THỰC NGHIỆM KHOA HỌC)     bộ CSV Thí nghiệm C (m=2..64, k=0.5 & 1.0, multi-unit),
                                       Thử nghiệm dữ liệu thực tế dự án năng lượng/rừng VN.

  [SPRINT 3.3: 18/01 – 28/02/2027] ──► Viết Bản thảo Bài báo Khoa học (IMRaD + BibTeX),
  (CÔNG BỐ KHOA HỌC & BẢO MẬT NC)      Nghiên cứu mở rộng bảo mật nâng cao (Commit-Reveal sổ
                                       lệnh / đánh giá khả thi ZK sealed-bid cho bản thảo).

  [SPRINT 3.4: 01/03 – 15/04/2027] ──► Đóng gói Hệ thống, Báo cáo Tổng kết Đề tài NCKH
  (NGHIỆM THU CẤP TRƯỜNG)              Sinh viên, Demo Live trước Hội đồng Trường ĐH Điện Lực.
```

---

## III. KIẾN TRÚC LIÊN THÔNG SPRINT 3.1 (04/12/2026 – 18/12/2026)

### 1. Sơ đồ Phụ thuộc & Điểm khóa Giao diện (Interface Lock)

Để 4 thành viên làm việc song song không chờ đợi nhau, các giao diện liên phân hệ được **khóa chuẩn** theo thứ tự sau:

```
  [ĐỨC: Contract v2.1] ──(Mốc 07/12)──► Khóa ABI v2.1 + Địa chỉ Amoy mới + CancelRequest/SessionId
           │                                       │
           ├──────────────────────┐                │
           ▼                      ▼                ▼
  [PHI: Engine + Persistence]   [THẮNG: DApp 4 Portals + Full ABI]
   • SQLite DB + Auto Scheduler   • Sync CarbonCredit1155ABI (mintProjectLot, retireCarbonCredit)
   • Oracle Price Collar API      • Portal 1 (Developer + IPFS) & Portal 2 (Verifier VVB)
   • Submitter v2.1 (sessionId)   • Portal 4 (ESG Retirement + QR Certificate)
   • Stress Test & Exp C CSV      • Portal 3 Upgrade (Approve UX, Soft/Hard Cancel, Oracle alert)
           │                                       │
           └───────────────────┬───────────────────┘
                               ▼
                      [HUY: Lead Architect]
                       • CI/CD GitHub Actions (06/12)
                       • E2E 6 bước toàn trình (15/12)
                       • Demo Nghiệm thu Sprint 3.1 (18/12)
                       • Khởi tạo Bản thảo Bài báo & Slide GĐ2 (.pptx)
```

### 2. Chốt Đặc tả Kỹ thuật cho Nâng cấp v2.1 (Thay đổi bắt buộc so với v2.0)

Mọi thành viên **bắt buộc** bám sát 5 thay đổi kỹ thuật dưới đây để đảm bảo 3 tầng khớp nhau 100%:

1. **Sửa lỗi `cancelOrder` trong `CarbonDoubleAuction.sol` (Đức):**
   * *Vấn đề cũ:* `cancelOrder(bytes32 orderId)` cho phép bất kỳ ví nào đánh dấu hủy `orderId` bất kỳ.
   * *Chuẩn v2.1:* Bắt buộc xác thực chủ sở hữu lệnh theo 1 trong 2 cơ chế (khuyến nghị **cơ chế truyền `Order calldata order` hoặc `cancelOrderWithAuth`**):
     ```solidity
     function cancelOrder(Order calldata order, bytes calldata signature) external {
         if (msg.sender != order.trader) revert UnauthorizedCaller(msg.sender, order.trader);
         _verifyOrderSignature(order, signature);
         cancelledOrders[order.orderId] = true;
         emit OrderCancelled(order.trader, order.orderId);
     }
     ```
     *(Ưu điểm: Hợp đồng không cần lưu thêm storage khi đặt lệnh mà vẫn đảm bảo 100% chỉ chủ nhân thực sự của chữ ký mới hủy được `orderId` của chính mình).*
2. **Bổ sung `sessionId` vào `MatchedTrade` & `tradeHash` (Đức + Phi):**
   * *Vấn đề cũ:* `tradeHash = keccak256(abi.encodePacked(bid.orderId, ask.orderId, trade.matchAmount, trade.clearingPrice))` thiếu `sessionId`.
   * *Chuẩn v2.1:* Thêm `uint256 sessionId` vào struct `MatchedTrade` (hoặc hàm `batchSettleTrades(uint256 sessionId, MatchedTrade[] calldata trades)`) và tính:
     ```solidity
     bytes32 tradeHash = keccak256(abi.encode(
         sessionId,
         bid.orderId,
         ask.orderId,
         trade.matchAmount,
         trade.clearingPrice
     ));
     ```
     *Lưu ý:* Dùng `abi.encode` thay vì `abi.encodePacked` để tránh hash collision với kiểu động/cố định; Phi đồng bộ công thức `compute_trade_hash()` trong `settlement_submitter.py` và `api_service.py` dùng đúng `eth_abi.encode(["uint256","bytes32","bytes32","uint128","uint128"], ...)`.
3. **Phát sự kiện lỗi trong `batchSettleTrades` (Đức + Phi):**
   * *Chuẩn v2.1:* Trong khối `catch (bytes memory reason)` của `batchSettleTrades`, emit:
     ```solidity
     event TradeSettlementFailed(
         uint256 indexed sessionId,
         uint256 indexed index,
         bytes32 indexed bidOrderId,
         bytes32 askOrderId,
         bytes reason
     );
     ```
     Bot `settlement_submitter.py` đọc cả `TradeSettled` lẫn `TradeSettlementFailed` để cập nhật trạng thái lệnh về Engine (`SETTLED` hoặc `FAILED`) thay vì bỏ sót.
4. **Chuẩn hóa `CancelRequest` EIP-712 cho Soft Cancel (Phi + Thắng):**
   * Domain giữ nguyên `EIP712("EPU Carbon Double Auction", "2.0")` (hoặc `"2.1"` đồng bộ cả contract, API và frontend).
   * Struct `CancelRequest(bytes32 orderId, uint256 cancelNonce, uint256 deadline)` do chính `trader` ký trên MetaMask khi bấm "Hủy lệnh" tại Trading Floor và gửi lên `DELETE /api/v1/orders/{orderId}`.
5. **Đồng bộ ABI `CarbonCredit1155` trên Frontend (Đức + Thắng):**
   * Loại bỏ hoàn toàn hàm giả `mintCarbonCredit` trong `frontend/src/contracts/CarbonCredit1155ABI.ts`.
   * Xuất artifact ABI chuẩn từ `artifacts/contracts/*.sol/*.json` vào `contracts/abis/` và `frontend/src/contracts/` gồm đầy đủ: `mintProjectLot`, `retireCarbonCredit(uint256,uint128,string)`, `compensateReversal`, `getLotDetails`, `getBufferPoolBalance`, `getTokenCID`, `getMetadataIntegrityHash`, `hasRole`, `VERIFIER_ROLE`.

---

## IV. BẢNG PHÂN CÔNG CHI TIẾT SPRINT 3.1 (04/12/2026 – 18/12/2026)

| Thành viên | Mã Task | Hạng mục công việc trọng tâm | Hạn chót | Tệp giao việc chi tiết |
| :--- | :---: | :--- | :---: | :--- |
| **Nguyễn Hoàng Đức** | **Đ3.1 – Đ3.4** | Nâng cấp `CarbonDoubleAuction` v2.1 (fix `cancelOrder`, `sessionId` trong `tradeHash`, event `TradeSettlementFailed`), test Hardhat toàn diện, tách ví Operator, redeploy Amoy & benchmark lại gas, xuất full ABI. | **09/12/2026** | [`TASK_DUC_SMART_CONTRACT.md`](../tasks/2026-12-03/TASK_DUC_SMART_CONTRACT.md) |
| **Nguyễn Bảo Phi** | **P3.1 – P3.4** | SQLite Persistence (NFR-09), Auto Session Scheduler 5p/15p, tích hợp `CarbonOracleAgent` (FR-05), nâng cấp `settlement_submitter.py` cho v2.1 & test batch/recovery thật trên Amoy, chạy Stress Test + chốt CSV Thí nghiệm C. | **14/12/2026** | [`TASK_PHI_AUCTION_ENGINE.md`](../tasks/2026-12-03/TASK_PHI_AUCTION_ENGINE.md) |
| **Ngô Văn Thắng** | **T3.1 – T3.5** | Đồng bộ ABI v2.1 & Approve UX, xây dựng **ESG Retirement Portal** (+ QR Certificate), **Project Developer Portal** (+ Pinata IPFS), **Verifier/VVB Portal** (`mintProjectLot`), nâng cấp **Trading Floor** (Soft/Hard Cancel, Oracle warning, persistent order history) & test Frontend. | **15/12/2026** | [`TASK_THANG_FRONTEND_WEB3.md`](../tasks/2026-12-03/TASK_THANG_FRONTEND_WEB3.md) |
| **Đặng Xuân Huy** | **H3.1 – H3.5** | Đóng gói Slide GĐ2 `.pptx` + Log tiến độ, thiết lập GitHub Actions CI, nâng cấp `test_e2e_integration.py` (6 bước có Retire & v2.1), tích hợp lớp dùng chung cho `mrv`/`oracle`/`retirement` agents, điều phối Demo 18/12 & khởi tạo **Bản thảo Bài báo Khoa học**. | **18/12/2026** | [`TASK_HUY_LEAD_COORDINATION.md`](../tasks/2026-12-03/TASK_HUY_LEAD_COORDINATION.md) |

---

## V. LỊCH TRÌNH MỐC THỜI GIAN THEO NGÀY (SPRINT 3.1 MILESTONES)

```
┌──────────────┬────────────────────────────────────────────────────────────────────────┐
│ Mốc ngày     │ Cột mốc hoàn thành bắt buộc                                            │
├──────────────┼────────────────────────────────────────────────────────────────────────┤
│ 06/12/2026   │ Huy thiết lập xong GitHub Actions CI & Slide GĐ2 .pptx.                │
│              │ Đức hoàn tất code CarbonDoubleAuction v2.1 & Hardhat test local pass.  │
├──────────────┼────────────────────────────────────────────────────────────────────────┤
│ 07/12/2026   │ [CHỐT GIAO DIỆN]: Đức merge PR Contract v2.1 vào main, bàn giao ABI     │
│              │ mới và địa chỉ Amoy v2.1 cho Phi và Thắng.                             │
├──────────────┼────────────────────────────────────────────────────────────────────────┤
│ 10/12/2026   │ Phi hoàn thành SQLite persistence, Scheduler tự động & Oracle check;   │
│              │ Thắng hoàn thành đồng bộ ABI, Approve UX & trang ESG Retirement Portal.│
├──────────────┼────────────────────────────────────────────────────────────────────────┤
│ 13/12/2026   │ Phi chạy thành công batch >=3 trades + trade lỗi + recover trên Amoy;  │
│              │ Thắng hoàn thành Developer Portal (IPFS) & Verifier VVB Portal.        │
├──────────────┼────────────────────────────────────────────────────────────────────────┤
│ 15/12/2026   │ Phi nộp báo cáo Stress Test & bộ CSV chốt Thí nghiệm C;                │
│              │ Thắng hoàn thành nâng cấp Trading Floor & toàn bộ Frontend test pass;  │
│              │ Huy nâng cấp xong script test_e2e_integration.py 6 bước cho v2.1.      │
├──────────────┼────────────────────────────────────────────────────────────────────────┤
│ 18/12/2026   │ NGHIỆM THU SPRINT 3.1: Demo Live 4 Cổng khép kín trên Polygon Amoy     │
│              │ (Nộp MRV -> VVB Mint -> Trade -> Batch Settle -> ESG Retire Certificate)│
│              │ và chốt Đề cương Bản thảo Bài báo Khoa học.                            │
└──────────────┴────────────────────────────────────────────────────────────────────────┘
```

---

## VI. QUY TRÌNH LÀM VIỆC & TIÊU CHÍ NGHIỆM THU CHUNG

1. **Quy trình Git bắt buộc:**
   * Kéo code mới nhất từ `main` trước khi bắt đầu ngày làm việc (`git fetch origin && git merge origin/main`).
   * Mỗi thành viên tạo nhánh đúng quy ước theo Sprint 3.1:
     * Đức: `feat/duc-contract-v2-1-security`
     * Phi: `feat/phi-persistence-oracle-stress`
     * Thắng: `feat/thang-four-portals-ipfs`
     * Huy: `feat/huy-ci-e2e-paper-draft`
   * Tuyệt đối không push trực tiếp file `.env`, private key hoặc artifact rác lên Git.
2. **Tiêu chuẩn kiểm thử trước khi mở Pull Request:**
   * `npx hardhat test` — Pass 100%
   * `python -m unittest discover system_agents/matching_engine/ -p "test_*.py"` — Pass 100%
   * `python -m unittest tests/test_metadata.py` — Pass 100%
   * `npm --prefix frontend run typecheck && npm --prefix frontend run lint && npm --prefix frontend test && npm --prefix frontend run build` — Pass 100%
3. **Cập nhật tiến độ hàng ngày:**
   * Khi hoàn thành từng mục nhỏ, thành viên tự tích `[x]` vào tệp task cá nhân tại `docs/tasks/2026-12-03/` và ghi chú kết quả (TxHash, số lượng test, lỗi đã xử lý) ở cuối tệp.

---
*Tài liệu này là kế hoạch điều hành chính thức cho Giai đoạn 3 của Đề tài NCKH Sinh viên EPU 2026–2027.*
