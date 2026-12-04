# 📜 ĐỊA CHỈ HỢP ĐỒNG THÔNG MINH TRÊN POLYGON AMOY TESTNET
## HỆ THỐNG GIAO DỊCH TÍN CHỈ CARBON PHI TẬP TRUNG (GIAI ĐOẠN 3 - V2.1)

- **Mạng Blockchain:** Polygon Amoy Testnet
- **Chain ID:** `80002` (Hex: `0x13882`)
- **Đồng tiền phí Gas (Native Token):** POL (Polygon Ecosystem Token)
- **RPC URL:** `https://poly-amoy-testnet.api.pocket.network` *(hoặc `https://polygon-amoy.drpc.org`)*
- **Block Explorer:** [PolygonScan Amoy](https://amoy.polygonscan.com)
- **Người triển khai (Deployer / Admin):** `0x6Ea660D087C90c8ff915E2646a5A282a53Cd8694`
- **Cập nhật gần nhất:** 04/12/2026 *(Redeploy `CarbonDoubleAuction` v2.1 — Vá bảo mật Sprint 3.1)*
- **Tác giả:** Nguyễn Hoàng Đức (*Smart Contract Architect*)

---

## 1. BẢNG ĐỊA CHỈ HỢP ĐỒNG CHÍNH THỨC (OFFICIAL CONTRACT ADDRESSES)

| Tên Hợp đồng | Phiên bản / Chuẩn Kỹ thuật | Địa chỉ Contract (Amoy Testnet) | Trạng thái | Link Tra cứu PolygonScan |
| :--- | :---: | :---: | :---: | :---: |
| **`MockUSDC`** | ERC-20 (6 decimals) | `0xe35681b0882d533458d22B344268642136ebD813` | ✅ Active | [Xem trên PolygonScan](https://amoy.polygonscan.com/address/0xe35681b0882d533458d22B344268642136ebD813) |
| **`CarbonCredit1155`** | ERC-1155 (Packed 3-slots, 15% Buffer) | `0x851978601b47a61B8aF3bcC1707B689Fbc977697` | ✅ Active | [Xem trên PolygonScan](https://amoy.polygonscan.com/address/0x851978601b47a61B8aF3bcC1707B689Fbc977697) |
| **`CarbonDoubleAuction` (v2.1)** | **EIP-712 Atomic Swap T+0 + `sessionId` + Safe Cancel** | **`0x45A7A90b137db756B5d9a3F9425754CcF15f5e56`** | ✅ **Active (Mới)** | [Xem trên PolygonScan](https://amoy.polygonscan.com/address/0x45A7A90b137db756B5d9a3F9425754CcF15f5e56) |
| **`EvccFaucet`** | Faucet Tín chỉ EVCC #101 (100 tCO2e/lần) | `0xcD5D000E52Ab50EbDC57Ea3356fC0A172d55F7ED` | ✅ Active | [Xem trên PolygonScan](https://amoy.polygonscan.com/address/0xcD5D000E52Ab50EbDC57Ea3356fC0A172d55F7ED) |
| ~~`CarbonDoubleAuction` (v2.0)~~ | ~~EIP-712 Atomic Swap T+0 (Bản cũ)~~ | ~~`0x6Ee8284848Cf08527175a321fF4B5C5b7e61c46f`~~ | ⚠️ **Deprecated** | [Xem trên PolygonScan](https://amoy.polygonscan.com/address/0x6Ee8284848Cf08527175a321fF4B5C5b7e61c46f) |

---

## 2. THÔNG TIN CẤU HÌNH LIÊN KẾT HỢP ĐỒNG (ON-CHAIN RBAC WIRING V2.1)

* **Deploy `CarbonDoubleAuction` v2.1:** TxHash [`0xee0700e3025179a2afa07e236724853cce7cd3abbf690d1e41f14be33fc7443d`](https://amoy.polygonscan.com/tx/0xee0700e3025179a2afa07e236724853cce7cd3abbf690d1e41f14be33fc7443d)
* **`AUCTION_CONTRACT_ROLE` trên `CarbonCredit1155`:**
  * ✅ Đã cấp cho v2.1 (`0x45A7...5e56`): TxHash [`0x95412463d5412cbd16ef5143e15279086bc5971a0f386846bdfa803f42b3d4d4`](https://amoy.polygonscan.com/tx/0x95412463d5412cbd16ef5143e15279086bc5971a0f386846bdfa803f42b3d4d4)
  * ⚠️ Đã thu hồi (`revokeRole`) khỏi v2.0 cũ (`0x6Ee8...c46f`): TxHash [`0x9d931e1f88626d9c12a1bc52e8b6364d2d87608447a2916283827214578286f2`](https://amoy.polygonscan.com/tx/0x9d931e1f88626d9c12a1bc52e8b6364d2d87608447a2916283827214578286f2)
* **Vault Quỹ dự phòng rủi ro (Buffer Pool Vault):** Đang trích lập tự động $15\%$ số lượng đúc chuyển vào địa chỉ Vault của Admin (`0x6Ea66...d8694`).
* **Tiền tệ thanh toán:** `MockUSDC` với tỷ giá $1\text{ USDC} = 1,000,000\text{ micro-USDC}$ (6 decimals).

---

## 3. HƯỚNG DẪN BÀN GIAO CHO CÁC THÀNH VIÊN TRONG NHÓM

### 3.1 Dành cho bạn Ngô Văn Thắng (Web3 Frontend Engineer)
1. **Import Full ABI (v2.1):** Sử dụng các file Full ABI đã xuất từ Hardhat Artifacts tại thư mục:
   * [`contracts/abis/CarbonCredit1155.json`](../../contracts/abis/CarbonCredit1155.json) *(72 entries — bao gồm `mintProjectLot`, `retireCarbonCredit`)*
   * [`contracts/abis/CarbonDoubleAuction.json`](../../contracts/abis/CarbonDoubleAuction.json) *(61 entries — bao gồm `cancelOrder(Order,bytes)`, `sessionId`, `TradeSettlementFailed`)*
   * [`contracts/abis/MockUSDC.json`](../../contracts/abis/MockUSDC.json) *(19 entries)*
   * [`contracts/abis/EvccFaucet.json`](../../contracts/abis/EvccFaucet.json) *(15 entries)*
   * Hoặc import TypeScript: `import { CarbonDoubleAuctionABI, CarbonCredit1155ABI, MockUSDCABI, EvccFaucetABI } from '@/contracts/abis';`
2. **Cấu hình Địa chỉ Contract trong `.env.local` Frontend:**
   ```env
   NEXT_PUBLIC_CHAIN_ID=80002
   NEXT_PUBLIC_AMOY_RPC_URL=https://poly-amoy-testnet.api.pocket.network
   NEXT_PUBLIC_MOCK_USDC_ADDRESS=0xe35681b0882d533458d22B344268642136ebD813
   NEXT_PUBLIC_CARBON_CREDIT_ADDRESS=0x851978601b47a61B8aF3bcC1707B689Fbc977697
   NEXT_PUBLIC_CARBON_AUCTION_ADDRESS=0x45A7A90b137db756B5d9a3F9425754CcF15f5e56
   NEXT_PUBLIC_AMOY_EVCC_FAUCET_ADDRESS=0xcD5D000E52Ab50EbDC57Ea3356fC0A172d55F7ED
   ```
   > ⚠️ **Lưu ý quan trọng:** Phải xóa hoặc cập nhật cả biến `NEXT_PUBLIC_CARBON_AUCTION_ADDRESS` (và `NEXT_PUBLIC_AMOY_AUCTION_ADDRESS` nếu có) trên `.env.local` và **Vercel Environment Variables** sang địa chỉ v2.1 mới (`0x45A7...5e56`) để tránh DApp trỏ nhầm về hợp đồng v2.0 cũ.
3. **EIP-712 Domain Separator Frontend (cập nhật `verifyingContract` sang v2.1):**
   ```javascript
   const domain = {
     name: "EPU Carbon Double Auction",
     version: "2.0",
     chainId: 80002,
     verifyingContract: "0x45A7A90b137db756B5d9a3F9425754CcF15f5e56"
   };
   ```
4. **Lưu ý thay đổi v2.1 cho Frontend:**
   * Hàm đọc nonce giữ nguyên tên `userNonces(address)`.
   * Hủy lệnh đơn lẻ gọi `cancelOrder(order, signature)` (chính ví chủ lệnh gọi kèm chữ ký EIP-712).
   * Có thể lắng nghe event `TradeSettlementFailed(sessionId, index, bidOrderId, askOrderId, reason)` để hiển thị lý do nếu khớp lệnh thất bại on-chain.

### 3.2 Dành cho bạn Nguyễn Bảo Phi (Auction Matching & Submitter Bot)
1. **Cập nhật địa chỉ hợp đồng đấu giá v2.1:** `AUCTION_CONTRACT_ADDRESS=0x45A7A90b137db756B5d9a3F9425754CcF15f5e56`.
2. **Thay đổi chữ ký hàm Settlement (v2.1):**
   * `batchSettleTrades(uint256 sessionId, MatchedTrade[] trades)`
   * `settleMatchedTrade(uint256 sessionId, MatchedTrade trade)`
   * Có thể lắng nghe `TradeSettlementFailed(sessionId, index, bidOrderId, askOrderId, reason)` để biết chính xác trade lỗi trong batch.
3. **Quyền hạn & Tách quyền (Separation of Duties):**
   * **Địa chỉ ví Bot:** `0xa4b198e0f6EB111F6B1dcc1c898C024222240EDE`
   * **TxHash cấp `SETTLEMENT_OPERATOR_ROLE` trên v2.1:** [`0x65b570922d938556d152c37be39d3f1f13280e56780c7a91bfc30dbec5dae55c`](https://amoy.polygonscan.com/tx/0x65b570922d938556d152c37be39d3f1f13280e56780c7a91bfc30dbec5dae55c)
   * **Xác minh:** Chỉ giữ `SETTLEMENT_OPERATOR_ROLE` (`hasOperator=true`, `hasAdmin=false`), tách biệt hoàn toàn với ví Deployer. Nếu lộ khóa, chạy `REVOKE_OPERATOR_WALLET=<old> npx hardhat run scripts/setup_operator_bot.js --network amoy` để thu hồi ngay.

---

*Tài liệu được cập nhật xác thực bởi Nguyễn Hoàng Đức – Smart Contract Architect.*
