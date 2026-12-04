# 📋 BẢNG ĐIỀU KHIỂN GIAO VIỆC & KANBAN DASHBOARD
## HỆ THỐNG GIAO VIỆC NỘI BỘ TRÊN REPOSITORY (IN-REPO TASK MANAGEMENT)

> **Cơ chế vận hành:** Thư mục này là trung tâm giao việc, theo dõi tiến độ và tiếp nhận kết quả bàn giao của từng thành viên trong nhóm nghiên cứu đề tài **"Hệ thống giao dịch tín chỉ carbon minh bạch và hiệu quả trên nền tảng Blockchain"** (Trường ĐH Điện Lực - EPU).  
> **Chủ nhiệm đề tài:** Đặng Xuân Huy (Lead Architect & Coordinator)  
> **Giảng viên hướng dẫn:** TS. Nguyễn Thị Hồng Khánh  
> **Đợt hiện hành:** **Sprint 3.1 – Giai đoạn 3 (04/12/2026 – 18/12/2026)** | [`Kế hoạch Giai đoạn 3`](../planning/GIAI_DOAN_3_ROADMAP_VA_KE_HOACH_SPRINT.md)

---

## 🚀 SPRINT ĐANG TRIỂN KHAI: SPRINT 3.1 (04/12 – 18/12/2026)

*Mỗi thành viên mở đúng tệp giao việc cá nhân trong gói [`docs/tasks/2026-12-03/`](2026-12-03/README.md) để thực hiện theo mốc thời gian và tiêu chí nghiệm thu chi tiết:*

| Thành viên | Phân hệ chuyên trách (Sprint 3.1) | Tệp giao việc cá nhân | Hạn chót | Trạng thái hiện tại |
| :--- | :--- | :---: | :---: | :---: |
| **Nguyễn Hoàng Đức** | Smart Contract v2.1 (`cancelOrder` auth, `sessionId` `tradeHash`, event lỗi), Gas & ABI | [`2026-12-03/TASK_DUC_SMART_CONTRACT.md`](2026-12-03/TASK_DUC_SMART_CONTRACT.md) | **09/12** | 🟡 **ĐANG TRIỂN KHAI (0/4)** |
| **Nguyễn Bảo Phi** | SQLite Persistence, Auto Scheduler, Oracle API, Submitter v2.1, Stress Test & Exp C | [`2026-12-03/TASK_PHI_AUCTION_ENGINE.md`](2026-12-03/TASK_PHI_AUCTION_ENGINE.md) | **15/12** | 🟡 **ĐANG TRIỂN KHAI (0/4)** |
| **Ngô Văn Thắng** | Full ABI Sync, Approve UX, 4 Cổng DApp (Dev/IPFS, VVB, Trade, ESG Retire + QR) | [`2026-12-03/TASK_THANG_FRONTEND_WEB3.md`](2026-12-03/TASK_THANG_FRONTEND_WEB3.md) | **15/12** | 🟢 **XONG FRONTEND (5/5 · chờ E2E P3.2)** |
| **Đặng Xuân Huy** | Slide GĐ2 `.pptx`, GitHub Actions CI, Hợp nhất Agents, E2E 6 bước, Demo & Paper Draft | [`2026-12-03/TASK_HUY_LEAD_COORDINATION.md`](2026-12-03/TASK_HUY_LEAD_COORDINATION.md) | **18/12** | 🔵 **ĐANG TRIỂN KHAI (3/5)** |

👉 **Xem bảng Kanban 18 tasks chi tiết của Sprint 3.1 tại:** [`2026-12-03/README.md`](2026-12-03/README.md)

---

## 🗄️ SPRINT ĐÃ NGHIỆM THU: SPRINT GIAI ĐOẠN 2 (12/11 – 20/11/2026)

*Toàn bộ 16/16 tasks đã hoàn thành & đóng gói tại [`docs/tasks/2026-11-12/`](2026-11-12/).*

| Thành viên | Phân hệ chuyên trách | Tệp giao việc đã lưu trữ | Trạng thái |
| :--- | :--- | :---: | :---: |
| **Nguyễn Hoàng Đức** | Smart Contract & On-chain Settlement (Polygon Amoy) | [`2026-11-12/TASK_DUC_SMART_CONTRACT.md`](2026-11-12/TASK_DUC_SMART_CONTRACT.md) | 🟢 **HOÀN THÀNH 100% (Đ.1 – Đ.4)** |
| **Nguyễn Bảo Phi** | Matching Engine, FastAPI Service & Game Theory | [`2026-11-12/TASK_PHI_AUCTION_ENGINE.md`](2026-11-12/TASK_PHI_AUCTION_ENGINE.md) | 🟢 **HOÀN THÀNH 100% (P.1 – P.4)** |
| **Ngô Văn Thắng** | Web3 Frontend DApp, Metadata Schema & UI/UX Figma | [`2026-11-12/TASK_THANG_FRONTEND_WEB3.md`](2026-11-12/TASK_THANG_FRONTEND_WEB3.md) | 🟢 **HOÀN THÀNH 100% (T.1 – T.4)** |
| **Đặng Xuân Huy** | Lead Architect, Kiểm thử E2E, Slide & Báo cáo GVHD | [`2026-11-12/TASK_HUY_LEAD_COORDINATION.md`](2026-11-12/TASK_HUY_LEAD_COORDINATION.md) | 🟢 **HOÀN THÀNH 100% (H.1 – H.4)** |

### 📊 Bảng Tổng kết Sprint Giai đoạn 2 (Đã lưu trữ)
> **TỔNG KẾT SPRINT:** 🟢 **ĐÃ NGHIỆM THU HOÀN THÀNH 100% (16/16 TASKS)**. Toàn bộ các hạng mục đã đóng gói và lưu vết tại gói giao việc [`docs/tasks/2026-11-12/`](2026-11-12/).

| Mã Task | Hạng mục công việc chi tiết | Phụ trách | Hạn chót | Trạng thái | Sản phẩm bàn giao |
| :---: | :--- | :---: | :---: | :---: | :--- |
| **Đ.1** | Cài đặt môi trường `npm install` & Chạy test Hardhat local | Đức | 12/11 | [x] Hoàn thành | 14/14 tests `CarbonTrading.test.js` PASS 100% |
| **Đ.2** | Deploy 3 Smart Contracts lên mạng Polygon Amoy Testnet | Đức | 14/11 | [x] Hoàn thành | 3 Contracts verified trên PolygonScan (vượt 2 ngày) |
| **Đ.3** | Tạo tệp `docs/DEPLOYED_ADDRESSES.md` cấp địa chỉ cho nhóm | Đức | 14/11 | [x] Hoàn thành | Tệp `docs/DEPLOYED_ADDRESSES.md` bàn giao nhóm |
| **Đ.4** | Đo lường và cập nhật Benchmark Gas thực tế trên Amoy | Đức | 16/11 | [x] Hoàn thành | Cập nhật Mục 5 `SMART_CONTRACT_SPEC.md` (>52% gas savings) |
| **P.1** | Viết Bot Settlement Submitter (`settlement_submitter.py`) | Phi | 15/11 | [x] Hoàn thành | Bot chạy thật thành công trên Amoy (Tx: `0x9619ff0b...75b8`) |
| **P.2** | Mở rộng Thí nghiệm C đo lường Deadweight Loss ($m > 16$) | Phi | 17/11 | [x] Hoàn thành | Nghiệm thu số liệu $m \le 64$ ($k=1$), log-log, thảo luận finite sample |
| **P.3** | Biên soạn Tài liệu Đe dọa Bảo mật `docs/THREAT_MODELING.md` | Phi | 18/11 | [x] Hoàn thành | Tệp `docs/THREAT_MODELING.md` qua review độc lập |
| **P.4** | Đọc bài báo gốc & Chuẩn hóa học thuật $k$-DA vs Marginal | Phi | 20/11 | [x] Hoàn thành | Phê duyệt Phương án A (`marginal`) và GTC 3 phiên theo [ADR_001] |
| **T.1** | Nhận địa chỉ Contract từ Đức và cấu hình `frontend/.env.local` | Thắng | 15/11 | [x] Hoàn thành | MetaMask trên Amoy; đọc số dư EVCC và MockUSDC chính xác |
| **T.2** | Xây dựng Modal Faucet MockUSDC & Mint thử trên UI | Thắng | 16/11 | [x] Hoàn thành | Nhận 10.000 MockUSDC và 100 EVCC #101 từ web, có biên nhận Amoy |
| **T.3** | Kiểm thử luồng Form đặt lệnh $\to$ Ký EIP-712 $\to$ Vẽ Depth Chart | Thắng | 18/11 | [x] Hoàn thành | Luồng đặt lệnh & WebSocket Depth Chart test pass 100% (<500ms) |
| **T.4** | Hoàn thiện Bộ thiết kế Wireframe Figma 4 phân hệ DApp | Thắng | 20/11 | [x] Hoàn thành | Thư mục `docs/wireframes/` (4 PNG 2880x2000 & 4 SVG vector) |
| **H.1** | Viết script kiểm thử toàn trình `scripts/test_e2e_integration.py` | Huy | 17/11 | [x] Hoàn thành | Script test 5 bước khép kín tự động (Hardhat & Amoy) |
| **H.2** | Triệu tập và chủ trì phiên Demo Liên thông Nội bộ nhóm | Huy | 18/11 | [x] Đã sẵn sàng | Tệp `docs/KE_HOACH_DEMO_NOI_BO_18_11.md` 5 kịch bản diễn tập |
| **H.3** | Biên soạn Slide Báo cáo Tiến độ Giai đoạn 2 (15 - 20 trang) | Huy | 20/11 | [x] Hoàn thành Đề cương | File `docs/SLIDE_BAO_CAO_GIAI_DOAN_2_OUTLINE.md` 20 slide chuẩn |
| **H.4** | Duy trì nhật ký tiến độ hàng ngày và báo cáo với GVHD | Huy | Hàng ngày | [x] Hoàn thành | `docs/progress/2026-11-17/README.md` cập nhật trọn vẹn 12-17/11 |

---

## 🛠️ HƯỚNG DẪN DÀNH CHO THÀNH VIÊN KHI LÀM VIỆC (TASK WORKFLOW)

### Bước 1: Mở tệp Task cá nhân
Mở file task của bạn (`TASK_DUC...`, `TASK_PHI...`, `TASK_THANG...`) để đọc kỹ yêu cầu kỹ thuật, câu lệnh mẫu và tiêu chí nghiệm thu.

### Bước 2: Tạo nhánh làm việc độc lập
Trước khi code, kéo code mới nhất từ `main` về và tạo nhánh riêng theo cú pháp:
```bash
git checkout main
git pull origin main
git checkout -b feat/<ten-ban>-<ten-task>
# Ví dụ của Đức: git checkout -b feat/duc-deploy-amoy-gas-benchmark
# Ví dụ của Phi: git checkout -b feat/phi-settlement-submitter-bot
# Ví dụ của Thắng: git checkout -b feat/thang-faucet-ui-figma
```

### Bước 3: Tích hoàn thành và ghi chú tiến độ
Khi làm xong một đầu việc:
1. Mở file task của bạn, sửa dấu cách `- [ ]` thành chữ `- [x]`.
2. Ghi chú tiến độ hoặc các lỗi đã khắc phục vào mục **"Nhật ký & Ghi chú cá nhân"** ở cuối file.

### Bước 4: Chạy kiểm thử cục bộ trước khi đẩy code
Đảm bảo bài test của phân hệ mình pass 100%:
* Smart Contract: `npx hardhat test`
* Matching Engine: `python -m unittest discover system_agents/matching_engine/ -p "test_*.py"`
* Metadata: `python -m unittest tests/test_metadata.py`

### Bước 5: Tạo Pull Request (PR)
Đẩy code lên nhánh của mình và tạo Pull Request vào `main` trên GitHub để Chủ nhiệm đề tài (Đặng Xuân Huy) review và hợp nhất.

---
*Tài liệu này được áp dụng chính thức và bắt buộc đối với toàn bộ thành viên nhóm nghiên cứu.*
