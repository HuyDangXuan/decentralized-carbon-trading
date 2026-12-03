# NHẬT KÝ TIẾN ĐỘ KỸ THUẬT: NGÀY 03/12/2026
## KHỞI ĐỘNG GIAI ĐOẠN 3: CI/CD, CHUẨN HÓA HỆ ĐA TÁC TỬ, SLIDE GĐ2 & GIAO VIỆC SPRINT 3.1

- **Thời gian ghi nhận:** 03/12/2026 (Thứ Năm)
- **Chu kỳ Sprint:** Giai đoạn 3 – Sprint 3.1 (04/12/2026 – 18/12/2026)
- **Người chủ trì cập nhật:** Đặng Xuân Huy (Chủ nhiệm đề tài / Lead Architect)
- **Thành viên phối hợp:** Nguyễn Hoàng Đức, Nguyễn Bảo Phi, Ngô Văn Thắng
- **Kênh thông tin:** Single Source of Truth (SSOT) trên nhánh `main`

---

## 1. MỤC TIÊU TRỌNG TÂM ĐÃ ĐẠT ĐƯỢC TRONG NGÀY

1. **Kiểm tra & Rà soát toàn diện codebase trên `origin/main` (`e2fd384`):**
   - Xác nhận cả 4 nhánh phát triển từ Giai đoạn 2 đã merge 100%, không còn commit tồn đọng.
   - Chạy kiểm thử toàn hệ thống đạt **149/149 tests PASS** (17 Hardhat, 102 Matching Engine, 10 Metadata Schema, 20 Frontend).
   - Xác định rõ 4 nhóm công việc trọng tâm của Giai đoạn 3: vá lỗi v2.1 (`cancelOrder`, `sessionId` trong `tradeHash`, `TradeSettlementFailed`), SQLite Persistence + Auto Scheduler + Oracle API, xây dựng đủ 4 Cổng Web3 DApp, và chốt số liệu bài báo khoa học.
2. **Ban hành Kế hoạch Giai đoạn 3 & Gói giao việc Sprint 3.1 (18 tasks):**
   - Xuất bản [`docs/planning/GIAI_DOAN_3_ROADMAP_VA_KE_HOACH_SPRINT.md`](../../planning/GIAI_DOAN_3_ROADMAP_VA_KE_HOACH_SPRINT.md) và [`docs/tasks/2026-12-03/`](../../tasks/2026-12-03/README.md) (commit `368d5b9`).
3. **Triển khai trước các hạng mục độc lập của Lead Architect (H3.1, H3.2, H3.3 & khung H3.5):**
   - Thiết lập GitHub Actions CI tự động chạy cả 4 bộ test khi có PR vào `main`.
   - Chuẩn hóa 3 tác tử Python (`mrv_agent.py`, `oracle_agent.py`, `retirement_agent.py`) tương thích 100% với `METADATA_SCHEMA.json`, đơn vị `micro-USDC` và sự kiện `CarbonCreditsRetired` on-chain; bổ sung `tests/test_mas_agents.py`.
   - Tạo script `scripts/generate_phase2_slides.py` và xuất bản tệp PowerPoint 20 slide [`docs/reports/SLIDE_BAO_CAO_GIAI_DOAN_2.pptx`](../../reports/SLIDE_BAO_CAO_GIAI_DOAN_2.pptx).
   - Khởi tạo Đề cương Bài báo Khoa học [`docs/reports/PAPER_MANUSCRIPT_OUTLINE.md`](../../reports/PAPER_MANUSCRIPT_OUTLINE.md) và Kế hoạch Demo 4 Cổng 18/12 [`docs/planning/KE_HOACH_DEMO_SPRINT_3_1_18_12.md`](../../planning/KE_HOACH_DEMO_SPRINT_3_1_18_12.md).

4. **Triển khai Production Frontend (Vercel) + Backend Linux (`systemd` + `instabox-port`):**
   - Deploy thành công Frontend Next.js lên Vercel (`Root Directory: frontend`) tại `https://decentralized-carbon-trading.vercel.app`.
   - Cấu hình `carbonchain-engine.service` chạy 24/7 trên máy chủ Linux (`uvicorn` cổng 8000) và mở cổng HTTPS/WSS tại `https://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech`.
   - Nối thành công Vercel proxy (`/matching/api/v1/*`) và WebSocket (`wss://.../ws/orderbook/101`), kiểm tra live trả về `200 OK`.
   - Ghi nhận tài liệu vận hành chuẩn tại [`docs/integration/PRODUCTION_DEPLOYMENT.md`](../../integration/PRODUCTION_DEPLOYMENT.md) và thiết lập GitHub Branch Ruleset bảo vệ nhánh `main` (yêu cầu PR + pass đủ 4 job CI).

---

## 2. CHI TIẾT TỆP TẠO MỚI VÀ CHỈNH SỬA

### 2.1 Tệp tạo mới
- `.github/workflows/ci.yml`: Pipeline CI/CD 4 jobs song song (`smart-contracts`, `matching-engine`, `metadata-and-agents`, `frontend-dapp`).
- `tests/test_mas_agents.py`: Bộ unit test kiểm tra `MRVVerificationAgent`, `CarbonOracleAgent` và `RetirementComplianceAgent`.
- `scripts/generate_phase2_slides.py`: Script `python-pptx` xuất bộ slide báo cáo Giai đoạn 2.
- `docs/reports/SLIDE_BAO_CAO_GIAI_DOAN_2.pptx`: Bài trình chiếu PowerPoint 20 slide kèm speaker notes và ảnh wireframes.
- `docs/reports/PAPER_MANUSCRIPT_OUTLINE.md`: Đề cương bài báo khoa học chuẩn IMRaD + danh mục BibTeX.
- `docs/planning/KE_HOACH_DEMO_SPRINT_3_1_18_12.md`: Kịch bản nghiệm thu Demo 4 Cổng trên Polygon Amoy ngày 18/12/2026.
- `docs/integration/PRODUCTION_DEPLOYMENT.md`: Hướng dẫn triển khai, biến môi trường và sổ tay vận hành Production (Vercel + Linux).

### 2.2 Tệp chỉnh sửa
- `system_agents/mrv_agent/mrv_agent.py`: Sinh metadata đạt chuẩn `METADATA_SCHEMA.json`, tính `content_hash` SHA-256 và hỗ trợ ghim Pinata IPFS (`PINATA_JWT`).
- `system_agents/oracle_agent/oracle_agent.py`: Chuẩn hóa dải giá số nguyên `micro-USDC`, ánh xạ `tokenId -> project_type`, trả mã lỗi `PRICE_OUT_OF_BOUNDS` theo SRS FR-05.
- `system_agents/retirement_agent/retirement_agent.py`: Chuẩn hóa chứng chỉ ESG từ sự kiện `CarbonCreditsRetired`, thêm link PolygonScan và bản vá metadata `retirement_details`.
- `docs/tasks/2026-12-03/TASK_HUY_LEAD_COORDINATION.md` & `docs/tasks/2026-12-03/README.md`: Cập nhật tiến độ hoàn thành H3.1, H3.2, H3.3.

---

## 3. TÁC ĐỘNG TỚI TỪNG THÀNH VIÊN

- **Nguyễn Hoàng Đức:** Bám sát [`TASK_DUC_SMART_CONTRACT.md`](../../tasks/2026-12-03/TASK_DUC_SMART_CONTRACT.md), ưu tiên hoàn thành `CarbonDoubleAuction` v2.1 và địa chỉ Amoy mới trước **07/12/2026**; CI sẽ tự động chạy `npx hardhat test` khi mở PR.
- **Nguyễn Bảo Phi:** Import trực tiếp `CarbonOracleAgent.inspect_order_price_micro()` từ `system_agents/oracle_agent/oracle_agent.py` vào `api_service.py` cho Task P3.2, tiết kiệm thời gian viết lại logic kiểm tra biên độ giá.
- **Ngô Văn Thắng:** Đối chiếu cấu trúc metadata của `mrv_agent.py` và chứng chỉ của `retirement_agent.py` để đồng bộ cho Developer Portal (T3.3) và ESG Retirement Portal (T3.2).
