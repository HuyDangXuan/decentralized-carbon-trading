# 🌐 TRIỂN KHAI PRODUCTION HỆ THỐNG CARBONCHAIN (VERCEL + LINUX BACKEND)
## HƯỚNG DẪN VẬN HÀNH, BIẾN MÔI TRƯỜNG & LIÊN THÔNG END-TO-END (V2.1)

- **Ngày triển khai lần đầu:** 03/12/2026
- **Cập nhật v2.1 & Settlement Daemon:** 05/12/2026
- **Người thực hiện:** Đặng Xuân Huy (*Lead Architect*)
- **Trạng thái xác minh:** 🟢 **HOẠT ĐỘNG TRỰC TUYẾN (VERIFIED 200 OK)**

---

## 1. DANH BẠ ĐỊA CHỈ PRODUCTION ĐANG VẬN HÀNH

| Thành phần | Nền tảng lưu trữ | Đường dẫn / Endpoint chính thức | Trạng thái |
| :--- | :--- | :--- | :---: |
| **Web3 DApp Frontend (4 Portals)** | **Vercel** (`Root Directory: frontend`) | `https://decentralized-carbon-trading.vercel.app` | 🟢 **200 OK** |
| **Matching Engine REST API** | **Linux Sandbox (`instabox-sentinel`)** (`systemd: carbonchain-engine`) | `https://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech` | 🟢 **200 OK** |
| **Matching Engine WebSocket** | **Linux Sandbox (`instabox-port: 8000`)** | `wss://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech/ws/orderbook/{tokenId}` | 🟢 **Connected** |
| **Settlement Bot Daemon (`--watch`)** | **Linux Sandbox** (`systemd: carbonchain-settlement`) | Polling `http://127.0.0.1:8000` → Polygon Amoy `0x45A7...5e56` | 🟢 **Ready** |
| **Vercel Proxy Rewrite** | **Next.js `rewrites()`** | `https://decentralized-carbon-trading.vercel.app/matching/api/v1/*` | 🟢 **200 OK** |
| **Smart Contracts (v2.1)** | **Polygon Amoy Testnet (`Chain ID: 80002`)** | Xem chi tiết tại [`DEPLOYED_ADDRESSES.md`](DEPLOYED_ADDRESSES.md) | 🟢 **Verified** |

---

## 2. KIẾN TRÚC ĐẤU NỐI PRODUCTION

```text
  [Người dùng / MetaMask (EIP-6963, RPC PublicNode)]
                 │
                 ├──► Ký giao dịch On-chain (Faucet / Approve / Mint / Retire / Hard Cancel) ──► Polygon Amoy (80002)
                 │
                 ├──► HTTPS REST (/matching/api/v1/*)
                 │          │
                 │          ▼
                 │    [Vercel Next.js DApp] ──(Next.js rewrite MATCHING_API_URL)──┐
                 │          │                                                      ▼
                 │          └──► /api/ipfs/pin ──► Pinata IPFS            [Linux VM: uvicorn :8000]
                 │                                                        (carbonchain-engine.service)
                 └──► WSS (/ws/orderbook/{tokenId}) ──────────────────────►  SQLite WAL + Auto Scheduler + Oracle ±20%
                                                                                   │
                                                                                   ▼ polling /sessions/{id}/trades
                                                                          [carbonchain-settlement.service]
                                                                          (settlement_submitter.py --watch)
                                                                                   │ batchSettleTrades(sessionId, trades)
                                                                                   ▼
                                                                          [CarbonDoubleAuction v2.1: 0x45A7...5e56]
```

> **Lưu ý kiến trúc:** Vercel Serverless không hỗ trợ WebSocket server dài hạn và SQLite cục bộ, vì vậy **chỉ deploy thư mục `frontend/` lên Vercel**; tầng **Matching Engine (`api_service.py`)** và **Settlement Bot (`settlement_submitter.py --watch`)** chạy thường trực bằng `systemd` trên máy chủ Linux.

---

## 3. CẤU HÌNH FRONTEND TRÊN VERCEL

- **Project Name:** `decentralized-carbon-trading`
- **Root Directory:** `frontend` *(bắt buộc chọn riêng `frontend`, không import multi-service ở thư mục gốc)*
- **Branch Production:** `main` (tự động deploy khi có commit mới hợp lệ lên `main`)
- **Environment Variables (Production):**

```env
NEXT_PUBLIC_AMOY_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com
NEXT_PUBLIC_CARBON_CREDIT_ADDRESS=0x851978601b47a61B8aF3bcC1707B689Fbc977697
NEXT_PUBLIC_CARBON_AUCTION_ADDRESS=0x45A7A90b137db756B5d9a3F9425754CcF15f5e56
NEXT_PUBLIC_MOCK_USDC_ADDRESS=0xe35681b0882d533458d22B344268642136ebD813
NEXT_PUBLIC_AMOY_EVCC_FAUCET_ADDRESS=0xcD5D000E52Ab50EbDC57Ea3356fC0A172d55F7ED

MATCHING_API_URL=https://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech
NEXT_PUBLIC_MATCHING_WS_URL=wss://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech

# Server-only secret (không có tiền tố NEXT_PUBLIC_) dùng cho /api/ipfs/pin ở Portal 1
PINATA_JWT=<pinata-jwt-secret>
```

> **Quan trọng:**
> 1. Phải xóa biến `NEXT_PUBLIC_AMOY_AUCTION_ADDRESS` cũ (nếu từng tạo) và đảm bảo `NEXT_PUBLIC_CARBON_AUCTION_ADDRESS=0x45A7A90b137db756B5d9a3F9425754CcF15f5e56` (v2.1).
> 2. Mỗi khi thay đổi biến môi trường trên Vercel, bắt buộc bấm **Redeploy** để `rewrites()` và bundle client áp dụng cấu hình mới.

---

## 4. CẤU HÌNH BACKEND TRÊN MÁY CHỦ LINUX

### 4.1 Tệp bí mật môi trường (`/etc/carbonchain/secrets.env`)
Không ghi khóa bí mật trực tiếp vào file `.service` hay git. Tạo file riêng chỉ cho `root`/`user` đọc:

```bash
sudo mkdir -p /etc/carbonchain /var/lib/carbonchain
sudo chown user:user /var/lib/carbonchain
sudo tee /etc/carbonchain/secrets.env > /dev/null <<'EOF'
MATCHING_API_KEY=<generate-strong-random-key-32-chars>
SETTLEMENT_OPERATOR_PRIVATE_KEY=<0x-operator-private-key-has-SETTLEMENT_OPERATOR_ROLE>
EOF
sudo chown user:user /etc/carbonchain/secrets.env
sudo chmod 600 /etc/carbonchain/secrets.env
```

### 4.2 Dịch vụ Matching Engine (`/etc/systemd/system/carbonchain-engine.service`)
- **Thư mục mã nguồn:** `/data/home/decentralized-carbon-trading`
- **Python Virtualenv:** `/data/home/decentralized-carbon-trading/.venv` (cài đủ `system_agents/matching_engine/requirements.txt` gồm cả **`coincurve`** để tăng tốc xác minh EIP-712)

```ini
[Unit]
Description=CarbonChain Matching Engine API (FastAPI + WebSocket + SQLite WAL + Auto Scheduler)
After=network.target

[Service]
Type=simple
User=user
WorkingDirectory=/data/home/decentralized-carbon-trading
EnvironmentFile=/etc/carbonchain/secrets.env
Environment="AUCTION_CONTRACT_ADDRESS=0x45A7A90b137db756B5d9a3F9425754CcF15f5e56"
Environment="ENGINE_DB_PATH=/var/lib/carbonchain/matching_engine.sqlite3"
Environment="AUTO_SCHEDULER_ENABLED=true"
Environment="SESSION_CYCLE_SECONDS=300"
Environment="ORACLE_CHECK_ENABLED=true"
Environment="WEB3_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com"
ExecStart=/data/home/decentralized-carbon-trading/.venv/bin/python -m uvicorn --app-dir system_agents/matching_engine api_service:app --host 0.0.0.0 --port 8000
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

### 4.3 Dịch vụ Settlement Bot Daemon (`/etc/systemd/system/carbonchain-settlement.service`)
Chạy thường trực `settlement_submitter.py --watch` để tự động gom các trade ở trạng thái `pending` sau mỗi phiên và gửi `batchSettleTrades(sessionId, trades)` lên hợp đồng v2.1:

```ini
[Unit]
Description=CarbonChain Settlement Submitter Daemon (v2.1 --watch)
After=network.target carbonchain-engine.service
Wants=carbonchain-engine.service

[Service]
Type=simple
User=user
WorkingDirectory=/data/home/decentralized-carbon-trading
EnvironmentFile=/etc/carbonchain/secrets.env
Environment="AUCTION_CONTRACT_ADDRESS=0x45A7A90b137db756B5d9a3F9425754CcF15f5e56"
Environment="AMOY_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com"
ExecStart=/data/home/decentralized-carbon-trading/.venv/bin/python system_agents/matching_engine/settlement_submitter.py --api-url http://127.0.0.1:8000 --watch --interval 15
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

### 4.4 Cổng công khai (`instabox-port`)
- Cổng `8000` được mở công khai bằng lệnh `instabox-port publish 8000`, tạo endpoint HTTPS/WSS tại `https://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech`.

---

## 5. SỔ TAY VẬN HÀNH & CẬP NHẬT KHI CÓ CODE MỚI (RUNBOOK)

### 5.1 Kiểm tra sức khỏe hệ thống
```bash
# Kiểm tra REST qua proxy Vercel (phiên tự động + dải giá Oracle)
curl -sS https://decentralized-carbon-trading.vercel.app/matching/api/v1/sessions/current?token_id=101
curl -sS https://decentralized-carbon-trading.vercel.app/matching/api/v1/oracle/corridor/101

# Kiểm tra trực tiếp Backend Linux
curl -sS https://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech/api/v1/orderbook/101
```

### 5.2 Quy trình cập nhật Backend & Bot khi có PR mới vào `main`
```bash
cd /data/home/decentralized-carbon-trading
git pull origin main
source .venv/bin/activate
pip install -r system_agents/matching_engine/requirements.txt
sudo systemctl daemon-reload
sudo systemctl enable --now carbonchain-engine carbonchain-settlement
sudo systemctl restart carbonchain-engine carbonchain-settlement
sudo systemctl status carbonchain-engine carbonchain-settlement --no-pager
```

### 5.3 Theo dõi log trực tiếp khi Demo / Kiểm thử
```bash
# Log Matching Engine
sudo journalctl -u carbonchain-engine -f

# Log Settlement Bot
sudo journalctl -u carbonchain-settlement -f
```

### 5.4 Lưu ý RPC cho người kiểm thử trên MetaMask
- RPC mặc định từ Chainlist (`polygon-amoy.drpc.org`) thường xuyên trả lỗi `Internal JSON-RPC error` khi gọi Faucet/Approve/Retire trên MetaMask.
- Khuyến nghị người dùng bấm nút **"Cài RPC Amoy (PublicNode)"** trong menu ví trên Header DApp (hoặc tự đổi RPC mạng Polygon Amoy trong MetaMask sang `https://polygon-amoy-bor-rpc.publicnode.com`).

### 5.5 Bảo mật vận hành
1. **Không commit bất kỳ token SSH, private key, `PINATA_JWT` hay file `.env` nào lên Git.**
2. Luôn bật `MATCHING_API_KEY` trong `/etc/carbonchain/secrets.env` để khóa các endpoint quản trị (`POST /api/v1/sessions/run`, `GET /api/v1/sessions/{id}/trades`, `POST /api/v1/settlements/confirm`, `POST /api/v1/settlements/fail`).
3. Chỉ nạp lượng POL tối thiểu cần thiết vào ví Operator (`0xa4b198e0f6EB111F6B1dcc1c898C024222240EDE`). Nếu nghi lộ khóa, Admin (`0x5D6d...`) lập tức gọi `revokeRole(SETTLEMENT_OPERATOR_ROLE, operator)` trên hợp đồng `0x45A7...5e56`.

---
*Cập nhật lần cuối: 05/12/2026 bởi Đặng Xuân Huy (Lead Architect).*
