# 📄 ĐỀ CƯƠNG BÀI BÁO KHOA HỌC (IMRaD MANUSCRIPT OUTLINE)
## A Hybrid Multi-Agent and Blockchain-Based Periodic Double Auction Architecture for Transparent Voluntary Carbon Credit Trading

> **Nhóm tác giả:** Đặng Xuân Huy, Nguyễn Hoàng Đức, Nguyễn Bảo Phi, Ngô Văn Thắng  
> **Giảng viên hướng dẫn:** TS. Nguyễn Thị Hồng Khánh  
> **Đơn vị:** Khoa Công nghệ Thông tin – Trường Đại học Điện Lực (EPU)  
> **Mục tiêu công bố:** Hội nghị/Tạp chí chuyên ngành (Tạp chí KH&CN Năng lượng EPU hoặc Hội nghị Quốc tế Scopus) — **Dự kiến hoàn thành bản thảo: 02/2027**

---

## 1. CẤU TRÚC CHUẨN IMRaD & NỘI DUNG CHI TIẾT TỪNG MỤC

### Abstract (Tóm tắt — ~200–250 từ)
- **Bối cảnh:** Thị trường carbon tự nguyện (VCM) đối mặt với phân mảnh thanh khoản, chi phí trung gian OTC cao (15–30%) và rủi ro đếm trùng lặp (double counting).
- **Giải pháp:** Kiến trúc lai *Off-chain Multi-Agent System (MAS) + On-chain Atomic Batch Settlement* kết hợp ERC-1155 (tích hợp Buffer Pool Vault 10–20%), chữ ký EIP-712 không tốn gas, cơ chế Đấu giá kép định kỳ $k$-DA / `marginal` và phân bổ phần dư nguyên Hamilton `age_prorata`.
- **Kết quả nổi bật:** Triển khai thực nghiệm trên Polygon Amoy (Chain ID 80002), Batch 20 cặp lệnh tiết kiệm **52.2% gas** (136,793 gas/lệnh so với 286,145 gas/lệnh đơn lẻ); mô phỏng kinh tế học xác nhận tổn thất hiệu quả xã hội suy giảm khi quy mô thị trường tăng (`[TODO: điền số liệu chốt P3.4]`).

---

### I. Introduction (Đặt vấn đề)
1. Động lực từ mục tiêu Net Zero 2050 và lộ trình sàn giao dịch carbon Việt Nam (Nghị định 06/2022/NĐ-CP).
2. Ba nút thắt của hệ thống hiện hành:
   - Giao dịch OTC thiếu minh bạch giá và kiểm toán MRV.
   - Sàn AMM ($x \cdot y = k$) không phù hợp tài sản bán thay thế theo vintage/tiêu chuẩn.
   - Sổ lệnh hoàn toàn on-chain (Fully on-chain CLOB) gây nghẽn mạng và lãng phí phí gas khi đặt/hủy lệnh.
3. **Đóng góp chính (Contributions):**
   - C1: Kiến trúc lai tách biệt khớp lệnh ngoài chuỗi và thanh quyết toán nguyên tử on-chain T+0 với 7 chốt chặn bảo mật.
   - C2: Cơ chế đấu giá kép định kỳ số nguyên (`micro-USDC`, `tCO2e`), quy tắc giá thống nhất và phân bổ Hamilton theo tuổi lệnh `age_prorata`.
   - C3: Hệ thống DApp Web3 4 phân hệ tích hợp MRV/IPFS, Buffer Pool Vault và chứng nhận tiêu hủy ESG bất biến, kèm đánh giá thực nghiệm on-chain và mô phỏng lý thuyết trò chơi.

---

### II. Related Work & Theoretical Background (Tổng quan nghiên cứu & Cơ sở lý thuyết)
1. **Carbon Tokenization & Blockchain Registries:** So sánh ERC-20, ERC-721 và ERC-1155 (Toucan, KlimaDAO, Regen Network) $\to$ hạn chế của pool hóa quá mức làm mất tính minh bạch nguồn gốc vintage/buffer.
2. **Double Auction Theory:**
   - Chatterjee & Samuelson (1983) `[CS83]`: Cân bằng Bayes-Nash song phương ($m=1$), xác suất giao dịch tối đa $9/32$, hiệu quả $27/32$ tại $k=0.5$.
   - Rustichini, Satterthwaite & Williams (1994) `[RSW94]`: Hội tụ hiệu quả thị trường $O(1/m^2)$ dưới cơ chế $k$-DA đồng nhất.
3. **Hybrid Off-chain Matching / On-chain Settlement:** So sánh với mô hình orderbook hybrid (0x Protocol, dYdX v3) và bài toán phân bổ hàng hóa nguyên không chia lẻ.

---

### III. System Architecture & Protocol Design (Kiến trúc hệ thống & Thiết kế giao thức)
1. **Tổng quan 4 tầng kiến trúc** (Web3 DApp 4 Portals, Off-chain MAS Agents, On-chain Smart Contracts, Pinata IPFS).
2. **Quản lý vòng đời Tín chỉ (`CarbonCredit1155.sol`):**
   - Packed storage 3 slots (256-bit packing).
   - Cơ chế trích lập Quỹ dự phòng Buffer Pool Vault $10\%–20\%$ và hàm `compensateReversal`.
   - Đốt vĩnh viễn `retireCarbonCredit` (chống double counting).
3. **Cơ chế Khớp lệnh Đấu giá kép (`session_engine.py`):**
   - Chu kỳ Periodic Call Auction (Call / Freeze / Match / Settle) và GTC Rollover tối đa 3 phiên (`max_rollover = 2`).
   - Định giá `marginal` ($P^* = \lfloor(b_M + s_M)/2\rfloor$) với số học số nguyên `micro-USDC`.
   - Thuật toán phá hòa `age_prorata` + Hamilton Largest Remainder Method.
4. **Giao thức An toàn On-chain (`CarbonDoubleAuction.sol` v2.1):**
   - Chữ ký gasless EIP-712 và 7 chốt chặn bảo mật (chống Wash Trading, Replay, Overflow, Price Manipulation).
   - Batch Settlement với khối `try/catch` cô lập lỗi DoS và xác thực chủ sở hữu khi `cancelOrder`.
5. **Mô hình đe dọa bảo mật (STRIDE Threat Modeling):** Tổng hợp từ `docs/specs/THREAT_MODELING.md`.

---

### IV. Experimental Evaluation & Results (Đánh giá thực nghiệm)
1. **Môi trường thực nghiệm:**
   - Blockchain: Hardhat local EVM & Polygon Amoy Testnet (Chain ID 80002).
   - Off-chain Engine: Python 3.12 / FastAPI + SQLite WAL (`[TODO: ghi thông số CPU/RAM khi chạy Stress Test P3.4]`).
2. **Thí nghiệm 1 – Chi phí Gas & Hiệu quả Batch Settlement (Đ3.4):**
   - Bảng số liệu đo trên Polygon Amoy (v2.0 và v2.1): Mint (309,894 gas), Single Settle (286,145 gas), Batch 5 (-46.6%), Batch 10 (-50.3%), Batch 20 (136,793 gas/lệnh, **-52.2%**), Retire (66,365 gas).
   - `[TODO: Bổ sung số liệu v2.1 có sessionId & TradeSettlementFailed từ Đ3.4]`.
3. **Thí nghiệm 2 – Hiệu năng & Độ trễ Engine (NFR-01, NFR-03):**
   - `[TODO: Điền kết quả throughput (orders/s) và latency p50/p95/p99 từ scripts/benchmark_engine_load.py (P3.4)]`.
4. **Thí nghiệm 3 – Mô phỏng Lý thuyết Trò chơi & Deadweight Loss (P3.4):**
   - So sánh `marginal`, `kda` và `pair` tại $k=0.5$ và $k=1.0$ với $m \in \{2, 4, 8, 16, 32, 64\}$ + kiểm tra độ bền đa đơn vị.
   - `[TODO: Chèn biểu đồ log-log DWL và bảng độ dốc hồi quy với khoảng tin cậy 95% từ CSV thô đã tái kiểm chứng ở P3.4]`.

---

### V. Discussion & Limitations (Thảo luận & Giới hạn nghiên cứu)
- Giới hạn hội tụ mẫu hữu hạn ở $m \ge 32$ trong tìm kiếm cân bằng số.
- Đánh đổi giữa mô hình non-custodial (đặt lệnh không khóa tài sản) và nguy cơ hủy/rút allowance phút chót (giải quyết bằng `try/catch` batch + danh sách cảnh báo).
- Định hướng tương lai: Zero-Knowledge Sealed-Bid Auctions (`zk-SNARKs`) bảo vệ giá đặt nhạy cảm trong Call Phase và Commit-Reveal sổ lệnh chống Operator censorship.

---

### VI. Conclusion (Kết luận)
Tóm tắt các kết quả đạt được và khả năng triển khai thí điểm tại thị trường carbon tự nguyện Việt Nam.

---

## 2. DANH MỤC TÀI LIỆU THAM KHẢO KHỞI TẠO (BibTeX)

```bibtex
@article{chatterjee1983bargaining,
  title={Bargaining under incomplete information},
  author={Chatterjee, Kalyan and Samuelson, William},
  journal={Operations Research},
  volume={31},
  number={5},
  pages={835--851},
  year={1983},
  publisher={INFORMS}
}

@article{rustichini1994convergence,
  title={Convergence to efficiency in a simple market with incomplete information},
  author={Rustichini, Aldo and Satterthwaite, Mark A and Williams, Steven R},
  journal={Econometrica},
  volume={62},
  number={5},
  pages={1041--1063},
  year={1994}
}

@standard{ieee830,
  title={IEEE Recommended Practice for Software Requirements Specifications},
  organization={IEEE},
  number={IEEE Std 830-1998},
  year={1998}
}

@misc{eip712,
  title={EIP-712: Typed structured data hashing and signing},
  author={Remco Bloemen and Leonid Logvinov and Jacob Evans},
  year={2017},
  howpublished={\url{https://eips.ethereum.org/EIPS/eip-712}}
}

@misc{erc1155,
  title={ERC-1155: Multi Token Standard},
  author={Witek Radomski and Andrew Cooke and Philippe Castonguay and James Therien and Eric Binet and Ronan Sandford},
  year={2018},
  howpublished={\url{https://eips.ethereum.org/EIPS/eip-1155}}
}
```
