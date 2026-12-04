# 📋 GÓI GIAO VIỆC SPRINT 3.1 (04/12 – 18/12/2026): HOÀN THIỆN V2.1, PERSISTENCE & 4 CỔNG DAPP

> **Bối cảnh:** Tiếp nối thành công Sprint Giai đoạn 2 (`2026-11-12`, hoàn thành 16/16 tasks), Sprint 3.1 tập trung xử lý dứt điểm toàn bộ các khoảng trống kỹ thuật đã rà soát ngày 03/12/2026 để đưa hệ thống đạt chuẩn sản phẩm hoàn chỉnh (4 Portal DApp, Smart Contract v2.1 an toàn, Backend bền vững có Oracle & Scheduler, thực nghiệm khoa học đầy đủ).  
> **Tài liệu Kế hoạch Tổng thể:** [`GIAI_DOAN_3_ROADMAP_VA_KE_HOACH_SPRINT.md`](../../planning/GIAI_DOAN_3_ROADMAP_VA_KE_HOACH_SPRINT.md)

---

## 🎯 DANH MỤC TỆP GIAO VIỆC CÁ NHÂN (SPRINT 3.1)

| Thành viên | Phân hệ phụ trách | Tệp giao việc chi tiết | Hạn chót | Trạng thái |
| :--- | :--- | :---: | :---: | :---: |
| **Nguyễn Hoàng Đức** | Smart Contract v2.1, Security Fixes & Amoy Redeploy | [`TASK_DUC_SMART_CONTRACT.md`](TASK_DUC_SMART_CONTRACT.md) | **09/12/2026** | 🟡 Chưa bắt đầu (0/4) |
| **Nguyễn Bảo Phi** | SQLite Persistence, Scheduler, Oracle, Bot v2.1 & Stress/Exp C | [`TASK_PHI_AUCTION_ENGINE.md`](TASK_PHI_AUCTION_ENGINE.md) | **15/12/2026** | 🟡 Chưa bắt đầu (0/4) |
| **Ngô Văn Thắng** | 4 Cổng DApp (Dev, VVB, Trade, ESG Retire), ABI Sync & IPFS | [`TASK_THANG_FRONTEND_WEB3.md`](TASK_THANG_FRONTEND_WEB3.md) | **15/12/2026** | 🟢 Hoàn thành Frontend (5/5 · chờ E2E P3.2) |
| **Đặng Xuân Huy** | CI/CD, E2E 6 bước, Thống nhất Agents, Slide `.pptx` & Paper Draft | [`TASK_HUY_LEAD_COORDINATION.md`](TASK_HUY_LEAD_COORDINATION.md) | **18/12/2026** | 🔵 Đang triển khai (3/5) |

---

## 📊 BẢNG KANBAN CHI TIẾT SPRINT 3.1 (18 TASKS)

| Mã Task | Nhiệm vụ cụ thể | Phụ trách | Phụ thuộc | Hạn chót | Trạng thái |
| :---: | :--- | :---: | :---: | :---: | :---: |
| **Đ3.1** | Vá bảo mật `CarbonDoubleAuction` v2.1 (`cancelOrder` auth, `sessionId` trong `tradeHash`, event `TradeSettlementFailed`) | Đức | — | 06/12 | [ ] Chưa làm |
| **Đ3.2** | Bổ sung bộ test Hardhat cho v2.1 & tách quyền Deployer/Operator trong script | Đức | Đ3.1 | 07/12 | [ ] Chưa làm |
| **Đ3.3** | Redeploy `CarbonDoubleAuction` v2.1 lên Amoy, verify PolygonScan & xuất Full ABI cho Frontend/Bot | Đức | Đ3.2 | 07/12 | [ ] Chưa làm |
| **Đ3.4** | Benchmark lại Gas v2.1 trên Amoy & cập nhật `DEPLOYED_ADDRESSES.md`, `SMART_CONTRACT_SPEC.md` | Đức | Đ3.3 | 09/12 | [ ] Chưa làm |
| **P3.1** | Thêm SQLite Persistence (`NFR-09`) & Auto Session Scheduler (5p/15p) cho Engine/API | Phi | — | 10/12 | [ ] Chưa làm |
| **P3.2** | Tích hợp `CarbonOracleAgent` (`FR-05` price collar) + API lịch sử lệnh/phiên cho Frontend | Phi | P3.1 | 10/12 | [ ] Chưa làm |
| **P3.3** | Nâng cấp `settlement_submitter.py` theo v2.1 (`sessionId`, đọc `TradeSettlementFailed`) & test batch nhiều trade + `--recover-tx` trên Amoy | Phi | Đ3.3, P3.1 | 13/12 | [ ] Chưa làm |
| **P3.4** | Chạy Stress Test (`NFR-01`, `NFR-03`) & chốt toàn bộ CSV thô Thí nghiệm C ($m=2..64$, $k=0.5, 1.0$) | Phi | P3.1 | 15/12 | [ ] Chưa làm |
| **T3.1** | Đồng bộ Full ABI v2/v2.1 (`mintProjectLot`, `retireCarbonCredit`) & làm UX Approve USDC/EVCC | Thắng | Đ3.3 | 10/12 | [x] Hoàn thành (04/12 · Tx `0x4da4...`, `0x4cc3...`) |
| **T3.2** | Xây dựng **Portal 4: ESG Retirement Portal** + Chứng nhận tiêu hủy có QR PolygonScan | Thắng | T3.1 | 11/12 | [x] Hoàn thành (04/12 · Tx `0x5540...4560`) |
| **T3.3** | Xây dựng **Portal 1 & 2: Project Developer (IPFS)** & **Verifier/VVB (`mintProjectLot`)** | Thắng | T3.1 | 13/12 | [x] Hoàn thành (04/12 · Tx `0x484c...ec70`) |
| **T3.4** | Nâng cấp **Portal 3: Trading Floor** (Soft/Hard Cancel, cảnh báo Oracle, lịch sử lệnh từ API) | Thắng | P3.2, T3.1 | 15/12 | [x] Xong Frontend (04/12 · chờ E2E P3.2) |
| **T3.5** | Viết Unit/Integration Tests cho 4 Portals & đảm bảo `typecheck`, `lint`, `test`, `build` pass 100% | Thắng | T3.2–T3.4 | 15/12 | [x] Hoàn thành (04/12 · 37/37 tests PASS) |
| **H3.1** | Hoàn thiện Slide GĐ2 `.pptx`, lưu biên bản nghiệm thu demo & nhật ký tiến độ `docs/progress/` | Huy | — | 06/12 | [x] Hoàn thành (03/12) |
| **H3.2** | Thiết lập GitHub Actions CI (`.github/workflows/ci.yml`) chạy tự động cả 4 bộ test | Huy | — | 06/12 | [x] Hoàn thành (03/12) |
| **H3.3** | Chuẩn hóa & đấu nối `mrv_agent`, `oracle_agent`, `retirement_agent` thành module dùng chung cho API | Huy | — | 11/12 | [x] Hoàn thành (03/12) |
| **H3.4** | Nâng cấp `scripts/test_e2e_integration.py` thành kịch bản 6 bước khép kín (có Retire & Batch v2.1) | Huy | Đ3.3, P3.3 | 15/12 | [ ] Chờ Đ3.3 & P3.3 |
| **H3.5** | Tổ chức Demo Nghiệm thu Sprint 3.1 (18/12) & Khởi tạo Bản thảo Bài báo Khoa học (`IMRaD`) | Huy | Toàn nhóm | 18/12 | [ ] Đã dựng khung (03/12) |

---
*Cập nhật lần cuối: 03/12/2026 bởi Đặng Xuân Huy (Lead Architect).*
