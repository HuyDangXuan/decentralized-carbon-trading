# 📋 BẢNG GIAO VIỆC CÁ NHÂN (SPRINT 3.1): NGUYỄN BẢO PHI
## PHÂN HỆ: SQLITE PERSISTENCE, AUTO SCHEDULER, ORACLE, SUBMITTER V2.1 & STRESS/EXP C

* **Người phụ trách:** Nguyễn Bảo Phi (MSV: `23810310017` – Lớp D18CNPM1)
* **Vai trò:** Auction Algorithm, Persistence & Game Theory Engineer
* **Thời gian thực hiện:** **04/12/2026 – 15/12/2026**
* **Nhánh làm việc:** `feat/phi-persistence-oracle-stress` (tạo từ `origin/main` mới nhất)
* **Người giao việc & Nghiệm thu:** Đặng Xuân Huy (Chủ nhiệm đề tài)
* **AI Sub-Agent hỗ trợ:** `auction-algorithm-specialist`, `benchmark-evaluation-specialist`, `git-commit-agent`

---

## 🎯 MỤC TIÊU TỔNG QUÁT CỦA PHI TRONG SPRINT 3.1

Chuyển đổi Matching Engine từ bản **mock in-memory chạy thủ công** sang hệ thống **bền vững (persistent), tự động theo chu kỳ phiên, có kiểm soát giá Oracle** (đáp ứng `FR-05`, `FR-06`, `NFR-01`, `NFR-03`, `NFR-09`), đồng thời nâng cấp bot `settlement_submitter.py` tương thích với `CarbonDoubleAuction` v2.1 của Đức và hoàn tất số liệu chuẩn cho **Thí nghiệm C** phục vụ bài báo khoa học.

---

### DANH SÁCH NHIỆM VỤ CHI TIẾT

#### 🔲 Task P3.1: Lưu trữ Bền vững SQLite (NFR-09) & Bộ lập lịch Phiên Tự động (FR-06)
* **Hạn chót:** **10/12/2026**
* **Trạng thái:** `- [ ] Chưa bắt đầu`
* **Tệp tạo mới / chỉnh sửa:**
  * `system_agents/matching_engine/persistence.py` *(Tạo mới)*
  * `system_agents/matching_engine/session_engine.py`
  * `system_agents/matching_engine/auction_agent.py`
  * `system_agents/matching_engine/api_service.py`
  * `system_agents/matching_engine/test_persistence.py` *(Tạo mới)*
* **Chi tiết công việc:**
  1. **SQLite Persistence (NFR-09 — dùng `sqlite3` chuẩn thư viện Python, bật chế độ WAL `PRAGMA journal_mode=WAL`):**
     * Lưu bền vững tối thiểu 4 bảng dữ liệu:
       - `orders`: `order_id`, `trader`, `order_type`, `token_id`, `amount`, `remaining_amount`, `filled_amount`, `settled_amount`, `price_per_unit`, `time_in_force`, `nonce`, `deadline`, `status`, `rollover_count`, `seq`, `created_at`, `raw_payload_json`, `signature`.
       - `sessions`: `session_id`, `token_id`, `phase`, `started_at`, `cutoff_at`, `clearing_price`, `total_matched_volume`, `status`.
       - `matches`: `id`, `session_id`, `token_id`, `bid_order_id`, `ask_order_id`, `amount`, `clearing_price`, `trade_hash`, `settlement_status` (`PENDING` / `SETTLED` / `FAILED`), `tx_hash`, `failure_reason`.
       - `meta_state`: lưu `last_session_id`, `used_cancel_nonces`, `confirmed_hashes`.
     * Khi `create_app(..., db_path=...)` khởi động lại: tự động khôi phục `agent.session_id`, các lệnh còn hiệu lực (`ACTIVE`, `PARTIALLY_FILLED`, `ROLLED_OVER`), bảng `matches` và `confirmed_hashes`.
     * Giữ chế độ mặc định in-memory hoặc `db_path=":memory:"` cho các unit test cũ để không làm vỡ 102 test hiện tại; sử dụng đường dẫn file thật (vd: `ENGINE_DB_PATH=data/matching_engine.db`) khi chạy server thật.
  2. **Auto Periodic Session Scheduler (FR-06):**
     * Bổ sung background task `asyncio` (kích hoạt qua biến môi trường `AUTO_SCHEDULER_ENABLED=true`, cấu hình `SESSION_CYCLE_SECONDS=300` cho demo 5 phút hoặc `900` cho production 15 phút).
     * Khi kết thúc Call Phase (hết `270s` trong chu kỳ 300s): tự động khóa sổ, chạy `run_periodic_double_auction()` cho mọi `token_id` có lệnh hoạt động, phát WebSocket `match.executed`, và đẩy job sang hàng đợi cho Settlement Submitter.
     * Vẫn giữ nguyên `POST /api/v1/sessions/run` để phục vụ kiểm thử E2E / demo kích hoạt nhanh khi cần.
  3. **Bổ sung Endpoint phục vụ Frontend Portal (phối hợp với Thắng):**
     * `GET /api/v1/orders?trader=0x...&tokenId=101`: trả về danh sách toàn bộ lệnh của ví (kèm `remaining_amount`, `filled_amount`, `settled_amount`, `rollover_count`, `status`) để Frontend không bị mất lịch sử lệnh khi F5 trình duyệt.
     * `GET /api/v1/sessions/{session_id}/matches`: bổ sung thêm `settlement_status` (`pending`, `settled`, `failed`), `tx_hash`, `failure_reason` cho từng match.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Đặt 2 lệnh đối ứng, tắt server FastAPI và bật lại: `GET /api/v1/orderbook/{tokenId}` và `GET /api/v1/orders?trader=...` vẫn còn nguyên vẹn dữ liệu, `session_id` không bị reset về 1.
  * Có tối thiểu 10 unit test mới trong `test_persistence.py` kiểm chứng crash-recovery và scheduler.

---

#### 🔲 Task P3.2: Tích hợp `CarbonOracleAgent` (FR-05) & Chuẩn hóa Cancel/State API
* **Hạn chót:** **10/12/2026**
* **Trạng thái:** `- [ ] Chưa bắt đầu`
* **Tệp chỉnh sửa:**
  * `system_agents/oracle_agent/oracle_agent.py`
  * `system_agents/matching_engine/api_service.py`
  * `system_agents/matching_engine/test_api_service.py`
* **Chi tiết công việc:**
  1. **Tích hợp kiểm tra dải giá Oracle (FR-05) vào `POST /api/v1/orders`:**
     * Gọi hàm kiểm tra từ `CarbonOracleAgent` (dựa trên `project_type` của `tokenId`, mặc định `FORESTRY_AFOLU` cho lô #101 hoặc cấu hình mapping `tokenId -> project_type` / ngưỡng trần-sàn).
     * Thống nhất biên độ $\delta$: kiểm tra SRS §4 FR-05 ghi $\pm 20\%$ trong khi `oracle_agent.py` hiện ghi `0.40` ($\pm 40\%$) — **chốt tham số cấu hình rõ ràng qua env/constant** (khuyến nghị mặc định $\pm 20\%$ hoặc $\pm 40\%$ đồng bộ với tài liệu SRS và thông báo cho Thắng).
     * Khi giá đặt vượt ngoài `[floor_micro_usdc, ceiling_micro_usdc]`: trả về HTTP `422` với JSON chuẩn:
       ```json
       {
         "error_code": "PRICE_OUT_OF_BOUNDS",
         "detail": "Giá đặt nằm ngoài dải an toàn Oracle [floor, ceiling]",
         "floor_micro_usdc": 11600000,
         "ceiling_micro_usdc": 17400000,
         "reference_micro_usdc": 14500000
       }
       ```
     * Cung cấp endpoint `GET /api/v1/oracle/corridor/{token_id}` để Frontend hiển thị dải giá tham chiếu và cảnh báo người dùng trước khi ký EIP-712.
  2. **Kiểm tra Wash Trading & Trùng lệnh:**
     * Từ chối nếu `orderId` đã tồn tại và kiểm tra `nonce` không nhỏ hơn `userNonces` on-chain (nếu bật `WEB3_RPC_URL`).
     * Kiểm tra `DELETE /api/v1/orders/{orderId}` với chữ ký `CancelRequest(bytes32 orderId, uint256 cancelNonce, uint256 deadline)` khớp hoàn toàn với payload của Thắng.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Test gửi lệnh có giá quá cao/quá thấp bị API trả về HTTP `422` với `error_code = "PRICE_OUT_OF_BOUNDS"`.
  * Frontend gọi được `GET /api/v1/oracle/corridor/101` và nhận JSON chuẩn.

---

#### 🔲 Task P3.3: Nâng cấp `settlement_submitter.py` cho v2.1 & Test Batch/Recover Thật trên Amoy
* **Hạn chót:** **13/12/2026** *(Phụ thuộc Đ3.3 của Đức xong ngày 07/12)*
* **Trạng thái:** `- [ ] Chưa bắt đầu`
* **Tệp chỉnh sửa:**
  * `system_agents/matching_engine/settlement_submitter.py`
  * `system_agents/matching_engine/test_settlement_submitter.py`
  * `docs/integration/SETTLEMENT_SUBMITTER_GUIDE.md`
* **Chi tiết công việc:**
  1. **Đồng bộ ABI & `tradeHash` v2.1:**
     * Cập nhật `compute_trade_hash` dùng đúng `abi.encode(sessionId, bidOrderId, askOrderId, matchAmount, clearingPrice)` khớp 100% với `CarbonDoubleAuction` v2.1 của Đức.
     * Cập nhật lời gọi contract `batchSettleTrades(sessionId, trades)`.
  2. **Xử lý Event `TradeSettled` và `TradeSettlementFailed`:**
     * Sau khi transaction xác nhận trên blockchain, parse cả 2 event:
       - Các trade phát `TradeSettled`: báo `POST /api/v1/settlements/confirm` (trạng thái `SETTLED`).
       - Các trade phát `TradeSettlementFailed`: giải mã custom error reason (nếu có) và báo về API (`POST /api/v1/settlements/fail` hoặc trong cùng endpoint) để chuyển trạng thái match sang `FAILED`, tránh treo lệnh mãi ở trạng thái pending.
  3. **Bổ sung chế độ daemon / polling tự động (`--watch`):**
     * Tự động phát hiện phiên mới vừa khớp xong (chưa settle) và nộp lên Amoy mà không cần gõ tay từng phiên (giữ chế độ chạy 1 lần mặc định cho test/CLI).
  4. **Chạy thực nghiệm đủ 3 kịch bản còn thiếu trên Polygon Amoy thật (đã nêu trong `PHI_STATUS_2026-11-17.md`):**
     * **Kịch bản A:** Batch gồm **$\ge 3$ trades hợp lệ** cùng lúc trên Amoy (ghi nhận TxHash, gas thực tế).
     * **Kịch bản B:** Batch có **1 trade cố tình lỗi** (ví dụ thiếu allowance, chạy với `--no-funds-check`) $\to$ kiểm tra `TradeSettled` cho các trade đúng và `TradeSettlementFailed` cho trade lỗi.
     * **Kịch bản C:** Kiểm thử thật cờ `--recover-tx <TxHash>` trên Amoy và kiểm chứng kết quả xác nhận về Engine.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Tất cả test trong `test_settlement_submitter.py` và `e2e_hardhat/run_e2e.py` pass 100%.
  * Có đủ **3 TxHash minh chứng thật trên Polygon Amoy** được ghi lại trong `docs/integration/SETTLEMENT_SUBMITTER_GUIDE.md`.

---

#### 🔲 Task P3.4: Stress Test Hiệu năng (NFR-01, NFR-03) & Chốt Bộ Số liệu Thí nghiệm C ($m=2..64$)
* **Hạn chót:** **15/12/2026**
* **Trạng thái:** `- [ ] Chưa bắt đầu`
* **Tệp tạo mới / chỉnh sửa:**
  * `scripts/benchmark_engine_load.py` *(Tạo mới)*
  * `system_agents/matching_engine/simulation/results/` *(CSV thô + biểu đồ PDF/PNG chuẩn)*
  * `docs/specs/MATCHING_ENGINE_SPEC.md`
  * `docs/discussions/PHI_STATUS_2026-11-17.md` (hoặc tạo log cập nhật mới)
* **Chi tiết công việc:**
  1. **Kiểm thử tải & độ trễ Engine (`scripts/benchmark_engine_load.py`):**
     * Đo tốc độ khớp lệnh thuần của `session_engine.py` / `DoubleAuctionAgent` với $1,000$, $5,000$, $10,000$ lệnh trong 1 phiên $\to$ chứng minh **NFR-01 ($\ge 1,000$ orders/giây)**.
     * Đo độ trễ `POST /api/v1/orders` (kèm ký & `ecrecover` + ghi SQLite + Oracle check) với tải tuần tự/đồng thời $\to$ xuất chỉ số $p_{50}, p_{95}, p_{99}$ đối chiếu chuẩn **NFR-03 ($p_{95} \le 150\text{ ms}$)**.
     * Lưu kết quả JSON/CSV vào `system_agents/matching_engine/simulation/results/engine_load_benchmark.json`.
  2. **Chạy lại & Chốt toàn bộ dữ liệu Thí nghiệm C (loại bỏ toàn bộ nhãn `NOT VERIFIED`):**
     * Chạy đầy đủ với seed cố định, lưu **đầy đủ file CSV thô** cho từng cấu hình $m \in \{2, 4, 8, 16, 32, 64\}$ tại cả $k = 0.5$ và $k = 1.0$ (gồm `marginal`, `kda`, `pair`) và kịch bản multi-unit ($q > 1$).
     * Tái tính toán độ dốc hồi quy log-log kèm khoảng tin cậy 95% từ chính CSV thô đã lưu; phân tích trung thực trường hợp hội tụ/không hội tụ ở $m \ge 32$ ($k=0.5$).
     * Xuất biểu đồ chất lượng cao (300 DPI PNG/SVG) phục vụ trực tiếp cho **Bài báo Khoa học**.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Không còn bất kỳ số liệu `NOT VERIFIED` hoặc CSV bị thiếu nào trong `docs/specs/MATCHING_ENGINE_SPEC.md`.
  * Báo cáo hiệu năng đạt chuẩn NFR-01 và NFR-03 (hoặc có phân tích bottleneck SQLite/ecrecover nếu tiệm cận ngưỡng).

---

### NHẬT KÝ & GHI CHÚ CÁ NHÂN CỦA PHI (SPRINT 3.1)

```markdown
- Ngày ...:
  - Tiến độ:
  - Kết quả Amoy (TxHash batch >= 3 trades / failed / recover):
  - Kết quả Stress Test (orders/s, p95 ms):
  - Vấn đề phát sinh (nếu có):
```
