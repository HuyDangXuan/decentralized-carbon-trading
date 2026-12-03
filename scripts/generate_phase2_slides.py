#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Script tự động tạo tệp PowerPoint 20 slide Báo cáo Tiến độ Giai đoạn 2
từ đề cương docs/reports/SLIDE_BAO_CAO_GIAI_DOAN_2_OUTLINE.md và bộ wireframes.

Chạy:
    python scripts/generate_phase2_slides.py
"""
from __future__ import annotations

from pathlib import Path
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parents[1]
OUT_PATH = ROOT / "docs" / "reports" / "SLIDE_BAO_CAO_GIAI_DOAN_2.pptx"
WIREFRAMES_DIR = ROOT / "docs" / "wireframes"

BG_DARK = RGBColor(15, 23, 42)        # #0F172A Slate 900
CARD_BG = RGBColor(30, 41, 59)        # #1E293B Slate 800
ACCENT = RGBColor(16, 185, 129)       # #10B981 Emerald 500
ACCENT_SOFT = RGBColor(52, 211, 153)  # #34D399 Emerald 400
TEXT_MAIN = RGBColor(248, 250, 252)   # #F8FAFC
TEXT_MUTED = RGBColor(148, 163, 184)  # #94A3B8
BORDER_SUBTLE = RGBColor(51, 65, 85)  # #334155

SLIDES_DATA = [
    {
        "type": "cover",
        "section": "BÁO CÁO TIẾN ĐỘ NCKH SINH VIÊN – GIAI ĐOẠN 2 (11/2026)",
        "title": "Hệ thống Giao dịch Tín chỉ Carbon Minh bạch và Hiệu quả trên Nền tảng Blockchain",
        "bullets": [
            "Đơn vị: Khoa Công nghệ Thông tin – Trường Đại học Điện Lực (EPU)",
            "Giảng viên hướng dẫn: TS. Nguyễn Thị Hồng Khánh",
            "Chủ nhiệm đề tài: Đặng Xuân Huy (MSV: 23810310007) – Lead Architect",
            "Thành viên: Nguyễn Hoàng Đức (Smart Contract) · Nguyễn Bảo Phi (Matching Engine) · Ngô Văn Thắng (Web3 UI/UX)",
        ],
        "notes": "Kính thưa TS. Nguyễn Thị Hồng Khánh cùng toàn thể Hội đồng khoa học. Nhóm nghiên cứu sinh viên ĐH Điện Lực xin báo cáo kết quả Giai đoạn 2 của đề tài.",
    },
    {
        "section": "PHẦN 1 · BỐI CẢNH & KIẾN TRÚC HỆ THỐNG",
        "title": "Slide 2: Thực trạng Thị trường Carbon Tự nguyện (VCM) & Động lực",
        "bullets": [
            "Thanh khoản phân mảnh: Giao dịch OTC thiếu chuẩn giá thị trường thống nhất.",
            "Gian lận & Double Counting: Thiếu liên kết bất biến giữa hồ sơ MRV và tiêu hủy.",
            "Chi phí trung gian cao: 15% – 30% giá trị thất thoát qua môi giới truyền thống.",
            "Nghẽn phí Gas Blockchain: Sổ lệnh hoàn toàn on-chain tiêu tốn hàng triệu gas cho đặt/hủy lệnh.",
            "Giải pháp đề xuất: Kiến trúc Lai (Hybrid Off-chain MAS & On-chain Atomic Settlement).",
        ],
        "notes": "Nếu giao dịch OTC truyền thống thì thiếu minh bạch; nếu đưa toàn bộ sổ lệnh lên blockchain thì phí gas quá cao. Kiến trúc lai giải quyết triệt để nghịch lý này.",
    },
    {
        "section": "PHẦN 1 · BỐI CẢNH & KIẾN TRÚC HỆ THỐNG",
        "title": "Slide 3: Kiến trúc Tổng thể Lai (3-Tier Hybrid Architecture)",
        "bullets": [
            "Tầng Ứng dụng (Web3 DApp): Next.js 14, Wagmi v2, Viem, MetaMask EIP-6963.",
            "Tầng Động cơ Ngoài chuỗi (MAS Engine): FastAPI Gateway + k-DA & Hamilton age_prorata + Settlement Submitter Bot.",
            "Tầng Thanh toán On-chain (Polygon Amoy – ChainId 80002): CarbonDoubleAuction, CarbonCredit1155, MockUSDC, EvccFaucet.",
            "Nguyên lý cốt lõi: Tính toán kinh tế phức tạp để ngoài chuỗi (<100ms), xác thực chân lý & chuyển tài sản nguyên tử đặt trên chuỗi.",
        ],
        "notes": "Người dùng ký lệnh miễn phí gas ngoài chuỗi qua EIP-712. Động cơ MAS tính giá cân bằng tối ưu và chỉ gửi 1 batch giao dịch lên Polygon Amoy.",
    },
    {
        "section": "PHẦN 2 · ĐẶC TẢ YÊU CẦU & CHUẨN HÓA DỮ LIỆU",
        "title": "Slide 4: Đặc tả IEEE Std 830 & 4 Quyết định Kiến trúc (ADR-001)",
        "bullets": [
            "Cơ chế thị trường (D1): Đấu giá kép định kỳ (Periodic k-DA) chu kỳ 5 phút (demo) / 15 phút (prod).",
            "Chuẩn Token hóa (D2): ERC-1155 bán phần (1 token = 1 tCO2e, decimals = 0) hỗ trợ nhiều lô vintage.",
            "Chuẩn Ký lệnh (D3): Gasless EIP-712 với tiền tệ thanh toán MockUSDC (6 decimals, đơn vị micro-USDC).",
            "Hạ tầng Blockchain (D4): Polygon Amoy L2 với 15 Yêu cầu Chức năng (FR-01..FR-15) và NFR-01..NFR-11.",
        ],
        "notes": "Nhóm ban hành tài liệu SRS chuẩn IEEE 830 cùng ADR-001 làm chuẩn đối soát chung cho cả 3 phân hệ, tránh sai lệch đơn vị hoặc struct.",
    },
    {
        "section": "PHẦN 2 · ĐẶC TẢ YÊU CẦU & CHUẨN HÓA DỮ LIỆU",
        "title": "Slide 5: Chuẩn hóa ERC-1155, Packed Storage & Buffer Pool 15%",
        "bullets": [
            "Packed Storage Layout (3 Slots x 32 bytes) trong CarbonCredit1155.sol giúp tiết kiệm ~20,000 gas mỗi truy vấn lô.",
            "Quỹ Dự phòng Rủi ro (Buffer Pool Vault): Tự động trích 10% – 20% (mặc định 15%) khóa vào Vault chống rủi ro đảo ngược phát thải.",
            "Phân bổ khi đúc lô #101: 85% lưu hành cho Project Developer, 15% khóa bảo hiểm vào Buffer Pool Vault.",
            "Siêu dữ liệu IPFS tuân thủ docs/METADATA_SCHEMA.json (10/10 validation tests pass).",
        ],
        "notes": "Hợp đồng CarbonCredit1155 tự động trích lập 15% Buffer Pool ngay tại thời điểm Verifier ký đúc token, bảo vệ người mua trước rủi ro thiên tai.",
    },
    {
        "section": "PHẦN 2 · ĐẶC TẢ YÊU CẦU & CHUẨN HÓA DỮ LIỆU",
        "title": "Slide 6: Hệ thống Đa tác tử (MAS) & Vòng đời Lệnh GTC/IOC",
        "bullets": [
            "Gateway Agent (FastAPI): Tiếp nhận POST /api/v1/orders, kiểm tra chữ ký ecrecover & phát WebSocket Depth Chart.",
            "Auction Agent (session_engine.py): Quản lý vòng đời NEW -> ACTIVE -> PARTIALLY_FILLED / FILLED / ROLLED_OVER -> EXPIRED.",
            "Chính sách Rollover (H8): Lệnh GTC chuyển tiếp tối đa 3 phiên (max_rollover = 2), bảo lưu tuổi lệnh.",
            "Submitter Bot (settlement_submitter.py): Pre-flight check số dư/allowance + PoA middleware + gọi batchSettleTrades.",
        ],
        "notes": "Kiến trúc MAS tách biệt rõ trách nhiệm giữa thu thập lệnh, tính toán đấu giá số nguyên và tương tác blockchain an toàn.",
    },
    {
        "section": "PHẦN 2 · ĐẶC TẢ YÊU CẦU & CHUẨN HÓA DỮ LIỆU",
        "title": "Slide 7: Định tuyến Lệnh Không tốn Gas (EIP-712 Gasless Orders)",
        "bullets": [
            "Cấu trúc Order(orderId, trader, orderType, tokenId, amount, pricePerUnit, nonce, deadline).",
            "Domain Separator: name='EPU Carbon Double Auction', version='2.0', chainId=80002 (Polygon Amoy).",
            "Chống Blind Signing: Ví MetaMask hiển thị tường minh khối lượng tCO2e và giá micro-USDC trước khi ký.",
            "Chống Signature Malleability: Bắt buộc kiểm tra chữ ký s-thấp (low-s) theo chuẩn OpenZeppelin ECDSA.",
        ],
        "notes": "Người dùng có thể đặt và ký hàng chục lệnh mỗi ngày mà không tốn POL; phí gas chỉ phát sinh 1 lần khi batch khớp thành công.",
    },
    {
        "section": "PHẦN 3 · LÝ THUYẾT TRÒ CHƠI & THUẬT TOÁN ĐẤU GIÁ",
        "title": "Slide 8: Cơ chế Đấu giá Kép Đồng nhất (Uniform k-DA & Marginal)",
        "bullets": [
            "Sắp xếp lệnh Mua (Bid) giảm dần theo giá và lệnh Bán (Ask) tăng dần theo giá.",
            "Tìm vị trí cận biên M lớn nhất thỏa mãn b_M >= s_M để tối đa hóa thặng dư thương mại (Gains from Trade).",
            "Quy tắc giá chốt theo ADR-001 (H7): Chuẩn hóa tên kỹ thuật 'marginal', P* = floor((b_M + s_M) / 2) khi k = 0.5.",
            "Số học số nguyên 100% (micro-USDC & tCO2e), làm tròn half_even tránh sai số dấu phẩy động on-chain.",
        ],
        "notes": "Mọi cặp lệnh khớp trong phiên cùng thanh toán tại duy nhất mức giá cân bằng P*, tối đa hóa phúc lợi xã hội.",
    },
    {
        "section": "PHẦN 3 · LÝ THUYẾT TRÒ CHƠI & THUẬT TOÁN ĐẤU GIÁ",
        "title": "Slide 9: Phân tích Tổn thất Xã hội (DWL) & Định lý Hội tụ O(1/m²)",
        "bullets": [
            "Chuẩn hóa nguồn trích dẫn gốc Chatterjee & Samuelson (1983) [CS83] và Rustichini et al. (1994) [RSW94] (giải quyết H4).",
            "Khi quy mô thị trường m tăng, chiến lược khai giá lệch hội tụ về khai thật O(1/m) và DWL giảm bậc hai O(1/m²).",
            "Thí nghiệm C mở rộng tới m = 64 (k=1) & kiểm tra đa đơn vị: độ dốc marginal = -1.79 ± 0.05, kda = -2.25 ± 0.06, pair = -0.95 ± 0.02.",
            "Bộ kiểm chéo độc lập equilibrium_crosscheck.py xác nhận tính ổn định cân bằng xấp xỉ.",
        ],
        "notes": "Kết quả mô phỏng mở rộng đến 64 tác nhân tái hiện xu hướng hội tụ lý thuyết của Rustichini-Satterthwaite-Williams.",
    },
    {
        "section": "PHẦN 3 · LÝ THUYẾT TRÒ CHƠI & THUẬT TOÁN ĐẤU GIÁ",
        "title": "Slide 10: Phá hòa Cân bằng: Phương pháp Hamilton & age_prorata",
        "bullets": [
            "Giải quyết bài toán hàng hóa nguyên (Indivisibility): 1 token = 1 tCO2e, không chia lẻ thập phân.",
            "Ưu tiên theo nhóm tuổi lệnh (age từ rollover) kết hợp chia tỷ lệ Pro-rata trong cùng nhóm tuổi.",
            "Phân bổ phần nguyên floor(quota_i) và chia phần dư R theo Phương pháp Số dư Lớn nhất Hamilton + FIFO seq.",
            "Bảo toàn tổng khối lượng khớp chính xác 100% Q_pool và chống bot chèn lệnh giây cuối (Anti-Sniping).",
        ],
        "notes": "Thuật toán Hamilton age_prorata vừa bảo đảm tổng số nguyên khớp tuyệt đối vừa khuyến khích người tham gia đặt thanh khoản sớm.",
    },
    {
        "section": "PHẦN 4 · HỢP ĐỒNG THÔNG MINH & THỰC NGHIỆM BLOCKCHAIN",
        "title": "Slide 11: Thiết kế Smart Contract v2 & 7 Chốt chặn Bảo mật",
        "bullets": [
            "1. Xác thực chữ ký EIP-712 của cả Buyer và Seller (ECDSA.recover).",
            "2. Kiểm tra Deadline chưa hết hạn (block.timestamp <= deadline).",
            "3. Hợp thức cặp lệnh: cùng tokenId, đúng BID/ASK, khác ví (chống Wash Trading), matchAmount > 0.",
            "4. Biên độ giá: ask.pricePerUnit <= P* <= bid.pricePerUnit.",
            "5–7. Lũy kế filledAmount cả 2 phía, chưa hủy (!cancelledOrders), chống nộp trùng (!executedTrades[tradeHash]).",
        ],
        "notes": "Mô hình Zero Trust: dù bot off-chain gặp sự cố hay gửi nhầm, 7 chốt chặn on-chain vẫn bảo toàn tuyệt đối tài sản của người dùng.",
    },
    {
        "section": "PHẦN 4 · HỢP ĐỒNG THÔNG MINH & THỰC NGHIỆM BLOCKCHAIN",
        "title": "Slide 12: Thanh toán Nguyên tử T+0 & Batch Settlement Try-Catch",
        "bullets": [
            "Hoán đổi nguyên tử T+0: Chuyển MockUSDC (Buyer -> Seller) và ERC-1155 (Seller -> Buyer) trong cùng 1 transaction.",
            "Cách ly lỗi trong batchSettleTrades: dùng try this.executeSettlementExternal(trades[i]) catch { ... }.",
            "Chống tấn công DoS toàn lô: 1 lệnh thiếu số dư/allowance bị bỏ qua an toàn, các lệnh hợp lệ còn lại vẫn thanh toán.",
            "Mẫu Checks-Effects-Interactions + nonReentrant + Pausable bảo vệ toàn diện.",
        ],
        "notes": "Nhờ khối try/catch, một trader rút cạn USDC giữa chừng không thể làm hỏng giao dịch của toàn bộ 20 trader khác trong cùng batch.",
    },
    {
        "section": "PHẦN 4 · HỢP ĐỒNG THÔNG MINH & THỰC NGHIỆM BLOCKCHAIN",
        "title": "Slide 13: Kết quả Benchmark Gas Thực tế trên Polygon Amoy (Chain 80002)",
        "bullets": [
            "Mint lô tín chỉ (100k tCO2e): 309,894 gas (Tx: 0x700306...23c191).",
            "Settle 1 cặp lệnh đơn lẻ (Baseline): 286,145 gas (Tx: 0x96b795...fb82fe).",
            "Batch 5 cặp lệnh: 763,384 gas -> 152,677 gas/lệnh (Tiết kiệm 46.6% | Tx: 0x35df68...787187).",
            "Batch 10 cặp lệnh: 1,420,946 gas -> 142,095 gas/lệnh (Tiết kiệm 50.3% | Tx: 0xd49960...5c8b4).",
            "Batch 20 cặp lệnh: 2,735,854 gas -> 136,793 gas/lệnh (Tiết kiệm 52.2% | Tx: 0x5fc657...51e68).",
            "Tiêu hủy tín chỉ ESG (50 tCO2e): 66,365 gas (Tx: 0x007c64...4e128e).",
        ],
        "notes": "Số liệu benchmark thực tế trên Polygon Amoy chứng minh Batch 20 giúp tiết kiệm hơn 52% gas trên mỗi cặp lệnh.",
    },
    {
        "type": "image_grid",
        "section": "PHẦN 5 · GIAO DIỆN NGƯỜI DÙNG & TÍNH MINH BẠCH MRV",
        "title": "Slide 14: Thiết kế Web3 DApp 4 Phân hệ (Figma Wireframes)",
        "images": [
            ("1. Project Developer Portal", WIREFRAMES_DIR / "01-project-developer.png"),
            ("2. Verifier / VVB Portal", WIREFRAMES_DIR / "02-verifier-vvb.png"),
            ("3. Trading Floor Portal", WIREFRAMES_DIR / "03-trading-floor.png"),
            ("4. ESG Retirement Portal", WIREFRAMES_DIR / "04-esg-retirement.png"),
        ],
        "notes": "Bộ thiết kế Figma 4 phân hệ độ phân giải 2880x2000px bao phủ trọn vẹn vòng đời tín chỉ carbon từ tạo dự án đến tiêu hủy.",
    },
    {
        "type": "image_single",
        "section": "PHẦN 5 · GIAO DIỆN NGƯỜI DÙNG & TÍNH MINH BẠCH MRV",
        "title": "Slide 15: Sàn Giao dịch, Faucet Testnet & Depth Chart Real-time",
        "image": WIREFRAMES_DIR / "03-trading-floor.png",
        "bullets": [
            "Tích hợp MetaMask EIP-6963 trên Polygon Amoy + FaucetModal nhận 10,000 MockUSDC & 100 EVCC #101.",
            "Ký EIP-712 gasless gửi POST /api/v1/orders; DepthChart cập nhật WebSocket đạt 366–498 ms (<1s).",
            "20/20 tests Frontend PASS, TypeScript & Next.js production build 0 lỗi.",
        ],
        "notes": "Màn hình Trading Floor đã chạy thật kết nối Polygon Amoy và FastAPI, cập nhật biểu đồ độ sâu dưới 500ms.",
    },
    {
        "type": "image_single",
        "section": "PHẦN 5 · GIAO DIỆN NGƯỜI DÙNG & TÍNH MINH BẠCH MRV",
        "title": "Slide 16: Minh bạch MRV & Tiêu hủy Bù đắp ESG On-chain",
        "image": WIREFRAMES_DIR / "04-esg-retirement.png",
        "bullets": [
            "Hồ sơ MRV đóng gói chuẩn JSON Schema v2, gắn mã băm SHA-256 và IPFS CID bất biến trên CarbonCredit1155.",
            "Hàm retireCarbonCredit đốt vĩnh viễn token (không thể hoàn tác hay bán lại), tăng totalRetired.",
            "Xuất Giấy chứng nhận ESG điện tử kèm mã QR tra cứu giao dịch trực tiếp trên PolygonScan.",
        ],
        "notes": "Cơ chế đốt vĩnh viễn kết hợp mã băm MRV giúp triệt tiêu nguy cơ rửa xanh (Greenwashing) và bán trùng lặp tín chỉ.",
    },
    {
        "section": "PHẦN 6 · AN TOÀN BẢO MẬT & KIỂM THỬ THỰC NGHIỆM",
        "title": "Slide 17: Mô hình Đe dọa Bảo mật (Threat Modeling STRIDE)",
        "bullets": [
            "Operator Front-running: Chặn sửa giá/khối lượng bằng chữ ký EIP-712 + dải giá hợp lệ; đề xuất Commit-Reveal sổ lệnh.",
            "MEV Searcher Arbitrage: Khóa quyền nộp batch qua SETTLEMENT_OPERATOR_ROLE + try/catch cách ly DoS.",
            "Rò rỉ khóa Ví Bot: Ví Operator không có quyền rút tiền quỹ người dùng; đề xuất tách riêng khỏi ví Deployer.",
            "Spam lệnh GTC tích tuổi: Giới hạn rollover tối đa 3 phiên, khối lượng tối thiểu và dải giá Oracle.",
            "Đã phát hiện lỗi cancelOrder thiếu kiểm tra chủ sở hữu & tradeHash thiếu sessionId để vá ở GĐ3 v2.1.",
        ],
        "notes": "Tài liệu Threat Modeling không chỉ nêu giải pháp phòng thủ hiện có mà còn chỉ rõ các lỗ hổng cần vá tiếp ở Giai đoạn 3.",
    },
    {
        "section": "PHẦN 6 · AN TOÀN BẢO MẬT & KIỂM THỬ THỰC NGHIỆM",
        "title": "Slide 18: Kết quả Kiểm thử Liên thông & Giao dịch Thật trên Amoy",
        "bullets": [
            "Kiểm thử tự động đạt PASS 100%: 17 Hardhat + 102 Matching Engine + 10 Metadata Schema + 20 Frontend = 149 tests.",
            "Giao dịch batchSettleTrades đầu tiên trên Polygon Amoy (17/11/2026):",
            "  • TxHash: 0x9619ff0b986145c8c2c2ce7e49c49f4fe639fbf2faa42b2a88d64a050bca75b8",
            "  • Gas: 275,741 | Status: SUCCESS | Event TradeSettled: Buyer +5 EVCC, Seller +50 USDC.",
            "Khắc phục triệt để lỗi PoA extraData trên Web3.py và hoàn thiện script E2E test_e2e_integration.py.",
        ],
        "notes": "Ngày 17/11/2026 bot Submitter đã nộp thành công giao dịch settlement thật lên Polygon Amoy với biến động số dư chính xác 100%.",
    },
    {
        "section": "PHẦN 7 · KẾ HOẠCH GIAI ĐOẠN 3 & TỔNG KẾT",
        "title": "Slide 19: Lộ trình Giai đoạn 3 (12/2026 – 04/2027) & Bài báo Khoa học",
        "bullets": [
            "Sprint 3.1 (12/2026): Vá Contract v2.1 (cancelOrder auth, sessionId tradeHash), SQLite Persistence, Oracle API & đủ 4 Cổng DApp.",
            "Sprint 3.2 (01/2027): Stress Test >= 1,000 orders/s (NFR-01/03), chốt bộ CSV Thí nghiệm C & thử nghiệm dữ liệu dự án VN.",
            "Sprint 3.3 (02/2027): Hoàn thiện bản thảo bài báo khoa học chuẩn IMRaD + đánh giá mở rộng Commit-Reveal / ZK.",
            "Sprint 3.4 (03–04/2027): Báo cáo Nghiệm thu Đề tài NCKH Sinh viên Cấp Trường tại ĐH Điện Lực.",
        ],
        "notes": "Bước sang Giai đoạn 3, nhóm tập trung hoàn thiện đủ 4 cổng DApp, nâng cấp độ bền vững hệ thống và hoàn thành bài báo khoa học.",
    },
    {
        "type": "cover",
        "section": "PHẦN 7 · TỔNG KẾT & THẢO LUẬN",
        "title": "Trân trọng Cảm ơn TS. Nguyễn Thị Hồng Khánh & Hội đồng Khoa học",
        "bullets": [
            "Đóng góp Lý thuyết: Kiểm chứng thực nghiệm cơ chế k-DA giảm tổn thất xã hội O(1/m²) & phân bổ Hamilton age_prorata.",
            "Đóng góp Kỹ thuật: Kiến trúc lai Off-chain MAS + On-chain Batch Settlement tiết kiệm >52% gas trên Polygon Amoy.",
            "Đóng góp Ứng dụng: Hệ thống Web3 DApp EIP-712 gasless sẵn sàng thử nghiệm thị trường carbon tự nguyện Việt Nam.",
            "Repository: github.com/HuyDangXuan/decentralized-carbon-trading · Mời Hội đồng đặt câu hỏi (Q&A).",
        ],
        "notes": "Nhóm nghiên cứu xin trân trọng cảm ơn cô và Hội đồng đã lắng nghe, rất mong nhận được góp ý quý báu để hoàn thiện Giai đoạn 3.",
    },
]


def _style_background(slide) -> None:
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = BG_DARK

    bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.08))
    bar.fill.solid()
    bar.fill.fore_color.rgb = ACCENT
    bar.line.fill.background()


def _add_footer(slide, page_num: int) -> None:
    tb = slide.shapes.add_textbox(Inches(0.6), Inches(7.05), Inches(12.1), Inches(0.35))
    tf = tb.text_frame
    p = tf.paragraphs[0]
    p.text = f"EPU CarbonChain · NCKH Sinh viên 2026–2027  |  Slide {page_num}/20"
    p.font.size = Pt(11)
    p.font.color.rgb = TEXT_MUTED
    p.alignment = PP_ALIGN.RIGHT


def _add_header(slide, section: str, title: str) -> None:
    sec_box = slide.shapes.add_textbox(Inches(0.6), Inches(0.28), Inches(12.1), Inches(0.35))
    p_sec = sec_box.text_frame.paragraphs[0]
    p_sec.text = section
    p_sec.font.size = Pt(12)
    p_sec.font.bold = True
    p_sec.font.color.rgb = ACCENT_SOFT

    title_box = slide.shapes.add_textbox(Inches(0.6), Inches(0.6), Inches(12.1), Inches(0.75))
    tf = title_box.text_frame
    tf.word_wrap = True
    p_t = tf.paragraphs[0]
    p_t.text = title
    p_t.font.size = Pt(24)
    p_t.font.bold = True
    p_t.font.color.rgb = TEXT_MAIN


def _add_bullets_card(slide, left: float, top: float, width: float, height: float, bullets: list[str], font_size: int = 16) -> None:
    card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    card.fill.solid()
    card.fill.fore_color.rgb = CARD_BG
    card.line.color.rgb = BORDER_SUBTLE
    card.line.width = Pt(1)

    tb = slide.shapes.add_textbox(Inches(left + 0.3), Inches(top + 0.25), Inches(width - 0.6), Inches(height - 0.5))
    tf = tb.text_frame
    tf.word_wrap = True
    for idx, line in enumerate(bullets):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        prefix = "" if line.startswith("  ") else "• "
        p.text = f"{prefix}{line}"
        p.font.size = Pt(font_size)
        p.font.color.rgb = TEXT_MAIN
        p.space_after = Pt(12)


def build_presentation() -> Path:
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    for idx, spec in enumerate(SLIDES_DATA, start=1):
        slide = prs.slides.add_slide(blank)
        _style_background(slide)
        slide_type = spec.get("type", "bullets")

        if slide_type == "cover":
            sec_box = slide.shapes.add_textbox(Inches(0.8), Inches(1.0), Inches(11.7), Inches(0.45))
            p_sec = sec_box.text_frame.paragraphs[0]
            p_sec.text = spec["section"]
            p_sec.font.size = Pt(14)
            p_sec.font.bold = True
            p_sec.font.color.rgb = ACCENT_SOFT

            t_box = slide.shapes.add_textbox(Inches(0.8), Inches(1.5), Inches(11.7), Inches(1.6))
            tf = t_box.text_frame
            tf.word_wrap = True
            p_t = tf.paragraphs[0]
            p_t.text = spec["title"]
            p_t.font.size = Pt(32)
            p_t.font.bold = True
            p_t.font.color.rgb = TEXT_MAIN

            _add_bullets_card(slide, 0.8, 3.3, 11.7, 3.3, spec["bullets"], font_size=16)

        elif slide_type == "image_grid":
            _add_header(slide, spec["section"], spec["title"])
            positions = [(0.6, 1.45), (6.75, 1.45), (0.6, 4.25), (6.75, 4.25)]
            for (label, img_path), (x, y) in zip(spec["images"], positions):
                lbl = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(5.9), Inches(0.3))
                p = lbl.text_frame.paragraphs[0]
                p.text = label
                p.font.size = Pt(13)
                p.font.bold = True
                p.font.color.rgb = ACCENT_SOFT
                if img_path.exists():
                    slide.shapes.add_picture(str(img_path), Inches(x), Inches(y + 0.32), height=Inches(2.35))

        elif slide_type == "image_single":
            _add_header(slide, spec["section"], spec["title"])
            img_path = spec["image"]
            if img_path.exists():
                slide.shapes.add_picture(str(img_path), Inches(0.6), Inches(1.55), width=Inches(6.8))
            _add_bullets_card(slide, 7.65, 1.55, 5.05, 5.1, spec["bullets"], font_size=15)

        else:
            _add_header(slide, spec["section"], spec["title"])
            _add_bullets_card(slide, 0.6, 1.5, 12.1, 5.25, spec["bullets"], font_size=17)

        _add_footer(slide, idx)
        if spec.get("notes"):
            slide.notes_slide.notes_text_frame.text = spec["notes"]

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    prs.save(str(OUT_PATH))
    return OUT_PATH


if __name__ == "__main__":
    output = build_presentation()
    print(f"Generated 20 slides at: {output}")
