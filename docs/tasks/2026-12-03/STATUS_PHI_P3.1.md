# Báo cáo tiến độ Phi: Sprint 3.1 (cập nhật 04/12/2026)

Nhánh: `feat/phi-persistence-oracle-stress`, tạo từ `main` mới nhất. **Chưa mở PR**, nhờ Huy review rồi merge.

## Tổng quan

| Task | Hạn | Trạng thái |
|---|---|---|
| P3.1 Lưu SQLite + tự đóng phiên | 10/12 | ✅ Xong: commit `76b27c8` |
| P3.2 Dải giá Oracle, corridor API, chặn lệnh trùng và nonce, CancelRequest | 10/12 | 🔲 Chưa làm, cần chốt ±20% hay ±40% |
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

## Cần chốt

1. **P3.2: dải giá Oracle.** SRS ghi ±20%, còn `oracle_agent.py` đang để ±40%. Nếu không có ý kiến khác, Phi để mặc định ±20% và cho chỉnh qua env.

## Giới hạn còn lại

- Trạng thái lệnh vẫn dùng enum của engine (`NEW`/`ROLLED_OVER` = còn hiệu lực), không đổi sang `ACTIVE`/`PARTIALLY_FILLED` như file task ghi.
- `settlement_status = failed` mới có hàm ghi ở phía engine, chưa nối với bot settlement. Phần này làm trong P3.3.

## Lỗi phát hiện khi test production (03/12)

- Thêm mạng Amoy từ Chainlist thì MetaMask dùng RPC drpc. Với RPC này faucet báo "Internal JSON-RPC error". Đổi sang `https://polygon-amoy-bor-rpc.publicnode.com` thì chạy được.
- Header frontend hiện số dư POL cũ (0,2000), không tự cập nhật sau giao dịch.
