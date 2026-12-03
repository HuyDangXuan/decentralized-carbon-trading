# 🎯 KẾ HOẠCH PHIÊN DEMO NGHIỆM THU SPRINT 3.1 (18/12/2026)
## KIỂM THỬ LIVE 4 CỔNG WEB3 DAPP, CONTRACT V2.1 & PERSISTENCE TRÊN POLYGON AMOY

- **Thời gian dự kiến:** 08:30 – 10:30, Thứ Sáu ngày **18/12/2026**
- **Hình thức:** Họp trực tuyến Google Meet (Ghi hình & lưu biên bản)
- **Chủ trì:** Đặng Xuân Huy (*Lead Architect*)
- **Thành viên tham dự:** Nguyễn Hoàng Đức, Nguyễn Bảo Phi, Ngô Văn Thắng
- **Mục tiêu:** Nghiệm thu khép kín toàn bộ quy trình **6 bước / 4 cổng** trên mạng thật **Polygon Amoy Testnet** sử dụng hợp đồng `CarbonDoubleAuction` v2.1 và Matching Engine có SQLite Persistence + Oracle.

---

## 1. CHECKLIST ĐIỀU KIỆN TIÊN QUYẾT TRƯỚC 18/12/2026

| STT | Hạng mục | Phụ trách | Tiêu chuẩn sẵn sàng | Trạng thái |
| :---: | :--- | :---: | :--- | :---: |
| 1 | `CarbonDoubleAuction` v2.1 trên Amoy | Đức | Đã deploy, verify PolygonScan, ghi vào `DEPLOYED_ADDRESSES.md` | [ ] |
| 2 | Ví Operator tách riêng khỏi Deployer | Đức, Phi | Chỉ giữ `SETTLEMENT_OPERATOR_ROLE`, số dư $\ge 0.5$ POL | [ ] |
| 3 | FastAPI + SQLite WAL + Scheduler + Oracle | Phi | Chạy ổn định `:8000`, tắt/bật lại không mất phiên, bật Oracle check | [ ] |
| 4 | Settlement Submitter Bot v2.1 (`--watch`) | Phi | Xử lý đúng `sessionId` và đọc cả `TradeSettled` / `TradeSettlementFailed` | [ ] |
| 5 | Next.js DApp đủ 4 Cổng Portals | Thắng | Chuyển mượt giữa Developer, Verifier, Trading Floor, ESG Retirement | [ ] |
| 6 | GitHub Actions CI & Script E2E 6 bước | Huy | CI xanh 100%, `test_e2e_integration.py` pass | [ ] |

---

## 2. KỊCH BẢN DIỄN TẬP LIVE 6 BƯỚC (4 CỔNG LIÊN THÔNG)

1. **Kịch bản 1 – Portal 1 (Project Developer + IPFS):**
   * Thắng kết nối ví Chủ dự án, nhập biểu mẫu tạo hồ sơ dự án tuân thủ `METADATA_SCHEMA.json`.
   * DApp tính SHA-256 `metadataHash` và ghim JSON lên Pinata IPFS (nhận `ipfsCID`).
2. **Kịch bản 2 – Portal 2 (Verifier / VVB Mint + Buffer Pool 15%):**
   * Chuyển sang ví có `VERIFIER_ROLE`, kiểm tra đối chiếu mã băm SHA-256 trên giao diện.
   * Ký giao dịch gọi `mintProjectLot` $\to$ Đức xác nhận trên PolygonScan: 85% về Chủ dự án, 15% vào `BufferPoolVault`.
3. **Kịch bản 3 – Portal 3 (Trading Floor: Approve, Oracle Check & Gasless EIP-712):**
   * Người dùng thử nhập giá vượt biên độ Oracle ($\pm 20\%$) $\to$ API trả về `422 PRICE_OUT_OF_BOUNDS` và UI cảnh báo rõ.
   * Thực hiện Approve `MockUSDC` & `setApprovalForAll` ngay trên UI, sau đó đặt 3 cặp lệnh hợp lệ (kèm thử 1 lệnh Soft Cancel & 1 lệnh kiểm tra Hard Cancel v2.1 chống người lạ hủy).
4. **Kịch bản 4 – Auto Scheduler, Persistence & Batch Settlement v2.1:**
   * Khởi động lại FastAPI giữa phiên (hoặc kiểm chứng DB) $\to$ sổ lệnh và `session_id` còn nguyên vẹn.
   * Chờ Scheduler tự động đóng phiên khớp $k$-DA / `marginal` $\to$ Bot v2.1 nộp batch gồm nhiều trade (có kèm 1 trade cố tình thiếu allowance để chứng minh `TradeSettlementFailed` được ghi nhận về Engine).
5. **Kịch bản 5 – Portal 4 (ESG Retirement & QR Certificate):**
   * Ví Buyer vào **ESG Retirement Portal**, chọn lô tín chỉ vừa mua, nhập thông tin thụ hưởng & lý do bù đắp.
   * Gọi `retireCarbonCredit` on-chain $\to$ DApp xuất Giấy chứng nhận kèm mã QR trỏ thẳng tới TxHash trên PolygonScan Amoy.
6. **Kịch bản 6 – Đối soát Nghiệm thu & Chốt số liệu Bài báo:**
   * Huy chạy đối chiếu script `test_e2e_integration.py`, ghi nhận toàn bộ TxHash vào biên bản `docs/progress/2026-12-18/README.md` và chốt bảng số liệu đầu vào cho `PAPER_MANUSCRIPT_OUTLINE.md`.

---
*Cập nhật: 03/12/2026 bởi Đặng Xuân Huy (Lead Architect).*
