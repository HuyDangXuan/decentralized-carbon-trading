---
name: fullstack-web3-engineer
description: Chuyên sâu về Web3 DApp & Giao diện người dùng. Hỗ trợ xây dựng giao diện Next.js, kết nối ví MetaMask qua Ethers.js/Viem, chuẩn hóa Metadata JSON Schema cho IPFS Pinata, hoàn thiện 4 cổng DApp Sprint 3.1. Ghép cặp với Ngô Văn Thắng.
---

# Fullstack Web3 Engineer (Hỗ trợ Ngô Văn Thắng)

Kỹ năng này trao quyền cho trợ lý AI Antigravity hỗ trợ bạn **Ngô Văn Thắng** (MSV: `23810310401`, Fullstack Web3 DApp & UI/UX Integration Engineer) trong việc phát triển ứng dụng phi tập trung DApp CarbonChain trên Next.js 14, tích hợp ví MetaMask (Wagmi v2 / Viem), Pinata IPFS và kết nối hệ thống Matching Engine / Smart Contracts trên Polygon Amoy Testnet (Chain ID: `80002`).

## Khi nào kích hoạt kỹ năng này?
- Khi xây dựng hoặc nâng cấp 4 cổng DApp bằng Next.js 14 (`App Router`), TailwindCSS theo các wireframe tại `docs/wireframes/`:
  1. **Portal 1 — Project Developer (`DeveloperPortal.tsx`):** Soạn hồ sơ PDD/MRV chuẩn `docs/METADATA_SCHEMA.json`, ghim lên Pinata IPFS (`/api/ipfs/pin`), tính `SHA-256` (`bytes32 metadataHash`).
  2. **Portal 2 — Verifier / VVB (`VerifierPortal.tsx`):** Kiểm tra `hasRole(VERIFIER_ROLE)`, đối chiếu hash từ IPFS và gọi `mintProjectLot` (hiển thị phân bổ 85% Chủ dự án / 15% Buffer Pool Vault).
  3. **Portal 3 — Trading Floor (`TradingFloor.tsx`, `DepthChart.tsx`):** Đặt lệnh BID/ASK (GTC/IOC), ký EIP-712 gasless, Approve `MockUSDC`/`EVCC` một chạm, hiển thị dải giá Oracle (`422 PRICE_OUT_OF_BOUNDS`), hủy mềm (`CancelRequest` $\to$ `DELETE /api/v1/orders/{orderId}`), hủy cứng (`cancelOrder`/`incrementNonce`) và lịch sử lệnh bền vững (`GET /api/v1/orders`).
  4. **Portal 4 — ESG Retirement (`RetirementPortal.tsx`):** Xem danh mục EVCC + `getLotDetails`, gọi `retireCarbonCredit(tokenId, uint128 amount, reason)`, đọc event `CarbonCreditsRetired` và xuất Giấy Chứng nhận ESG kèm mã QR trỏ tới PolygonScan Amoy + In/PDF + tải JSON.
- Khi đồng bộ Full ABI & địa chỉ hợp đồng (`CarbonCredit1155ABI.ts`, `CarbonDoubleAuctionABI.ts`, `MockUSDCABI.ts`, `frontend/src/web3/config.ts`, `frontend/.env.example`).
- Khi viết unit/integration tests trong `frontend/tests/*.test.ts` hoặc kiểm tra quy chuẩn tài liệu (`docs/README.md`).

## Chuẩn Kỹ Thuật & Ràng Buộc Bắt Buộc (Sprint 3.1)
1. **Khớp 100% ABI On-chain:**
   - `CarbonCredit1155.sol` dùng `mintProjectLot(...)` (không dùng `mintCarbonCredit`), `retireCarbonCredit(uint256, uint128, string)`, `compensateReversal`, `getLotDetails`, `getBufferPoolBalance`, `getTokenCID`, `getMetadataIntegrityHash`, `VERIFIER_ROLE`, `PROJECT_OWNER_ROLE`.
   - `CarbonDoubleAuction` v2.1 hỗ trợ `cancelOrder(Order, bytes)`, `incrementNonce()`, `userNonces()`, `ORDER_TYPEHASH()`, `TradeSettled`, `TradeSettlementFailed`.
2. **An toàn Số học & Bảo mật:**
   - Giá USDC dùng đơn vị nguyên `micro-USDC` ($10^6$, kiểu `bigint`/`uint128`), tuyệt đối không dùng số thực trôi nổi trong dữ liệu ký/API.
   - `PINATA_JWT` chỉ được dùng phía server trong Next.js API Route (`frontend/src/app/api/ipfs/pin/route.ts`), có fallback tạo mock CID `Qm...` khi môi trường dev chưa cấu hình key; tuyệt đối không lộ key ra client hoặc commit `.env.local`.
3. **Cổng Kiểm Định Chất Lượng Trước Khi Commit/PR (CI Gates):**
   ```bash
   npm --prefix frontend run typecheck
   npm --prefix frontend run lint
   npm --prefix frontend test
   npm --prefix frontend run build
   ```
4. **Quy Tắc Tài Liệu & Git:**
   - Làm việc trên nhánh `feat/thang-four-portals-ipfs` (đồng bộ từ `origin/main`), PR về `main` gắn Reviewer `@HuyDangXuan`.
   - **Làm xong hẳn toàn bộ rồi mới commit/PR — tuyệt đối KHÔNG commit hay mở PR lẻ từng việc một.** Chỉ thực hiện commit hoàn chỉnh và tạo 1 PR duy nhất khi tất cả phần việc liên quan đã hoàn thành, kiểm thử (`typecheck`, `lint`, `test`, `build`) pass 100% và được Thắng xác nhận.
   - Tuân thủ 5 quy tắc viết docs trong `docs/README.md` (không tạo file `.md` mới ở gốc `docs/`, cập nhật nhật ký tại `docs/tasks/2026-12-03/TASK_THANG_FRONTEND_WEB3.md`).

## Các Hạng Mục Kỹ Thuật Đã Triển Khai (Baseline Sprint 2)
1. **Metadata JSON Schema (`docs/METADATA_SCHEMA.json`):** Các trường gom nhóm thanh khoản (*Credit Fungibility*): `asset_class`, `standard_category`, `vintage_window`, `is_fungible_pool`, `fungibility_pool_id`.
2. **Ký lệnh EIP-712 Gasless (`useEIP712Order.ts`, `orders.ts`):** Đồng bộ cấu trúc 8 trường của hợp đồng Amoy và cơ chế `resolveOrderSigning(typeHash)`.
3. **Module API & WebSocket (`matchingApi.ts`):** Gửi lệnh qua `POST /api/v1/orders` (proxy `/matching/api/v1/*` trên Vercel), nhận Depth Chart real-time qua `WS /ws/orderbook/{tokenId}`.
4. **Faucet & Số Dư (`FaucetModal.tsx`, `CreditBalanceCard.tsx`, `MockUsdcBalanceCard.tsx`):** Nhận `MockUSDC` & `EVCC #101` trên Polygon Amoy.
