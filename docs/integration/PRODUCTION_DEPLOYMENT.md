# 🌐 TRIỂN KHAI PRODUCTION HỆ THỐNG CARBONCHAIN (VERCEL + LINUX BACKEND)
## HƯỚNG DẪN VẬN HÀNH, BIẾN MÔI TRƯỜNG & LIÊN THÔNG END-TO-END

- **Ngày triển khai lần đầu:** 03/12/2026
- **Người thực hiện:** Đặng Xuân Huy (*Lead Architect*)
- **Trạng thái xác minh:** 🟢 **HOẠT ĐỘNG TRỰC TUYẾN (VERIFIED 200 OK)**

---

## 1. DANH BẠ ĐỊA CHỈ PRODUCTION ĐANG VẬN HÀNH

| Thành phần | Nền tảng lưu trữ | Đường dẫn / Endpoint chính thức | Trạng thái |
| :--- | :--- | :--- | :---: |
| **Web3 DApp Frontend** | **Vercel** (`Root Directory: frontend`) | `https://decentralized-carbon-trading.vercel.app` | 🟢 **200 OK** |
| **Matching Engine REST API** | **Linux Sandbox (`instabox-sentinel`)** (`systemd: carbonchain-engine`) | `https://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech` | 🟢 **200 OK** |
| **Matching Engine WebSocket** | **Linux Sandbox (`instabox-port: 8000`)** | `wss://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech/ws/orderbook/{tokenId}` | 🟢 **Connected** |
| **Vercel Proxy Rewrite** | **Next.js `rewrites()`** | `https://decentralized-carbon-trading.vercel.app/matching/api/v1/*` | 🟢 **200 OK** |
| **Smart Contracts (v2.0)** | **Polygon Amoy Testnet (`Chain ID: 80002`)** | Xem chi tiết tại [`DEPLOYED_ADDRESSES.md`](DEPLOYED_ADDRESSES.md) | 🟢 **Verified** |

---

## 2. KIẾN TRÚC ĐẤU NỐI PRODUCTION

```text
  [Người dùng / MetaMask (EIP-6963)]
                 │
                 ├──► Ký giao dịch On-chain (Faucet / Approve / Retire) ──► Polygon Amoy RPC (80002)
                 │
                 ├──► HTTPS REST (/matching/api/v1/*)
                 │          │
                 │          ▼
                 │    [Vercel Next.js DApp] ──(Next.js rewrite MATCHING_API_URL)──┐
                 │                                                                 ▼
                 └──► WSS (/ws/orderbook/{tokenId}) ──────────────────────► [Linux VM: uvicorn :8000]
                                                                              (carbonchain-engine.service)
```

> **Lưu ý kiến trúc:** Vercel Serverless không hỗ trợ WebSocket server dài hạn và bộ nhớ phiên/SQLite cục bộ, vì vậy **chỉ deploy thư mục `frontend/` lên Vercel**; tầng **Matching Engine (`system_agents/matching_engine/api_service.py`)** chạy độc lập trên máy chủ Linux và expose qua HTTPS/WSS.

---

## 3. CẤU HÌNH FRONTEND TRÊN VERCEL

- **Project Name:** `decentralized-carbon-trading`
- **Root Directory:** `frontend` *(bắt buộc chọn riêng `frontend`, không import multi-service ở thư mục gốc)*
- **Branch Production:** `main` (tự động deploy khi có commit mới hợp lệ lên `main`)
- **Environment Variables (Type: `Config` — Production):**

```env
NEXT_PUBLIC_AMOY_RPC_URL=https://polygon-amoy.gateway.tenderly.co
NEXT_PUBLIC_CARBON_CREDIT_ADDRESS=0x851978601b47a61B8aF3bcC1707B689Fbc977697
NEXT_PUBLIC_CARBON_AUCTION_ADDRESS=0x6Ee8284848Cf08527175a321fF4B5C5b7e61c46f
NEXT_PUBLIC_MOCK_USDC_ADDRESS=0xe35681b0882d533458d22B344268642136ebD813
NEXT_PUBLIC_AMOY_EVCC_FAUCET_ADDRESS=0xcD5D000E52Ab50EbDC57Ea3356fC0A172d55F7ED

MATCHING_API_URL=https://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech
NEXT_PUBLIC_MATCHING_WS_URL=wss://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech
```

> **Quan trọng:** Trong `frontend/next.config.js`, cấu hình `rewrites()` đọc biến `MATCHING_API_URL`. Mỗi khi thay đổi địa chỉ backend hoặc nâng cấp địa chỉ hợp đồng (`CarbonDoubleAuction` v2.1 ở Sprint 3.1), bắt buộc phải bấm **Redeploy** trên Vercel để áp dụng.

---

## 4. CẤU HÌNH BACKEND TRÊN MÁY CHỦ LINUX

### 4.1 Môi trường & Dịch vụ `systemd`
- **Thư mục mã nguồn:** `/data/home/decentralized-carbon-trading`
- **Python Virtualenv:** `/data/home/decentralized-carbon-trading/.venv` (`fastapi`, `uvicorn`, `eth-account`, `web3`)
- **File cấu hình dịch vụ:** `/etc/systemd/system/carbonchain-engine.service`

```ini
[Unit]
Description=CarbonChain Matching Engine API (FastAPI + WebSocket)
After=network.target

[Service]
Type=simple
User=user
WorkingDirectory=/data/home/decentralized-carbon-trading
Environment="AUCTION_CONTRACT_ADDRESS=0x6Ee8284848Cf08527175a321fF4B5C5b7e61c46f"
ExecStart=/data/home/decentralized-carbon-trading/.venv/bin/python -m uvicorn --app-dir system_agents/matching_engine api_service:app --host 0.0.0.0 --port 8000
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

### 4.2 Cổng công khai (`instabox-port`)
- Cổng `8000` được mở công khai bằng lệnh `instabox-port publish 8000`, tạo endpoint HTTPS/WSS tại `https://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech`.
- URL công khai hoạt động liên tục trong thời gian máy chủ sandbox đang chạy.

---

## 5. SỔ TAY VẬN HÀNH & CẬP NHẬT KHI CÓ CODE MỚI (RUNBOOK)

### 5.1 Kiểm tra sức khỏe hệ thống
```bash
# Kiểm tra REST qua proxy Vercel
curl -sS https://decentralized-carbon-trading.vercel.app/matching/api/v1/sessions/current?token_id=101

# Kiểm tra trực tiếp Backend Linux
curl -sS https://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech/api/v1/orderbook/101
```

### 5.2 Quy trình cập nhật Backend khi có PR mới vào `main`
```bash
cd /data/home/decentralized-carbon-trading
git pull origin main
source .venv/bin/activate
pip install -r system_agents/matching_engine/requirements.txt
sudo systemctl restart carbonchain-engine
sudo systemctl status carbonchain-engine --no-pager
```

### 5.3 Theo dõi log trực tiếp khi Demo / Kiểm thử
```bash
sudo journalctl -u carbonchain-engine -f
```

### 5.4 Bảo mật khi đưa vào vận hành chính thức (Sprint 3.1)
1. **Không commit bất kỳ token SSH, private key hoặc `.env` nào lên Git.**
2. Bổ sung biến `MATCHING_API_KEY` trong `carbonchain-engine.service` trước khi tổ chức Demo công khai để khóa các endpoint quản trị (`POST /api/v1/sessions/run`, `GET /api/v1/sessions/{id}/trades`, `POST /api/v1/settlements/confirm`).
3. Khi Đức triển khai `CarbonDoubleAuction` v2.1 (mốc 07/12/2026), cập nhật `AUCTION_CONTRACT_ADDRESS` trên Linux service và `NEXT_PUBLIC_CARBON_AUCTION_ADDRESS` trên Vercel rồi khởi động lại cả hai đầu.

---
*Cập nhật lần cuối: 03/12/2026 bởi Đặng Xuân Huy (Lead Architect).*
