# Báo cáo tiến độ Phi: Sprint 3.1 (cập nhật 04/12/2026)

Nhánh: `feat/phi-persistence-oracle-stress`, tạo từ `main` mới nhất. **Chưa mở PR**, nhờ Huy review rồi merge.

## Tổng quan

| Task | Hạn | Trạng thái |
|---|---|---|
| P3.1 Lưu SQLite + tự đóng phiên | 10/12 | ✅ Xong: commit `76b27c8` |
| P3.2 Dải giá Oracle, corridor API, chặn lệnh trùng và nonce, CancelRequest | 10/12 | ✅ Xong (±20% theo Huy chốt), xem mục P3.2 |
| P3.3 Settlement v2.1 (`batchSettleTrades`, `--watch`) | 13/12 | 🔲 Chờ contract của Đức (07/12) |
| P3.4 Benchmark + chạy lại Experiment C | 15/12 | 🔲 Chưa làm |

## P3.1: đã làm

- **`persistence.py` (mới):** dùng `sqlite3` chế độ WAL, gồm 4 bảng `orders`, `sessions`, `matches`, `meta_state`. Mỗi lần đặt lệnh, hủy lệnh, chạy phiên hoặc xác nhận settlement đều được ghi ngay vào DB. Khi khởi động lại, engine nạp lại lệnh, `session_id`, các match, cancel nonce đã dùng và các tradeHash đã xác nhận.
- **Tự đóng phiên:** chạy ngầm bằng asyncio, chốt sổ ở 90% chu kỳ (270/300 s). Mỗi chu kỳ chỉ chạy 1 lần, và chỉ cho token còn lệnh hiệu lực. Chu kỳ đã chạy được lưu vào DB, nên restart không chạy lại. `POST /api/v1/sessions/run` vẫn dùng được để chạy tay.
- **Endpoint mới cho frontend:**
  - `GET /api/v1/orders?trader=0x...&tokenId=101`: trả mọi lệnh của ví, F5 không mất lịch sử.
  - `GET /api/v1/sessions/{id}/matches`: có thêm `tradeHash`, `settlement_status` (`pending`/`settled`/`failed`), `tx_hash`, `failure_reason`. Response của `sessions/run` và event WebSocket `match.executed` cũng có thêm các trường này (chỉ thêm, không bỏ trường cũ).
- **Tương thích:** không đặt `ENGINE_DB_PATH` thì engine chạy trong bộ nhớ như cũ, test cũ không phải sửa.
- **Test:** `pytest system_agents/matching_engine` cho **198 passed**, trong đó 19 test mới ở `test_persistence.py`: restart giữ nguyên orderbook, `/orders` và `session_id`; cancel nonce; trạng thái settlement; scheduler; giá trị uint256.

## Cần Huy làm trên server

Thêm env vào systemd `carbonchain-engine` rồi restart. Không có các biến này thì production vẫn **không tự khớp lệnh**, giống lúc test ngày 03/12 (luôn hiện "Phiên 1", sổ có 151 mua / 200 bán cùng giá nhưng không khớp):

```
ENGINE_DB_PATH=data/matching_engine.db
AUTO_SCHEDULER_ENABLED=true
SESSION_CYCLE_SECONDS=300
MATCHING_API_KEY=<đặt khóa riêng>
```

Hiện `MATCHING_API_KEY` chưa bật, nên ai có URL cũng gọi được `sessions/run` và `settlements/confirm`.

## P3.2: đã làm

- `POST /api/v1/orders`: giá ngoài dải Oracle bị trả **422** `{error_code:"PRICE_OUT_OF_BOUNDS", detail, floor_micro_usdc, ceiling_micro_usdc, reference_micro_usdc}`. Dùng `CarbonOracleAgent.inspect_order_price_micro` của Huy (±20%, chỉnh qua `ORACLE_DEVIATION_PCT`). Bật mặc định ở server thật; tắt bằng `ORACLE_CHECK_ENABLED=false`.
- `GET /api/v1/oracle/corridor/{tokenId}`: trả dải giá và cờ `enforced`. Với lô #101 là [11.600.000, 17.400.000] micro-USDC.
- **Nonce:** đặt `WEB3_RPC_URL` thì lệnh có `nonce < userNonces(trader)` on-chain bị trả **409** `NONCE_INVALIDATED`. Nếu RPC lỗi thì vẫn nhận lệnh (chỉ ghi log), vì hợp đồng còn kiểm lại khi settle. Lệnh trùng `orderId` vẫn bị 409.
- **Hủy lệnh (`DELETE /api/v1/orders/{id}`):** dùng `CancelRequest(bytes32 orderId, uint256 cancelNonce, uint256 deadline)`, cùng domain với `Order`. Nhận cả `cancelNonce` lẫn `cancel_nonce`, có thể gửi kèm `trader`, `chainId`, `verifyingContract`. Gửi `trader` không khớp với chủ lệnh thì bị 403.
- **Lưu ý cho Thắng:** `matchingApi.cancelOrder` hiện chỉ gửi `{trader, signature}`, nên engine sẽ trả 400. Cần gửi thêm `cancelNonce` và `deadline`, và ký đúng struct trên.
- **Test:** thêm 7 test (`TestOracleNonceCancel`); toàn bộ engine **205 passed**.

## Giới hạn còn lại

- Trạng thái lệnh vẫn dùng enum của engine (`NEW`/`ROLLED_OVER` = còn hiệu lực), không đổi sang `ACTIVE`/`PARTIALLY_FILLED` như file task ghi.
- `settlement_status = failed` mới có hàm ghi ở phía engine, chưa nối với bot settlement. Phần này làm trong P3.3.

## Lỗi phát hiện khi test production (03/12)

- Thêm mạng Amoy từ Chainlist thì MetaMask dùng RPC drpc. Với RPC này faucet báo "Internal JSON-RPC error". Đổi sang `https://polygon-amoy-bor-rpc.publicnode.com` thì chạy được.
- Header frontend hiện số dư POL cũ (0,2000), không tự cập nhật sau giao dịch.
