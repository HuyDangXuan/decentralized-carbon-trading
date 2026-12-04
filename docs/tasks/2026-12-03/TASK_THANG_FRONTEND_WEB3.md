# 📋 BẢNG GIAO VIỆC CÁ NHÂN (SPRINT 3.1): NGÔ VĂN THẮNG
## PHÂN HỆ: HOÀN THIỆN 4 CỔNG DAPP WEB3, ĐỒNG BỘ ABI V2.1 & TÍCH HỢP PINATA IPFS

* **Người phụ trách:** Ngô Văn Thắng (MSV: `23810310401` – Lớp D18CNPM1)
* **Vai trò:** Fullstack Web3 DApp & UI/UX Integration Engineer
* **Thời gian thực hiện:** **04/12/2026 – 15/12/2026**
* **Nhánh làm việc:** `feat/thang-four-portals-ipfs` (tạo từ `origin/main` mới nhất)
* **Người giao việc & Nghiệm thu:** Đặng Xuân Huy (Chủ nhiệm đề tài)
* **AI Sub-Agent hỗ trợ:** `fullstack-web3-engineer`, `git-commit-agent`

---

## 🎯 MỤC TIÊU TỔNG QUÁT CỦA THẮNG TRONG SPRINT 3.1

Hiện tại trên `frontend/`, người dùng mới thao tác được trên **Trading Floor + Faucet**, trong khi 3 phân hệ còn lại trong tài liệu SRS §3.1 và bộ Mockup Figma (`01-project-developer`, `02-verifier-vvb`, `04-esg-retirement`) **chưa có giao diện web thật**, và tệp `CarbonCredit1155ABI.ts` vẫn còn giữ hàm cũ `mintCarbonCredit` không khớp với `mintProjectLot` của contract v2. Sprint 3.1 yêu cầu Thắng hoàn thiện **trọn vẹn 4 cổng DApp chạy thật trên Polygon Amoy**.

---

### DANH SÁCH NHIỆM VỤ CHI TIẾT

#### ✅ Task T3.1: Đồng bộ Full ABI v2/v2.1 & Làm UX Approve USDC/EVCC Trực tiếp
* **Hạn chót:** **10/12/2026** *(Chờ Đ3.3 của Đức ngày 07/12 cho địa chỉ `CarbonDoubleAuction` v2.1; phần `CarbonCredit1155ABI.ts` có thể làm ngay từ ngày 04/12)*
* **Trạng thái:** `- [x] Hoàn thành (Đã nghiệm thu 04/12/2026)`
* **Tệp chỉnh sửa:**
  * `frontend/src/contracts/CarbonCredit1155ABI.ts`
  * `frontend/src/contracts/CarbonDoubleAuctionABI.ts`
  * `frontend/src/contracts/MockUSDCABI.ts` *(hoặc trong `contracts/index.ts`)*
  * `frontend/src/hooks/useCarbonCredit.ts`
  * `frontend/src/hooks/useEIP712Order.ts`
  * `frontend/.env.example` & `frontend/src/web3/config.ts`
* **Chi tiết công việc:**
  1. **Sửa `CarbonCredit1155ABI.ts` khớp 100% với `contracts/CarbonCredit1155.sol`:**
     * Xóa bỏ hàm cũ `mintCarbonCredit`.
     * Bổ sung đầy đủ các hàm & event thực tế:
       - `mintProjectLot(address to, uint256 tokenId, uint128 totalAmount, uint32 vintageYear, uint8 standardType, uint16 bufferBps, string ipfsCID, bytes32 metadataHash)`
       - `retireCarbonCredit(uint256 tokenId, uint128 amount, string reason)` *(chú ý kiểu `uint128 amount`)*
       - `compensateReversal(uint256 tokenId, uint128 amount, bytes32 reversalProofHash)`
       - `getLotDetails(uint256 tokenId)`, `getBufferPoolBalance(uint256 tokenId)`, `getTokenCID(uint256 tokenId)`, `getMetadataIntegrityHash(uint256 tokenId)`
       - `hasRole(bytes32 role, address account)`, `VERIFIER_ROLE()`, `PROJECT_OWNER_ROLE()`
       - Events: `CarbonLotMinted`, `CarbonCreditsRetired`, `BufferCompensated`.
  2. **Đồng bộ `CarbonDoubleAuctionABI.ts` & địa chỉ v2.1:**
     * Cập nhật ABI từ artifact v2.1 của Đức (gồm `cancelOrder(Order, bytes)`, `incrementNonce()`, `userNonces()`, `ORDER_TYPEHASH()`, `TradeSettled`, `TradeSettlementFailed`).
     * Cập nhật địa chỉ `CarbonDoubleAuction` v2.1 mới vào `config.ts` và `.env.example`.
  3. **Bổ sung UI/Hook kiểm tra & cấp quyền Approve trước khi đặt lệnh:**
     * Khi đặt lệnh **BID (Mua):** kiểm tra `MockUSDC.allowance(user, auctionAddress)`. Nếu chưa đủ `amount * pricePerUnit`, hiển thị nút **"Approve MockUSDC"** một chạm ngay trong form Trading Floor.
     * Khi đặt lệnh **ASK (Bán):** kiểm tra `CarbonCredit1155.isApprovedForAll(user, auctionAddress)`. Nếu `false`, hiển thị nút **"Approve EVCC cho Sàn"** trước khi ký EIP-712.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Người dùng mới vào Trading Floor không cần dùng CLI vẫn tự Faucet + Approve + Đặt lệnh được hoàn toàn trên web.
* **Kết quả nghiệm thu kỹ thuật (04/12/2026):**
  * **Đồng bộ ABI & Địa chỉ v2.1:** Đồng bộ `CarbonCredit1155ABI.ts`, `CarbonDoubleAuctionABI.ts` (v2.1 `0x45A7A90b137db756B5d9a3F9425754CcF15f5e56`), `MockUSDCABI.ts`, `.env.example`, `.env.local`, `web3/config.ts`. Đọc on-chain `ORDER_TYPEHASH = 0x4ece...33f9` & `userNonces(Thắng) = 0`.
  * **Approve MockUSDC (BID) thật trên Polygon Amoy (Block `#54577411`):** [`0x4da487ee96647354b43166fd5764d0d4341f212b34cefe3c6259c3493e3318a0`](https://amoy.polygonscan.com/tx/0x4da487ee96647354b43166fd5764d0d4341f212b34cefe3c6259c3493e3318a0) (`allowance: 0 -> 14,500,000` = `14.5 USDC`).
  * **Approve EVCC cho Sàn v2.1 (ASK) thật trên Polygon Amoy (Block `#54577524`):** [`0x4cc3e5012a83afb6ca387c057a96a635a9f0885ba0f9cb0da085014a349009c2`](https://amoy.polygonscan.com/tx/0x4cc3e5012a83afb6ca387c057a96a635a9f0885ba0f9cb0da085014a349009c2) (`isApprovedForAll = true`).
  * **Kiểm định Frontend:** `typecheck` 0 lỗi, `lint` 0 lỗi, `33/33` unit tests PASS (gồm 3 tests mới trong `tests/contracts.test.ts`), `next build` thành công.

---

#### ✅ Task T3.2: Xây dựng Portal 4 — ESG Retirement Portal & Chứng nhận Bù đắp Có QR
* **Hạn chót:** **11/12/2026**
* **Trạng thái:** `- [x] Hoàn thành (Đã nghiệm thu 04/12/2026)`
* **Tệp tạo mới / chỉnh sửa:**
  * `frontend/src/components/RetirementPortal.tsx` *(Tạo mới)*
  * `frontend/src/app/retire/page.tsx` hoặc hệ thống điều hướng Tab/Route 4 Portals trong `frontend/src/app/`
* **Chi tiết công việc (bám sát Wireframe [`04-esg-retirement.png`](../../wireframes/04-esg-retirement.png) & SRS FR-14):**
  1. Hiển thị danh mục lô tín chỉ đang sở hữu của ví (`balanceOf`), thông số lô từ `getLotDetails(tokenId)` (tổng phát hành, lưu hành, Buffer Pool, tổng đã retire `totalRetired`, chuẩn Verra/GS/VCM, năm Vintage) và link/preview metadata IPFS.
  2. Biểu mẫu tiêu hủy tín chỉ vĩnh viễn:
     * Chọn `tokenId`, nhập `amount` (kiểm tra $\le$ số dư khả dụng), nhập **Đơn vị thụ hưởng (Beneficiary)** và **Lý do bù đắp (Reason)** — gộp chuỗi chuẩn hóa (vd: `"[EVN] Bù đắp phát thải Net Zero 2026"`).
     * Bấm **"Xác nhận Tiêu hủy Vĩnh viễn"** $\to$ gọi `retireCarbonCredit(tokenId, amount, reason)` qua MetaMask.
  3. Chờ transaction xác nhận, đọc sự kiện `CarbonCreditsRetired` từ receipt.
  4. **Xuất Giấy Chứng nhận Bù đắp Carbon (ESG Certificate Card):**
     * Hiển thị: Mã chứng nhận, Tên doanh nghiệp thụ hưởng, Địa chỉ ví, Token ID, Số lượng $\text{tCO}_2\text{e}$, Thời gian block, TxHash.
     * Nhúng **Mã QR (QR Code)** trỏ thẳng tới `https://amoy.polygonscan.com/tx/<TxHash>` (dùng SVG QR nhẹ hoặc thư viện `qrcode.react` / pure JS SVG generator) + nút **In / Lưu PDF (`window.print()`)** và **Tải chứng nhận JSON**.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Thực hiện thành công tối thiểu 1 giao dịch `retireCarbonCredit` thật trên Polygon Amoy từ giao diện web, số dư EVCC giảm đúng, `totalRetired` tăng đúng, hiển thị chứng nhận kèm QR trỏ đúng TxHash PolygonScan.
* **Kết quả nghiệm thu kỹ thuật (04/12/2026):**
  * **TxHash thật trên Polygon Amoy (Block `#54570012`):** [`0x5540f435779f5055a4ac750d8d5b18b36feac09f8cb1c129531f95b65ea24560`](https://amoy.polygonscan.com/tx/0x5540f435779f5055a4ac750d8d5b18b36feac09f8cb1c129531f95b65ea24560)
  * **Ví thực hiện:** `0xF6dD392EE535fdeDC37C0f3517b3795806f0B5d5` (Token `#101`, số lượng `1 tCO₂e`, lý do `"[Đại học Điện Lực (EPU)] Bù đắp phát thải vận hành ESG năm 2026"`).
  * **Đối soát on-chain:** Số dư ví giảm `1300 -> 1299` EVCC, `circulatingSupply` giảm `8500 -> 8499`, `totalRetired` tăng `0 -> 1`.
  * **Kiểm định Frontend:** `typecheck` 0 lỗi, `lint` 0 lỗi, `26/26` unit tests PASS (gồm 6 tests mới trong `tests/retirement.test.ts`), `next build` thành công.

---

#### ✅ Task T3.3: Xây dựng Portal 1 (Project Developer + IPFS) & Portal 2 (Verifier / VVB)
* **Hạn chót:** **13/12/2026**
* **Trạng thái:** `- [x] Hoàn thành (Đã nghiệm thu 04/12/2026)`
* **Tệp tạo mới / chỉnh sửa:**
  * `frontend/src/components/DeveloperPortal.tsx` *(Tạo mới)*
  * `frontend/src/components/VerifierPortal.tsx` *(Tạo mới)*
  * `frontend/src/lib/ipfs.ts` *(Tạo mới — kết nối Pinata JWT / Next.js API route `/api/ipfs/pin` + SHA-256)*
  * `frontend/src/app/api/ipfs/pin/route.ts` *(Tạo mới — giữ `PINATA_JWT` an toàn phía server Next.js, không lộ ra browser)*
* **Chi tiết công việc (bám sát Wireframes `01-project-developer.png`, `02-verifier-vvb.png`, SRS FR-02, FR-03 & [`docs/METADATA_SCHEMA.json`](../../METADATA_SCHEMA.json)):**
  1. **Portal 1 — Project Developer Portal:**
     * Form nhập thông tin dự án đúng theo [`docs/METADATA_SCHEMA.json`](../../METADATA_SCHEMA.json): `project_id`, `name`, `standard` (`Verra VCS`, `Gold Standard`, `CDM`, `Vietnam VCM`), `project_type` (`FORESTRY_AFOLU`, `RENEWABLE_ENERGY`, ...), `vintage_year`, `total_issued_tCO2e`, `buffer_pool_bps` (`1000–2000`, mặc định `1500` = 15%), địa chỉ ví nhận, tài liệu/ghi chú MRV.
     * Validate đúng schema trước khi gửi.
     * Tính **SHA-256 (`bytes32 metadataHash`)** ở phía client/server bằng `crypto.subtle.digest('SHA-256', ...)`.
     * Gọi `POST /api/ipfs/pin` để ghim JSON metadata lên Pinata IPFS và nhận `ipfsCID` (nếu môi trường dev chưa cấu hình `PINATA_JWT`, có fallback tạo mock CID định dạng `Qm...` có cảnh báo rõ là chế độ mô phỏng local).
     * Lưu hồ sơ chờ thẩm định (gửi lên Backend API hoặc lưu trạng thái hồ sơ PDD) để VVB Portal lấy ra thẩm định.
  2. **Portal 2 — Verifier / VVB Portal:**
     * Tự động kiểm tra `hasRole(VERIFIER_ROLE, connectedAddress)` trên `CarbonCredit1155`. Nếu ví hiện tại không có `VERIFIER_ROLE`, hiển thị thông báo rõ quyền hạn (read-only mode) và hướng dẫn chuyển sang ví Verifier.
     * Hiển thị danh sách hồ sơ PDD/MRV đang chờ duyệt: xem nội dung Metadata JSON từ IPFS Gateway, bấm nút **"Kiểm tra tính toàn vẹn SHA-256"** (tải JSON từ IPFS/hồ sơ và băm lại đối chiếu với `metadataHash`).
     * Bấm **"Phê duyệt & Đúc Lô Tín chỉ"** $\to$ gọi `mintProjectLot(to, tokenId, totalAmount, vintageYear, standardType, bufferBps, ipfsCID, metadataHash)` trên Polygon Amoy.
     * Hiển thị phân bổ trực quan ngay sau khi đúc: **85% về ví Chủ dự án** và **15% khóa vào Buffer Pool Vault**.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Tạo được metadata chuẩn `METADATA_SCHEMA.json`, tính đúng `bytes32 metadataHash` tương thích Solidity, và ví có `VERIFIER_ROLE` gọi `mintProjectLot` thành công (trên Hardhat hoặc Amoy).
* **Kết quả nghiệm thu kỹ thuật (04/12/2026):**
  * **TxHash thật trên Polygon Amoy (Block `#54570930`):** [`0x484c6050aa4e466a7fc454e3dbaa3609c888d15066c189646e907afa9fe4ec70`](https://amoy.polygonscan.com/tx/0x484c6050aa4e466a7fc454e3dbaa3609c888d15066c189646e907afa9fe4ec70)
  * **Đúc mới Lô Token `#102` (`1000 tCO₂e`, Vintage `2026`, Buffer `1500 bps`):**
    * **85% về ví Chủ dự án (`0xF6dD392EE535fdeDC37C0f3517b3795806f0B5d5`):** `850 EVCC` (`balanceOf = 850`).
    * **15% khóa vào Buffer Pool Vault (`0x6Ea660D087C90c8ff915E2646a5A282a53Cd8694`):** `150 EVCC` (`balanceOf = 150`).
    * **IPFS CID on-chain:** `QmNKkHsHnsnPScvX4UvMRxDtLJvJCibZEqEBc9j9ejeFJU` · **SHA-256 `bytes32`:** `0x4f7f1d35c427b1e9dd4b81bec9374f2639bff69a688827ccaff8775480b19779`.
  * **Kiểm định Frontend:** `typecheck` 0 lỗi, `lint` 0 lỗi, `30/30` unit tests PASS (gồm 4 tests mới trong `tests/ipfs.test.ts`), `next build` thành công (đủ 4 route `/developer`, `/verifier`, `/`, `/retire` và `/api/ipfs/pin`).

---

#### ✅ Task T3.4: Nâng cấp Portal 3 — Trading Floor (Cancel, Oracle Alert & Persistent Order History)
* **Hạn chót:** **15/12/2026**
* **Trạng thái:** `- [x] Hoàn thành Frontend & Unit Tests 04/12/2026 (khớp schema P3.1/P3.2 của Phi — chờ Huy merge PR P3.2/P3.3 & bật backend để test E2E live)`
* **Tệp chỉnh sửa:** `frontend/next.config.js`, `frontend/src/lib/orders.ts`, `frontend/src/lib/signedOrderCache.ts`, `frontend/src/components/TradingFloor.tsx`, `frontend/src/services/matchingApi.ts`, `frontend/src/hooks/useEIP712Order.ts`
* **Chi tiết công việc:**
  1. **Hiển thị Dải giá An toàn Oracle (FR-05):**
     * Gọi `GET /api/v1/oracle/corridor/{tokenId}` từ API của Phi, hiển thị banner giá tham chiếu và biên độ `[Sàn, Trần]` ngay trên form đặt lệnh.
     * Khi người dùng nhập giá ngoài dải hoặc nhận mã lỗi `422 PRICE_OUT_OF_BOUNDS`, hiển thị thông báo tiếng Việt chi tiết.
  2. **Hủy lệnh Soft Cancel & Hard Cancel (FR-10):**
     * Trong bảng **Lệnh của tôi**: với các lệnh đang `ACTIVE` / `PARTIALLY_FILLED` / `ROLLED_OVER`, thêm:
       - Nút **"Hủy mềm (Off-chain)"**: ký EIP-712 `CancelRequest(orderId, cancelNonce, deadline)` trên MetaMask $\to$ gọi `DELETE /api/v1/orders/{orderId}`.
       - Nút **"Hủy cứng (On-chain)"**: gọi `cancelOrder(order, signature)` v2.1 trên `CarbonDoubleAuction` (hoặc `incrementNonce()` cho Emergency Mass Cancel).
  3. **Lịch sử lệnh bền vững & Trạng thái Settlement:**
     * Fetch danh sách lệnh cá nhân từ `GET /api/v1/orders?trader=${address}&tokenId=${tokenId}` khi mở trang/đổi ví (không chỉ dựa vào state RAM của React).
     * Hiển thị rõ `filledAmount`, `settledAmount`, `rolloverCount / 3`, và link PolygonScan khi match đã `SETTLED` (hoặc thông báo lý do nếu `FAILED`).
  4. **Thanh điều hướng 4 Cổng thống nhất (App Navigation):**
     * Thiết kế Header/Sidebar gọn gàng chuyển đổi mượt giữa 4 cổng: **1. Chủ dự án (MRV)** · **2. Kiểm toán (VVB)** · **3. Sàn giao dịch ($k$-DA)** · **4. Tiêu hủy (ESG)**.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Reload trang F5 vẫn thấy lịch sử lệnh từ Backend; đặt lệnh ngoài biên độ bị cảnh báo đúng; hủy mềm & hủy cứng hoạt động không lỗi.

---

#### ✅ Task T3.5: Kiểm thử Tự động & Chất lượng Build Frontend
* **Hạn chót:** **15/12/2026**
* **Trạng thái:** `- [x] Hoàn thành (04/12/2026 — 37/37 unit tests PASS, typecheck/lint/build 0 lỗi)`
* **Tệp tạo/chỉnh sửa:** `frontend/tests/*.test.ts`
* **Chi tiết công việc:**
  1. Bổ sung unit tests cho:
     * Encode/validate input `mintProjectLot` & `retireCarbonCredit` (kiểu `uint128`, `bufferBps` trong `[1000, 2000]`).
     * Tính toán SHA-256 metadata hash chuẩn `bytes32` và kiểm tra khớp với `METADATA_SCHEMA.json`.
     * Ký và format payload `CancelRequest` gửi `DELETE /api/v1/orders/{orderId}`.
     * Xử lý response `422 PRICE_OUT_OF_BOUNDS` và parse danh sách lệnh từ `GET /api/v1/orders`.
  2. Đảm bảo toàn bộ 4 lệnh kiểm tra sạch 100%:
     * `npm --prefix frontend run typecheck` (0 lỗi)
     * `npm --prefix frontend run lint` (0 lỗi)
     * `npm --prefix frontend test` (100% pass)
     * `npm --prefix frontend run build` (build production thành công)

---

### NHẬT KÝ & GHI CHÚ CÁ NHÂN CỦA THẮNG (SPRINT 3.1)

- **Ngày 04/12/2026 (T3.2):**
  - Tiến độ: Hoàn thành **Portal 4 — ESG Retirement Portal** (`RetirementPortal.tsx`, `/retire`, `retirement.ts`, `qrCode.ts`), đồng bộ `CarbonCredit1155ABI.ts` khớp `CarbonCredit1155.sol` (`retireCarbonCredit(uint256, uint128, string)`, `getLotDetails`, `CarbonCreditsRetired`).
  - TxHash Retire trên Amoy: [`0x5540f435779f5055a4ac750d8d5b18b36feac09f8cb1c129531f95b65ea24560`](https://amoy.polygonscan.com/tx/0x5540f435779f5055a4ac750d8d5b18b36feac09f8cb1c129531f95b65ea24560) (Block `#54570012`, burn `1` EVCC `#101`, số dư ví `1300 -> 1299`, `totalRetired: 0 -> 1`).
  - Kết quả typecheck / lint / test / build: `typecheck` (0 lỗi) · `lint` (0 lỗi) · `test` (26/26 PASS) · `build` (6/6 pages PASS).
  - Vấn đề phát sinh (nếu có): Bổ sung fallback mạng đọc mặc định Polygon Amoy (`readChainId`) để trang `/retire` hiển thị `getLotDetails` và IPFS CID ngay cả trước khi kết nối ví MetaMask.
- **Ngày 04/12/2026 (T3.3):**
  - Tiến độ: Hoàn thành **Portal 1 (Developer + Pinata IPFS)** và **Portal 2 (Verifier/VVB + `mintProjectLot`)** (`DeveloperPortal.tsx`, `VerifierPortal.tsx`, `lib/ipfs.ts`, `lib/pddStore.ts`, `/api/ipfs/pin/route.ts`, thanh điều hướng 4 cổng `AppHeader.tsx`).
  - TxHash Mint trên Amoy: [`0x484c6050aa4e466a7fc454e3dbaa3609c888d15066c189646e907afa9fe4ec70`](https://amoy.polygonscan.com/tx/0x484c6050aa4e466a7fc454e3dbaa3609c888d15066c189646e907afa9fe4ec70) (Block `#54570930`, đúc Lô `#102` tổng `1000 tCO₂e`: `850 EVCC` về ví Chủ dự án `0xF6dD...B5d5` và `150 EVCC` vào Buffer Pool Vault `0x6Ea6...8694`).
  - Kết quả typecheck / lint / test / build: `typecheck` (0 lỗi) · `lint` (0 lỗi) · `test` (30/30 PASS) · `build` (thành công 4 Portals + `/api/ipfs/pin`).
  - Vấn đề phát sinh (nếu có): Không có; dùng Mock CID `Qm...` local vì `.env.local` chưa cấu hình `PINATA_JWT`.
- **Ngày 04/12/2026 (T3.1):**
  - Tiến độ: Đồng bộ Full ABI v2.1 (`CarbonDoubleAuctionABI.ts`, `MockUSDCABI.ts`, địa chỉ sàn `0x45A7A90b137db756B5d9a3F9425754CcF15f5e56`) và hoàn thiện UX Approve một chạm (`useAuctionApprovals.ts`, `TradingFloor.tsx`).
  - TxHash Approve trên Amoy: MockUSDC [`0x4da487ee96647354b43166fd5764d0d4341f212b34cefe3c6259c3493e3318a0`](https://amoy.polygonscan.com/tx/0x4da487ee96647354b43166fd5764d0d4341f212b34cefe3c6259c3493e3318a0) (`14.5 USDC`) · EVCC `setApprovalForAll` [`0x4cc3e5012a83afb6ca387c057a96a635a9f0885ba0f9cb0da085014a349009c2`](https://amoy.polygonscan.com/tx/0x4cc3e5012a83afb6ca387c057a96a635a9f0885ba0f9cb0da085014a349009c2) (`isApprovedForAll = true`).
  - Kết quả typecheck / lint / test / build: `typecheck` (0 lỗi) · `lint` (0 lỗi) · `test` (33/33 PASS) · `build` (9/9 routes PASS).
  - Vấn đề phát sinh (nếu có): Không có; cần nhắc Huy cập nhật `NEXT_PUBLIC_CARBON_AUCTION_ADDRESS=0x45A7A90b137db756B5d9a3F9425754CcF15f5e56` trên Vercel khi deploy.
- **Ngày 04/12/2026 (T3.4 & T3.5):**
  - Tiến độ: Nâng cấp Portal 3 (`TradingFloor.tsx`, `matchingApi.ts`, `useEIP712Order.ts`, `orders.ts`, `signedOrderCache.ts`, `next.config.js`) khớp schema P3.1/P3.2 của Phi: Oracle corridor banner (`GET /api/v1/oracle/corridor/{tokenId}`) + cảnh báo/xử lý `422 PRICE_OUT_OF_BOUNDS`, lịch sử lệnh F5 (`GET /api/v1/orders`) + chi tiết settlement (`/sessions/{id}/matches`), Hủy mềm EIP-712 `CancelRequest` (`DELETE /api/v1/orders/{orderId}`), Hủy cứng (`cancelOrder` v2.1) & `incrementNonce()`, cùng thanh điều hướng 4 cổng 1 hàng có hiệu ứng trượt (`AppHeader.tsx`, `layout.tsx`, `template.tsx`).
  - Kết quả typecheck / lint / test / build: `typecheck` (0 lỗi) · `lint` (0 lỗi) · `test` (37/37 PASS — bổ sung tests `CancelRequest`, `toContractOrderTuple`, `listOrders`, `getOracleCorridor`, `listSessionMatches`, `422 PRICE_OUT_OF_BOUNDS`) · `build` (9/9 routes PASS).
  - Vấn đề phát sinh (nếu có): Test E2E trực tiếp với backend Oracle/F5 trên production đang chờ Huy merge các commit P3.2/P3.3 (`406df71`) của Phi lên `main` và restart dịch vụ backend.
