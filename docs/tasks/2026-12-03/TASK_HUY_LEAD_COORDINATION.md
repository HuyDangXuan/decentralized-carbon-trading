# 📋 BẢNG GIAO VIỆC CÁ NHÂN (SPRINT 3.1): ĐẶNG XUÂN HUY
## PHÂN HỆ: LEAD ARCHITECT, CI/CD, E2E 6 BƯỚC, CHUẨN HÓA MAS AGENTS & BÀI BÁO KHOA HỌC

* **Người phụ trách:** Đặng Xuân Huy (MSV: `23810310007` – Lớp D18CNPM1)
* **Vai trò:** Chủ nhiệm đề tài & Kiến trúc sư trưởng (Lead Architect)
* **Thời gian thực hiện:** **04/12/2026 – 18/12/2026**
* **Nhánh làm việc:** `feat/huy-ci-e2e-paper-draft` (review & merge PR về `main`)
* **Giảng viên hướng dẫn:** TS. Nguyễn Thị Hồng Khánh
* **AI Sub-Agent hỗ trợ:** `lead-architect-progress-logger`, `scientific-research-writer`, `git-commit-agent`

---

## 🎯 MỤC TIÊU TỔNG QUÁT CỦA HUY TRONG SPRINT 3.1

Với vai trò Lead Architect & PM, Huy chịu trách nhiệm **giữ nhịp tích hợp liên thông 3 phân hệ**, thiết lập **CI/CD tự động** ngăn hồi quy mã nguồn, hoàn thiện các sản phẩm báo cáo còn thiếu từ Giai đoạn 2, thống nhất tầng Python Multi-Agent (`mrv`, `oracle`, `retirement`), nâng cấp **E2E test 6 bước**, chủ trì **Demo Nghiệm thu 4 Cổng (18/12)** và khởi động **Bản thảo Bài báo Khoa học**.

---

### DANH SÁCH NHIỆM VỤ CHI TIẾT

#### ✅ Task H3.1: Đóng gói Hồ sơ Giai đoạn 2 còn thiếu (Slide `.pptx`, Biên bản Demo & Nhật ký)
* **Hạn chót:** **06/12/2026**
* **Trạng thái:** `- [x] Hoàn thành (03/12/2026 — Xuất 20 slide PowerPoint qua scripts/generate_phase2_slides.py và ghi nhật ký docs/progress/2026-12-03/README.md)`
* **Tệp tạo mới:**
  * `docs/reports/SLIDE_BAO_CAO_GIAI_DOAN_2.pptx` *(Tạo từ `SLIDE_BAO_CAO_GIAI_DOAN_2_OUTLINE.md`, có thể dùng `python-pptx` hoặc xuất PowerPoint chuẩn học thuật)*
  * `docs/progress/2026-12-03/README.md` (cập nhật vào `docs/progress/README.md`)
* **Chi tiết công việc:**
  1. Chuyển hóa đầy đủ 20 slide từ [`SLIDE_BAO_CAO_GIAI_DOAN_2_OUTLINE.md`](../../reports/SLIDE_BAO_CAO_GIAI_DOAN_2_OUTLINE.md) thành tệp `SLIDE_BAO_CAO_GIAI_DOAN_2.pptx` kèm ảnh chụp wireframe, sơ đồ kiến trúc, bảng benchmark gas Amoy và TxHash minh chứng.
  2. Chạy `python scripts/log_daily_progress.py` (hoặc tạo nhật ký thủ công theo đúng chuẩn `docs/progress/README.md`) để ghi nhận cột mốc rà soát 03/12 và khởi động Sprint 3.1.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Tệp `.pptx` mở sạch trên PowerPoint/Google Slides, đủ 20 slide; mục lục `docs/progress/README.md` phản ánh đúng trạng thái chuyển sang Giai đoạn 3.

---

#### ✅ Task H3.2: Thiết lập GitHub Actions CI Pipeline Tự động
* **Hạn chót:** **06/12/2026**
* **Trạng thái:** `- [x] Hoàn thành (03/12/2026 — Tạo .github/workflows/ci.yml chạy 4 jobs song song)`
* **Tệp tạo mới:** `.github/workflows/ci.yml`
* **Chi tiết công việc:**
  1. Tạo workflow CI chạy tự động trên mỗi sự kiện `push` lên `main` và `pull_request` nhắm vào `main`, gồm 4 job song song:
     * **Job 1 (`smart-contracts`):** Setup Node 20, `npm ci`, `npx hardhat compile`, `npx hardhat test`.
     * **Job 2 (`matching-engine`):** Setup Python 3.11+, cài `system_agents/matching_engine/requirements.txt`, chạy `python -m unittest discover system_agents/matching_engine/ -p "test_*.py"`.
     * **Job 3 (`metadata-schema`):** Cài `jsonschema`, chạy `python -m unittest tests/test_metadata.py`.
     * **Job 4 (`frontend-dapp`):** Setup Node 20, `npm --prefix frontend ci`, chạy `typecheck`, `lint`, `test`, `build`.
  2. Kiểm tra workflow chạy xanh 100% trên GitHub Actions sau khi merge vào `main`.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Mọi PR mới của Đức, Phi, Thắng đều được GitHub Actions tự động kiểm tra 4 bộ test trước khi Huy bấm Merge.

---

#### ✅ Task H3.3: Chuẩn hóa & Đấu nối `mrv_agent`, `oracle_agent`, `retirement_agent` vào Kiến trúc Chung
* **Hạn chót:** **11/12/2026**
* **Trạng thái:** `- [x] Hoàn thành (03/12/2026 — Chuẩn hóa 3 agents theo METADATA_SCHEMA.json, micro-USDC & CarbonCreditsRetired; 14/14 tests trong tests/ PASS)`
* **Tệp chỉnh sửa / tạo mới:**
  * `system_agents/mrv_agent/mrv_agent.py`
  * `system_agents/oracle_agent/oracle_agent.py`
  * `system_agents/retirement_agent/retirement_agent.py`
  * `system_agents/matching_engine/api_service.py` (phối hợp với Phi)
* **Chi tiết công việc:**
  1. **Đồng bộ `mrv_agent.py` với `docs/METADATA_SCHEMA.json`:**
     * Hiện tại `mrv_agent.py` sinh metadata theo format cũ khác với `METADATA_SCHEMA.json` v2 (và chưa test bằng `validate_metadata.py`). Sửa `MRVVerificationAgent.verify_and_package_project()` để JSON đầu ra **pass 100% validator** của `scripts/validate_metadata.py`.
     * Thêm tùy chọn ghim lên **Pinata IPFS thật** nếu có biến môi trường `PINATA_JWT` (và fallback giả lập rõ ràng khi offline).
  2. **Chuẩn hóa `oracle_agent.py` theo đơn vị Micro-USDC & SRS FR-05:**
     * Hỗ trợ trả về giá sàn/trần dạng **số nguyên `micro-USDC`** (`int`) bên cạnh `float` USD để `api_service.py` kiểm tra chính xác không sai số dấu phẩy động.
     * Thống nhất mức độ lệch $\delta$ giữa SRS FR-05 và code, bổ sung API cấu hình/đọc tham số cho `tokenId`.
  3. **Chuẩn hóa `retirement_agent.py`:**
     * Tạo hàm xác thực và sinh payload JSON Chứng nhận ESG khớp với event `CarbonCreditsRetired(tokenId, beneficiary, operator, amount, reason)` của `CarbonCredit1155.sol`.
  4. **Viết unit tests cho cả 3 agent** (đặt tại `tests/test_mas_agents.py`) để đảm bảo độ phủ toàn hệ thống MAS, không chỉ riêng `matching_engine`.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * `python -m unittest discover tests/ -p "test_*.py"` pass 100% (bao gồm test `mrv`, `oracle`, `retirement`, `metadata`).
  * Output metadata của `mrv_agent.py` vượt qua `validate_metadata.py` không lỗi.

---

#### 🔲 Task H3.4: Nâng cấp Script Kiểm thử E2E Toàn trình 6 Bước cho v2.1 (`test_e2e_integration.py`)
* **Hạn chót:** **15/12/2026** *(Phụ thuộc Đ3.3 và P3.3)*
* **Trạng thái:** `- [ ] Chưa bắt đầu`
* **Tệp chỉnh sửa:** `scripts/test_e2e_integration.py`
* **Chi tiết công việc:**
  Nâng cấp kịch bản E2E tự động hóa (chạy được cả Hardhat local lẫn Polygon Amoy) theo **chu trình 6 bước khép kín hoàn chỉnh**:
  1. **Bước 1 (MRV & Mint):** Sinh/xác thực metadata theo `METADATA_SCHEMA.json` $\to$ kiểm tra lô tín chỉ trên `CarbonCredit1155`.
  2. **Bước 2 (Faucet & Approve):** Cấp MockUSDC cho Buyer, EVCC cho Seller, thực hiện `approve` và `setApprovalForAll`.
  3. **Bước 3 (Gasless Orders & Oracle Check):** Ký EIP-712 cho tối thiểu **3 cặp lệnh** (gồm cả lệnh ngoài dải giá bị Oracle từ chối `422` và lệnh hủy `cancelOrder` kiểm tra bảo mật v2.1 không cho người lạ hủy).
  4. **Bước 4 (Matching $k$-DA & Persistence Check):** Kích hoạt khớp lệnh phiên 1 và phiên 2 (kiểm chứng `sessionId` khác nhau trong `tradeHash` v2.1 không bị chặn trùng).
  5. **Bước 5 (Batch Settlement v2.1):** Bot nộp batch trên `CarbonDoubleAuction` v2.1 (kèm 1 trade thiếu allowance để kiểm chứng `TradeSettlementFailed` event) $\to$ đối soát biến động số dư Buyer/Seller chính xác 100%.
  6. **Bước 6 (ESG Retirement):** Buyer gọi `retireCarbonCredit` đốt một phần tín chỉ vừa mua $\to$ kiểm tra event `CarbonCreditsRetired` và `totalRetired` tăng đúng.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * Chạy `python scripts/test_e2e_integration.py` trên Hardhat node (và kịch bản rút gọn trên Amoy) pass trọn vẹn 6 bước từ đầu đến cuối, xuất báo cáo log tổng kết.

---

#### 🔲 Task H3.5: Điều phối Demo Nghiệm thu Sprint 3.1 (18/12) & Khởi tạo Bản thảo Bài báo Khoa học
* **Hạn chót:** **18/12/2026**
* **Trạng thái:** `- [ ] Đang triển khai (03/12/2026 — Đã tạo sẵn docs/planning/KE_HOACH_DEMO_SPRINT_3_1_18_12.md và docs/reports/PAPER_MANUSCRIPT_OUTLINE.md; chờ Đ3.4/P3.4 và demo 18/12 để hoàn tất)`
* **Tệp tạo mới:**
  * `docs/planning/KE_HOACH_DEMO_SPRINT_3_1_18_12.md` *(Kịch bản demo live 4 Cổng)*
  * `docs/progress/2026-12-18/README.md` *(Biên bản nghiệm thu Sprint 3.1)*
  * `docs/reports/PAPER_MANUSCRIPT_OUTLINE.md` *(Đề cương & khung bài báo chuẩn IMRaD + danh mục BibTeX)*
* **Chi tiết công việc:**
  1. Review và merge toàn bộ PR của Đức (`07/12`), Phi (`13–15/12`), Thắng (`15/12`) theo đúng quy tắc Git và CI.
  2. Tổ chức phiên **Demo Live 4 Cổng trên Polygon Amoy** ngày **18/12/2026**:
     * Portal 1 (Developer): Nộp PDD/MRV $\to$ ghim IPFS.
     * Portal 2 (Verifier VVB): Duyệt hash $\to$ `mintProjectLot` (85%/15% Buffer Pool).
     * Portal 3 (Trading Floor): Approve $\to$ Đặt lệnh EIP-712 (check Oracle) $\to$ Phiên tự động khớp $\to$ Bot v2.1 Batch Settle.
     * Portal 4 (ESG Retirement): Tiêu hủy tín chỉ $\to$ Xuất Chứng nhận có QR PolygonScan.
  3. Dùng số liệu thực nghiệm từ Đ3.4 (Gas Amoy v2.1) và P3.4 (Stress Test + Thí nghiệm C $m \le 64$) để lập **Đề cương chi tiết Bài báo Khoa học** (`Abstract, Introduction, Related Work, System Architecture, k-DA & Hamilton Mechanism, Security & Gas Evaluation, Conclusion + BibTeX`) gửi TS. Nguyễn Thị Hồng Khánh góp ý trước khi sang Sprint 3.2/3.3 viết full manuscript.

* **Tiêu chí nghiệm thu (Acceptance Criteria):**
  * 4 cổng hoạt động thông suốt trên Polygon Amoy trong phiên demo ngày 18/12.
  * Có biên bản nghiệm thu và bộ khung bài báo IMRaD đầy đủ dữ liệu thực nghiệm đã kiểm chứng.

---

### NHẬT KÝ & GHI CHÚ CỦA CHỦ NHIỆM ĐỀ TÀI (HUY - SPRINT 3.1)

```markdown
- Ngày 03/12/2026:
  - Rà soát toàn bộ codebase trên origin/main (commit e2fd384), xác nhận 149/149 tests pass.
  - Phát hiện 4 nhóm khoảng trống kỹ thuật (cancelOrder auth, tradeHash sessionId, in-memory state, 3 cổng DApp chưa code).
  - Ban hành Kế hoạch Giai đoạn 3 (GIAI_DOAN_3_ROADMAP_VA_KE_HOACH_SPRINT.md) và gói giao việc Sprint 3.1 (docs/tasks/2026-12-03/).
```
