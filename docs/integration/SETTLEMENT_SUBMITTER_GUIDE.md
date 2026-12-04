# Hướng dẫn chạy Bot Settlement Submitter (Task P.1, nâng cấp v2.1 ở P3.3)

Bot đưa kết quả khớp lệnh của một phiên từ Matching Engine lên `CarbonDoubleAuction.batchSettleTrades(sessionId, trades)` (hợp đồng v2.1) trên Polygon Amoy. Mã nguồn: `system_agents/matching_engine/settlement_submitter.py`.

## Luồng

```
Trader --POST /orders (EIP-712)--> API (api_service.py) --run_session--> MatchResult[]
Bot  --GET /sessions/{id}/trades--> hai lệnh đã ký + khối lượng + giá  (cần X-API-Key nếu API đặt admin_key)
Bot  --kiểm tra trước (đọc chain)--> batchSettleTrades(sessionId, trades) (ví Operator ký, mỗi batch một phiên)
Bot  --event TradeSettled--> POST /settlements/confirm --> engine ghi settled_amount, match = settled (+ tx_hash)
Bot  --event TradeSettlementFailed--> POST /settlements/fail --> match = failed (+ lý do đã giải mã, tx_hash)
```

Trạng thái mỗi trade trong báo cáo của bot:

| Trạng thái | Ý nghĩa |
| --- | --- |
| `SETTLED` | Có event `TradeSettled` trên chuỗi |
| `SKIPPED` | Không gửi: payload sai hoặc kiểm tra trước thất bại (hết hạn, đã hủy on-chain, nonce thấp hơn, `tradeHash` đã dùng, vượt khối lượng đã ký, chữ ký không khớp, bên mua thiếu số dư hoặc allowance, bên bán thiếu tín chỉ hoặc chưa `setApprovalForAll`, bên mua có mã) |
| `FAILED` | Biết chắc trade không được thanh toán: có event `TradeSettlementFailed` (lý do là custom error được giải mã, vd `ERC20InsufficientAllowance(...)`), hoặc giao dịch bị revert. Bot báo engine qua `POST /api/v1/settlements/fail` |
| `UNKNOWN` | Đã gửi giao dịch nhưng không xác định được kết quả (hết giờ chờ biên nhận, lỗi mạng sau khi gửi, event không khớp: mỗi trade phải có đúng một `TradeSettled` hoặc một `TradeSettlementFailed` đúng index). Giao dịch có thể vẫn được đào: dùng `--recover-tx` bên dưới, không chạy lại phiên |

Các trade đã `SETTLED` ở batch trước luôn được báo cho engine, kể cả khi batch sau gặp lỗi.

Giao dịch `batchSettleTrades` vẫn thành công khi có trade lỗi bên trong; bot chỉ dựa vào event, không dựa vào trạng thái giao dịch.

`tradeHash` v2.1 = `keccak256(abi.encode(sessionId, bidOrderId, askOrderId, matchAmount, clearingPrice))`; `sessionId` là số phiên của engine. Engine tính cùng công thức để đối chiếu khi nhận `confirm`/`fail` và trả `tradeHash` trong `GET /sessions/{id}/matches`.

## Chuẩn bị chạy trên Amoy (làm một lần)

1. Cài thư viện: `pip install -r system_agents/matching_engine/requirements.txt`.
2. Tạo ví Operator riêng (không dùng ví deployer):
   ```
   python scripts/new_operator_wallet.py
   ```
   Lệnh chỉ in địa chỉ ví; khóa riêng được ghi vào `.env` ở gốc repo (file đã nằm trong `.gitignore`, không commit).
3. Gửi địa chỉ ví cho Đức để cấp `SETTLEMENT_OPERATOR_ROLE` (`grantRole`), và nạp POL từ faucet Amoy cho ví này để trả gas.

### Dùng chung trong nhóm: mỗi người tự tạo ví Operator của mình

- **Không commit, không đẩy `.env` hoặc khóa riêng lên git.** Repo này công khai; khóa đã lên GitHub là coi như lộ vĩnh viễn (lịch sử git không xóa được). Ví giữ `SETTLEMENT_OPERATOR_ROLE` thì ai có khóa cũng ký được `batchSettleTrades`; lộ khóa thì Đức phải thu hồi role.
- Thành viên nào cần chạy bot thì chạy bước 2 ở trên để tạo ví riêng, gửi **địa chỉ** (không phải khóa) cho Đức cấp role, rồi xin POL (faucet Polygon Amoy hoặc nhờ Đức).
- Khi demo, một người chạy bot trên máy của mình; các thành viên khác dùng API và frontend, không cần khóa.
- Nếu buộc phải chuyển khóa, gửi riêng tư cho đúng người, không qua git hay kênh chung.
4. Địa chỉ hợp đồng lấy từ `docs/DEPLOYED_ADDRESSES.md` (do Đức bàn giao).

## Chạy

Biến môi trường: `SETTLEMENT_OPERATOR_PRIVATE_KEY` (bắt buộc), `AUCTION_CONTRACT_ADDRESS` (hoặc `--contract`), `AMOY_RPC_URL` (tùy chọn), `MATCHING_API_KEY` (đặt giá trị này cho cả API và bot để bảo vệ `/sessions/run`, `/sessions/{id}/trades`, `/settlements/confirm`; không đặt thì các endpoint đó mở công khai, chỉ dùng khi chạy thử cục bộ).

```
cd system_agents/matching_engine
uvicorn api_service:app --port 8000          # cửa sổ 1: API, đặt AUCTION_CONTRACT_ADDRESS trước khi chạy
python settlement_submitter.py --session-id 1 --dry-run   # chỉ kiểm tra trước, không gửi giao dịch
python settlement_submitter.py --session-id 1             # nộp thật, in TxHash
python settlement_submitter.py --watch --interval 15      # daemon: nộp trade pending của mọi phiên đã đóng
```

`--watch` hỏi `GET /sessions/current` rồi `GET /sessions/{id}/matches` của các phiên từ `--from-session` (mặc định 1), chỉ nộp các trade có `settlement_status = pending`. Phiên không còn trade pending được nhớ, không hỏi lại. Lỗi mạng hoặc engine trong một vòng quét chỉ được ghi log, daemon chạy tiếp. Trade đã gửi mà chưa rõ kết quả vẫn `pending` ở engine; vòng sau bước kiểm tra trước (`executedTrades`) sẽ bỏ nó nếu đã thanh toán. `--abi` chỉ định file ABI khác `contracts/abis/CarbonDoubleAuction.json`.

Khi có trade `UNKNOWN`, bot in sẵn lệnh khôi phục. Lệnh này không gửi giao dịch nào: nó đọc event `TradeSettled` và `TradeSettlementFailed` của giao dịch đã đào rồi báo engine các trade của phiên (`confirm` và `fail`):

```
python settlement_submitter.py --session-id 1 --recover-tx 0x<tx_hash>
```

Mã thoát: 0 khi mọi trade `SETTLED` hoặc `SKIPPED` và engine đã ghi nhận; 1 khi có trade `FAILED`/`UNKNOWN`, lỗi giao dịch, hoặc engine không ghi nhận được; 2 khi thiếu cấu hình.

Trước khi gửi, bot bỏ qua (`SKIPPED`) các trade có chữ ký s cao (hợp đồng từ chối) và các trade hết hạn trong vòng 60 giây (có thể hết hạn trước khi block được đào).

Bot còn kiểm các điều kiện mà hợp đồng chỉ phát hiện khi chuyển token. Số dư và allowance được cộng dồn theo từng bên trong cùng lần chạy, nên bên mua chỉ đủ tiền cho một trong hai trade thì trade thứ hai bị bỏ:
- Bên mua: số dư và allowance token thanh toán, tối thiểu `matchAmount × clearingPrice` cộng các trade trước đó của họ.
- Bên bán: số dư tín chỉ của `tokenId` và quyền `setApprovalForAll` cho hợp đồng đấu giá.
- Bên mua có mã (hợp đồng hoặc EOA ủy quyền theo EIP-7702): bị bỏ qua mặc định, vì hook `onERC1155Received` của họ có thể đốt hết gas của batch (xem `docs/THREAT_MODELING.md`, mục 5.5). Cờ `--allow-contract-traders` cho phép lại.
- Cờ `--no-funds-check` tắt phần kiểm số dư và allowance; dùng để thử đường `FAILED` hoặc khi RPC đọc token chậm. Kiểm mã của bên mua vẫn chạy.

Kết quả kiểm là ảnh chụp tại thời điểm đọc: trader vẫn có thể rút allowance giữa lúc kiểm và lúc đào block, khi đó trade lộ ra là `FAILED`.

## Kiểm thử

- Test đơn vị: `python -m unittest discover` trong `system_agents/matching_engine` (không cần mạng).
- End-to-end trên Hardhat cục bộ (chainId 80002), từ gốc repo, sau `npm ci`:
  ```
  python system_agents/matching_engine/e2e_hardhat/run_e2e.py
  ```
  Cần hợp đồng v2.1 trong `contracts/` (PR #16 của Đức). Kịch bản: batch 2 trade thành công, nộp lại bị bỏ qua, `--recover-tx`, trade thiếu allowance bị bỏ trước khi gửi (`SKIPPED`) và, với `--no-funds-check`, bị hợp đồng bỏ qua (`FAILED`, engine ghi `failed` + `ERC20InsufficientAllowance`), bên mua có mã (giả lập EIP-7702 bằng `hardhat_setCode`) bị bỏ qua mặc định và `FAILED` khi cho phép.

## Giới hạn đã biết

- Kiểm số dư và allowance chỉ là ảnh chụp trước khi gửi; hợp đồng không khóa tài sản nên trader vẫn có thể rút giữa chừng (trade thành `FAILED`, mục 5.6 của `docs/THREAT_MODELING.md`). Bot chưa đặt giới hạn gas riêng cho từng trade (cần sửa hợp đồng: `try this.executeSettlementExternal{gas: ...}`) và chưa tránh dùng `estimateGas` khi batch có bên mua có mã được cho phép bằng `--allow-contract-traders`.
- Engine chưa có trạng thái `PENDING_SETTLEMENT` (spec mục 4): `filled_amount` là khối lượng đã khớp, `settled_amount` là phần có bằng chứng on-chain; hai số có thể lệch.
- Đã chạy thật trên Amoy: v2.0 một trade (17/11/2026) và v2.1 ba kịch bản batch ≥ 3 trade, batch có trade `FAILED`, `--recover-tx` (04/12/2026, mục dưới). Chưa thử trên chuỗi: hết giờ chờ biên nhận thật; `--watch` mới thử bằng test đơn vị.
- Engine trên server phải đặt `AUCTION_CONTRACT_ADDRESS=0x45A7A90b137db756B5d9a3F9425754CcF15f5e56` (domain EIP-712 của lệnh) và frontend ký với cùng địa chỉ; lệnh ký cho hợp đồng cũ không settle được trên v2.1.

## Kết quả chạy thật trên Amoy (17/11/2026)

Cấu hình: hợp đồng `CarbonDoubleAuction` `0x6Ee8284848Cf08527175a321fF4B5C5b7e61c46f`, `MockUSDC` `0xe35681b0882d533458d22B344268642136ebD813`, `CarbonCredit1155` `0x851978601b47a61B8aF3bcC1707B689Fbc977697` (theo `docs/DEPLOYED_ADDRESSES.md` của Đức). Ví Operator `0xa4b198e0f6EB111F6B1dcc1c898C024222240EDE` (đã có `SETTLEMENT_OPERATOR_ROLE`, xác minh bằng `hasRole` trả về true).

Kịch bản: hai ví thử, bên mua `0xA4405ECe027f9C0585764b97b3E96dA947b52E7d` (50.000 MockUSDC) và bên bán `0x485ed29E56A57c59ca817554950C4C19EB00aF0c` (50 tín chỉ lô 101), do Đức cấp tài sản. Hai bên approve cho hợp đồng; engine nhận lệnh mua 5 đơn vị giá 11 USDC và lệnh bán 5 đơn vị giá 9 USDC (chữ ký EIP-712), khớp 5 đơn vị ở giá 10 USDC.

| Bước | Kết quả |
| --- | --- |
| `--dry-run` | 1 trade sẽ gửi, 0 bị bỏ |
| Gửi thật | TxHash `0x9619ff0b986145c8c2c2ce7e49c49f4fe639fbf2faa42b2a88d64a050bca75b8`, `status` 1, gas 275.741, event `TradeSettled`, trade `SETTLED`, engine ghi nhận |
| Số dư trên chain sau đó | Bên mua: USDC 50.000 → 49.950, tín chỉ 0 → 5. Bên bán: tín chỉ 50 → 45, USDC 0 → 50 |

Lỗi tìm thấy khi chạy thật và đã sửa: Amoy là chuỗi PoA (`extraData` 104 byte) nên web3 báo `ExtraDataLengthError` khi đọc block; `Web3Chain.from_rpc` giờ bật `ExtraDataToPOAMiddleware`. Test local dùng chuỗi giả nên không bắt được lỗi này. Bot dừng ở bước khởi động, chưa gửi giao dịch nào khi lỗi.

Lưu ý khi chạy lại: bot đọc khóa từ biến môi trường, không tự đọc `.env`. RPC `poly-amoy-testnet.api.pocket.network` (mặc định) chưa được kiểm; lần chạy dùng `https://polygon-amoy-bor-rpc.publicnode.com`. Engine giữ phiên trong bộ nhớ nên khởi động lại thì số phiên về 1; do `tradeHash` không có `sessionId`, nộp lại đúng cặp lệnh, khối lượng và giá sẽ bị từ chối.

## Kết quả chạy thật trên Amoy với hợp đồng v2.1 (04/12/2026, P3.3)

Cấu hình: `CarbonDoubleAuction` v2.1 `0x45A7A90b137db756B5d9a3F9425754CcF15f5e56` (cùng `MockUSDC`, `CarbonCredit1155` như trên; `paused = false`). Ví Operator `0xa4b198e0f6EB111F6B1dcc1c898C024222240EDE`, `hasRole(SETTLEMENT_OPERATOR_ROLE)` = true. Engine chạy cục bộ (SQLite, Oracle ±20%, `AUCTION_CONTRACT_ADDRESS` = v2.1), lệnh ký EIP-712 thật bằng hai ví thử ở trên, lô 101, RPC `https://polygon-amoy-bor-rpc.publicnode.com`, gas 70,125 gwei.

Chuẩn bị: bên mua `approve` 1.000 USDC cho v2.1 (`0x04e3014993338ddcc93ede5137b069f0b9138912994e6b3b1c3adcb208dd9585`), bên bán `setApprovalForAll` (`0x6a01b0999fa9fe8caa3a194b2ab55ca7a620f9fc9781fc9abc622192ac03691c`).

| Kịch bản | Phiên | TxHash | Gas | Kết quả |
| --- | --- | --- | --- | --- |
| A. Batch 3 trade hợp lệ (3 bán 1 tCO₂e @ 14,0/14,2/14,4; 3 mua @ 15,0/14,8/14,6) | 1 | `0x630c8c388c339e2c3a0fc5576d9827b341f446e74ee544d71842012f2b811ff2` | 504.892 | 3 `TradeSettled`; engine: 3 match `settled`; mã thoát 0 |
| B. Batch có 1 trade lỗi (ví Operator đặt mua, không allowance, chạy `--no-funds-check`) | 2 | `0x7ff11dcc7a52460be77eeb53ecea7daba6cb766b0ceaeeb6afddcd505816a305` | 373.305 | 1 `TradeSettled` + 1 `TradeSettlementFailed`; lý do giải mã `ERC20InsufficientAllowance(0x45a7…, 0, 14500000)`; engine: 1 `settled`, 1 `failed` kèm lý do; mã thoát 1 (đúng thiết kế khi có FAILED) |
| C. Nộp batch nhưng không báo engine (mô phỏng bot chết sau khi tx được đào), rồi `--recover-tx` | 3 | `0x603cb1439767b0ef1a415056400c9fd55feead1700b9e312f7d57994895c2141` | 240.572 | Trước khôi phục engine `pending`; `--recover-tx` đọc 1 `TradeSettled` → engine `settled`; mã thoát 0 |

Script chạy ba kịch bản không nằm trong repo (đọc khóa từ `.env` cục bộ); có thể dựng lại từ `e2e_hardhat/run_e2e.py`.
