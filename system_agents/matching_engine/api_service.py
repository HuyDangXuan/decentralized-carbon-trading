"""
Mock API Service cho Matching Engine (SRS FR-15; docs/specs/MATCHING_ENGINE_SPEC.md, mục 8).

Endpoint (tiền tố `/api/v1`):
- POST   /orders                     đặt lệnh, kèm chữ ký EIP-712 `Order` của trader
- DELETE /orders/{orderId}           hủy mềm ngoài chuỗi, kèm chữ ký EIP-712 `CancelRequest`
- GET    /orders/{orderId}           trạng thái lệnh
- GET    /orderbook/{tokenId}        độ sâu sổ lệnh
- POST   /sessions/run               kích hoạt một phiên khớp lệnh (cron job hoặc tác tử)
- GET    /sessions/current           số phiên kế tiếp
- GET    /sessions/{sessionId}/matches
- GET    /sessions/{sessionId}/trades dành cho bot settlement: mỗi match kèm hai lệnh đã ký (MatchedTrade)
- POST   /settlements/confirm         bot báo các trade đã có event TradeSettled; engine ghi `settled_amount`
- POST   /settlements/fail            bot báo các trade có event TradeSettlementFailed; match chuyển FAILED
- GET    /orders?trader=&tokenId=     mọi lệnh của một ví
- GET    /oracle/corridor/{tokenId}   dải giá Oracle (FR-05)
- WS     /ws/orderbook/{tokenId}     snapshot khi kết nối, rồi orderbook.update / match.executed

Chạy thử:  uvicorn api_service:app --reload   (Swagger UI ở /docs)

Giới hạn của bản mock (chưa có trong spec hoặc chưa nối blockchain):
- Mặc định sổ lệnh nằm trong bộ nhớ. Đặt ENGINE_DB_PATH để lưu SQLite (persistence.py) và khôi phục khi restart;
  AUTO_SCHEDULER_ENABLED=true để tự đóng phiên mỗi SESSION_CYCLE_SECONDS (cutoff 90% chu kỳ).
  POST /sessions/run vẫn dùng được để kích hoạt thủ công.
- GET /orders?trader=&tokenId= trả mọi lệnh của ví; /sessions/{id}/matches có settlement_status/tx_hash/failure_reason.
- `CancelRequest(bytes32 orderId, uint256 cancelNonce, uint256 deadline)` theo roadmap Giai đoạn 3, cùng domain
  với `Order` (cho phép chainId/verifyingContract như POST /orders); nhận cả `cancel_nonce` và `cancelNonce`.
- Dải giá Oracle (422 PRICE_OUT_OF_BOUNDS) bật mặc định ở app chạy thật; GET /oracle/corridor/{tokenId}.
  Nonce < userNonces on-chain bị từ chối khi đặt WEB3_RPC_URL. Chưa kiểm số dư/allowance và hủy on-chain.
- `verifyingContract` lấy từ biến môi trường AUCTION_CONTRACT_ADDRESS (mặc định v2.1 0x45A7A90b137db756B5d9a3F9425754CcF15f5e56).
- `time_in_force` chưa nằm trong struct được ký (điểm Đ5 chưa chốt với Đức), nên người gửi
  lệnh không bị ràng buộc bởi chữ ký về GTC/IOC.
- POST /sessions/run mở công khai trừ khi truyền `admin_key` cho `create_app` (header X-API-Key).
"""

import asyncio
import contextlib
import hmac
import logging
import os
import re
import sys
import time
from typing import Any, Callable, Dict, List, Literal, Optional, Set, Tuple

from eth_account import Account
from eth_account.messages import encode_typed_data
from fastapi import FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, model_validator

from auction_agent import ACTIVE_STATUSES, DoubleAuctionAgent, OrderStatus
from order_book import MatchResult, Order, OrderType
from persistence import EngineStore
from settlement_submitter import SettlementError, compute_trade_hash, is_low_s, trade_payload

_ORACLE_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "oracle_agent")
if _ORACLE_DIR not in sys.path:
    sys.path.insert(0, _ORACLE_DIR)
from oracle_agent import CarbonOracleAgent  # noqa: E402

log = logging.getLogger("matching_engine")
DEFAULT_CYCLE_SECONDS = 300  # ADR-001 demo: 5 phút; production 900

UINT128_MAX = 2**128 - 1
UINT256_MAX = 2**256 - 1
BYTES32_RE = re.compile(r"^0x[0-9a-fA-F]{64}$")
ADDRESS_RE = re.compile(r"^0x[0-9a-fA-F]{40}$")

DOMAIN_NAME = "EPU Carbon Double Auction"
DOMAIN_VERSION = "2.0"
CHAIN_ID = 80002  # Polygon Amoy
DEFAULT_AUCTION_CONTRACT = "0x45A7A90b137db756B5d9a3F9425754CcF15f5e56"
ORDER_TYPES = {
    "Order": [
        {"name": "orderId", "type": "bytes32"},
        {"name": "trader", "type": "address"},
        {"name": "orderType", "type": "uint8"},
        {"name": "tokenId", "type": "uint256"},
        {"name": "amount", "type": "uint128"},
        {"name": "pricePerUnit", "type": "uint128"},
        {"name": "nonce", "type": "uint256"},
        {"name": "deadline", "type": "uint256"},
    ]
}
CANCEL_TYPES = {
    "CancelRequest": [
        {"name": "orderId", "type": "bytes32"},
        {"name": "cancelNonce", "type": "uint256"},
        {"name": "deadline", "type": "uint256"},
    ]
}


class OrderPayload(BaseModel):
    orderId: str
    trader: str
    orderType: int = Field(description="0 = BID, 1 = ASK")
    tokenId: int = Field(ge=0, le=UINT256_MAX)
    amount: int = Field(gt=0, le=UINT128_MAX, description="số nguyên tCO2e")
    pricePerUnit: int = Field(gt=0, le=UINT128_MAX, description="micro-USDC mỗi tCO2e")
    nonce: int = Field(ge=0, le=UINT256_MAX)
    deadline: int = Field(gt=0, le=UINT256_MAX)


class PlaceOrderRequest(BaseModel):
    order: OrderPayload
    signature: str
    time_in_force: Literal["GTC", "IOC"] = "GTC"
    chain_id: Optional[int] = None
    verifying_contract: Optional[str] = None

    @model_validator(mode="before")
    @classmethod
    def normalize_input(cls, data: Any) -> Any:
        if isinstance(data, dict):
            # Hỗ trợ format phẳng được gửi từ frontend matchingApi.ts
            if "order" not in data and ("order_id" in data or "orderId" in data):
                raw_tif = data.get("time_in_force", "GTC")
                if raw_tif == 0 or raw_tif == "0":
                    tif = "GTC"
                elif raw_tif == 1 or raw_tif == "1":
                    tif = "IOC"
                elif str(raw_tif).upper() in ("GTC", "IOC"):
                    tif = str(raw_tif).upper()
                else:
                    tif = "GTC"

                order_dict = {
                    "orderId": data.get("order_id") or data.get("orderId"),
                    "trader": data.get("trader"),
                    "orderType": int(data.get("order_type") if data.get("order_type") is not None else data.get("orderType", 0)),
                    "tokenId": int(data.get("token_id") if data.get("token_id") is not None else data.get("tokenId", 0)),
                    "amount": int(data.get("amount", 0)),
                    "pricePerUnit": int(data.get("price_per_unit") if data.get("price_per_unit") is not None else data.get("pricePerUnit", 0)),
                    "nonce": int(data.get("nonce", 0)),
                    "deadline": int(data.get("deadline", 0)),
                }
                return {
                    "order": order_dict,
                    "signature": data.get("signature", ""),
                    "time_in_force": tif,
                    "chain_id": data.get("chain_id") or data.get("chainId"),
                    "verifying_contract": data.get("verifying_contract") or data.get("verifyingContract"),
                }
        return data


class CancelOrderRequest(BaseModel):
    """Chữ ký EIP-712 `CancelRequest(bytes32 orderId, uint256 cancelNonce, uint256 deadline)` của trader.

    Nhận cả snake_case (`cancel_nonce`) lẫn camelCase (`cancelNonce`) của frontend. `trader` không bắt buộc;
    nếu gửi thì phải trùng trader của lệnh.
    """

    signature: str
    cancel_nonce: int = Field(ge=0, le=UINT256_MAX)
    deadline: int = Field(gt=0, le=UINT256_MAX)
    trader: Optional[str] = None
    chain_id: Optional[int] = None
    verifying_contract: Optional[str] = None

    @model_validator(mode="before")
    @classmethod
    def normalize_input(cls, data: Any) -> Any:
        if isinstance(data, dict):
            data = dict(data)
            for camel, snake in (("cancelNonce", "cancel_nonce"), ("chainId", "chain_id"),
                                 ("verifyingContract", "verifying_contract")):
                if snake not in data and camel in data:
                    data[snake] = data.pop(camel)
        return data


class RunSessionRequest(BaseModel):
    tokenId: int = Field(ge=0, le=UINT256_MAX)


class SettlementItem(BaseModel):
    tradeHash: str
    bidOrderId: str
    askOrderId: str
    amount: int = Field(gt=0, le=UINT128_MAX)
    txHash: Optional[str] = None


class ConfirmSettlementsRequest(BaseModel):
    settlements: list[SettlementItem]


class FailureItem(BaseModel):
    tradeHash: str
    reason: str = Field(max_length=500)
    txHash: Optional[str] = None


class FailSettlementsRequest(BaseModel):
    failures: list[FailureItem]


def _recover(domain: dict, types: dict, message: dict, signature: str) -> str:
    """Trả về địa chỉ (chữ thường) đã ký; ném ValueError nếu chữ ký sai định dạng."""
    try:
        signable = encode_typed_data(domain_data=domain, message_types=types, message_data=message)
        return Account.recover_message(signable, signature=signature).lower()
    except Exception as exc:  # thư viện ném nhiều loại lỗi khác nhau cho chữ ký hỏng
        raise ValueError(f"invalid signature: {exc}") from exc


class _ConnectionManager:
    def __init__(self) -> None:
        self._subs: Dict[int, Set[WebSocket]] = {}

    async def connect(self, token_id: int, ws: WebSocket) -> None:
        await ws.accept()
        self._subs.setdefault(token_id, set()).add(ws)

    def has_subscribers(self, token_id: int) -> bool:
        return bool(self._subs.get(token_id))

    def disconnect(self, token_id: int, ws: WebSocket) -> None:
        self._subs.get(token_id, set()).discard(ws)

    async def broadcast(self, token_id: int, message: dict) -> None:
        for ws in list(self._subs.get(token_id, ())):
            try:
                await ws.send_json(message)
            except Exception:
                self.disconnect(token_id, ws)


def create_app(
    agent: Optional[DoubleAuctionAgent] = None,
    verify_signatures: bool = True,
    contract_address: Optional[str] = None,
    admin_key: Optional[str] = None,
    now_fn: Callable[[], float] = time.time,
    db_path: Optional[str] = None,
    auto_scheduler: bool = False,
    cycle_seconds: int = DEFAULT_CYCLE_SECONDS,
    scheduler_poll_seconds: float = 1.0,
    oracle: Optional[CarbonOracleAgent] = None,
    onchain_nonce_fn: Optional[Callable[[str], int]] = None,
) -> FastAPI:
    """
    db_path: None = chỉ trong bộ nhớ (như cũ); đường dẫn file = lưu SQLite (WAL) và khôi phục khi khởi động.
    auto_scheduler: bật task nền tự đóng phiên tại mốc cutoff (90% chu kỳ) của mỗi chu kỳ `cycle_seconds`.
    oracle: nếu có, POST /orders từ chối giá ngoài dải (HTTP 422 PRICE_OUT_OF_BOUNDS). None = không kiểm.
    onchain_nonce_fn: trader -> userNonces on-chain; lệnh có nonce nhỏ hơn bị từ chối (409 NONCE_INVALIDATED).
      Lỗi RPC không chặn đặt lệnh (chỉ ghi log), vì hợp đồng vẫn kiểm lại khi settle.
    """
    if cycle_seconds < 10:
        raise ValueError(f"cycle_seconds must be >= 10, got {cycle_seconds}")
    agent = agent or DoubleAuctionAgent(now_fn=now_fn)
    domain = {
        "name": DOMAIN_NAME,
        "version": DOMAIN_VERSION,
        "chainId": CHAIN_ID,
        "verifyingContract": contract_address
        or os.environ.get("AUCTION_CONTRACT_ADDRESS", DEFAULT_AUCTION_CONTRACT),
    }
    used_cancel_nonces: Set[Tuple[str, int]] = set()
    confirmed_hashes: Set[str] = set()
    store: Optional[EngineStore] = None
    if db_path is not None:
        store = EngineStore(db_path)
        restored_nonces, restored_hashes = store.restore(agent)
        used_cancel_nonces |= restored_nonces
        confirmed_hashes |= restored_hashes
    call_end = int(cycle_seconds * 0.9)   # 270/300: hết Call Phase, khóa sổ và khớp
    match_end = int(cycle_seconds * 0.95)  # 285/300
    sched: Dict[str, Any] = {"last_cycle": store.get_meta("last_auto_cycle") if store else None, "task": None}
    manager = _ConnectionManager()

    def _require_admin(x_api_key: Optional[str]) -> None:
        if admin_key is not None and not hmac.compare_digest((x_api_key or "").encode(), admin_key.encode()):
            raise HTTPException(401, "missing or wrong X-API-Key")

    # tradeHash -> (tx_hash, reason) của trade có event TradeSettlementFailed (bản trong bộ nhớ; có DB thì lưu thêm ở DB)
    failed_trades: Dict[str, Tuple[Optional[str], str]] = {}
    settled_tx: Dict[str, Optional[str]] = {}

    def _trade_hash(m: MatchResult) -> Optional[str]:
        """tradeHash v2.1 (có sessionId); None nếu order_id không phải bytes32 hoặc match thiếu session_id."""
        if m.session_id is None:
            return None
        try:
            h = compute_trade_hash(int(m.session_id), bytes.fromhex(m.bid_order_id[2:]),
                                   bytes.fromhex(m.ask_order_id[2:]), m.amount, int(m.clearing_price))
        except ValueError:
            return None
        return "0x" + h.hex()

    async def _scheduler_tick() -> List[int]:
        """Đóng phiên cho chu kỳ hiện tại nếu đã qua cutoff và chưa chạy. Trả về các token đã chạy."""
        now = int(now_fn())
        cycle_idx, elapsed = divmod(now, cycle_seconds)
        if elapsed < call_end or sched["last_cycle"] == cycle_idx:
            return []
        sched["last_cycle"] = cycle_idx
        tokens = sorted({
            r.order.token_id for r in agent._records.values() if r.status in ACTIVE_STATUSES
        })
        for token_id in tokens:
            await _close_session(token_id, started_at=cycle_idx * cycle_seconds,
                                 cutoff_at=cycle_idx * cycle_seconds + call_end)
        if store:
            store.set_meta("last_auto_cycle", cycle_idx)
        return tokens

    async def _scheduler_loop() -> None:
        while True:
            try:
                await _scheduler_tick()
            except Exception:  # một lỗi phiên không được giết scheduler
                log.exception("auto scheduler tick failed")
            await asyncio.sleep(scheduler_poll_seconds)

    @contextlib.asynccontextmanager
    async def _lifespan(_app: FastAPI):
        if auto_scheduler:
            sched["task"] = asyncio.create_task(_scheduler_loop())
        try:
            yield
        finally:
            if sched["task"]:
                sched["task"].cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await sched["task"]

    app = FastAPI(title="CarbonChain Matching Engine API (mock)", version="0.1.0", lifespan=_lifespan)
    app.state.store = store
    app.state.scheduler_tick = _scheduler_tick
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.state.agent = agent

    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Spec mục 8.2: 400 cho sai cấu trúc/giá trị (422 dành cho giá ngoài dải Oracle)
        return JSONResponse(status_code=400, content={"detail": jsonable_errors(exc)})

    def jsonable_errors(exc: RequestValidationError) -> list:
        return [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]

    async def _push_book(token_id: int) -> None:
        if not manager.has_subscribers(token_id):
            return  # snapshot quét toàn sổ (O(N)); không ai nghe thì bỏ qua
        await manager.broadcast(
            token_id, {"event": "orderbook.update", "tokenId": token_id, "data": agent.snapshot(token_id)}
        )

    def _order_view(order_id: str) -> dict:
        r = agent.get_order(order_id)
        o = r.order
        return {
            "orderId": o.order_id,
            "trader": o.trader_id,
            "orderType": 0 if o.order_type == OrderType.BID else 1,
            "tokenId": o.token_id,
            "amount": o.amount,
            "pricePerUnit": o.price,
            "deadline": o.deadline,
            "time_in_force": o.time_in_force,
            "status": r.status.value,
            "remaining_amount": r.remaining_amount,
            "filled_amount": r.filled_amount,
            "rollover_count": r.rollover_count,
            "settled_amount": r.settled_amount,
        }

    @app.post("/api/v1/orders", status_code=201)
    async def place_order(req: PlaceOrderRequest) -> dict:
        p = req.order
        if not BYTES32_RE.match(p.orderId):
            raise HTTPException(400, "orderId must be 0x + 64 hex characters (bytes32)")
        if not ADDRESS_RE.match(p.trader):
            raise HTTPException(400, "trader must be an address (0x + 40 hex characters)")
        if p.orderType not in (0, 1):
            raise HTTPException(400, "orderType must be 0 (BID) or 1 (ASK)")
        if p.deadline <= now_fn():
            raise HTTPException(400, "deadline already passed")
        order_id = p.orderId.lower()
        trader = p.trader.lower()

        if verify_signatures:
            message = {
                "orderId": p.orderId, "trader": p.trader, "orderType": p.orderType,
                "tokenId": p.tokenId, "amount": p.amount, "pricePerUnit": p.pricePerUnit,
                "nonce": p.nonce, "deadline": p.deadline,
            }
            try:
                raw_sig = bytes.fromhex(req.signature[2:] if req.signature.startswith("0x") else req.signature)
            except ValueError:
                raise HTTPException(401, "invalid signature")
            if len(raw_sig) == 65 and not is_low_s(raw_sig):
                # eth_account chấp nhận chữ ký biến dạng (s > n/2) nhưng hợp đồng thì không: bot sẽ tốn gas vô ích
                raise HTTPException(401, "signature s-value is in the upper half of the curve (rejected on-chain)")
            try:
                order_domain = dict(domain)
                if req.chain_id:
                    order_domain["chainId"] = req.chain_id
                if req.verifying_contract:
                    order_domain["verifyingContract"] = req.verifying_contract
                signer = _recover(order_domain, ORDER_TYPES, message, req.signature)
            except ValueError:
                raise HTTPException(401, "invalid signature")
            if signer != trader:
                raise HTTPException(401, "signature does not match trader")

        try:
            agent.get_order(order_id)
            raise HTTPException(409, "orderId already exists")
        except KeyError:
            pass

        if oracle is not None:
            check = oracle.inspect_order_price_micro(p.pricePerUnit, token_id=p.tokenId)
            if not check["valid"]:
                return JSONResponse(status_code=422, content={
                    "error_code": "PRICE_OUT_OF_BOUNDS",
                    "detail": check["detail"],
                    "floor_micro_usdc": check["floor_micro_usdc"],
                    "ceiling_micro_usdc": check["ceiling_micro_usdc"],
                    "reference_micro_usdc": check["reference_micro_usdc"],
                })

        if onchain_nonce_fn is not None:
            try:
                current_nonce = int(await asyncio.to_thread(onchain_nonce_fn, trader))
            except Exception:
                log.warning("userNonces lookup failed for %s; accepting order, contract re-checks at settle", trader)
                current_nonce = None
            if current_nonce is not None and p.nonce < current_nonce:
                return JSONResponse(status_code=409, content={
                    "error_code": "NONCE_INVALIDATED",
                    "detail": f"order nonce {p.nonce} < on-chain userNonces {current_nonce} (trader đã incrementNonce)",
                    "onchain_nonce": current_nonce,
                })

        order = Order(
            order_id=order_id,
            trader_id=trader,
            order_type=OrderType.BID if p.orderType == 0 else OrderType.ASK,
            token_id=p.tokenId,
            amount=p.amount,
            price=p.pricePerUnit,
            signature=req.signature,
            time_in_force=req.time_in_force,
            deadline=p.deadline,
            nonce=p.nonce,
        )
        record = agent.submit_order(order)
        if store:
            store.save_orders([record], {order_id: {**p.model_dump(), "time_in_force": req.time_in_force}})
        await _push_book(p.tokenId)
        return {"orderId": order_id, "status": OrderStatus.NEW.value}

    @app.delete("/api/v1/orders/{order_id}")
    async def cancel_order(order_id: str, req: CancelOrderRequest) -> dict:
        order_id = order_id.lower()
        try:
            record = agent.get_order(order_id)
        except KeyError:
            raise HTTPException(404, "order not found")
        if req.deadline <= now_fn():
            raise HTTPException(400, "cancel request deadline already passed")
        trader = record.order.trader_id
        if req.trader is not None and req.trader.lower() != trader:
            raise HTTPException(403, "trader does not own this order")

        if verify_signatures:
            message = {"orderId": order_id, "cancelNonce": req.cancel_nonce, "deadline": req.deadline}
            cancel_domain = dict(domain)
            if req.chain_id:
                cancel_domain["chainId"] = req.chain_id
            if req.verifying_contract:
                cancel_domain["verifyingContract"] = req.verifying_contract
            try:
                signer = _recover(cancel_domain, CANCEL_TYPES, message, req.signature)
            except ValueError:
                raise HTTPException(401, "invalid signature")
            if signer != trader:
                raise HTTPException(401, "signature does not match the order's trader")
        if (trader, req.cancel_nonce) in used_cancel_nonces:
            raise HTTPException(409, "cancel_nonce already used")
        if record.status not in ACTIVE_STATUSES:
            raise HTTPException(409, f"order is already {record.status.value}")

        used_cancel_nonces.add((trader, req.cancel_nonce))
        agent.cancel_order(order_id)
        if store:
            store.save_orders([record])
            store.set_meta("used_cancel_nonces", sorted([t, n] for t, n in used_cancel_nonces))
        await _push_book(record.order.token_id)
        return {
            "orderId": order_id,
            "status": OrderStatus.CANCELLED.value,
            # Hủy ngoài chuỗi chỉ rút lệnh khỏi engine; chữ ký gốc vẫn dùng được on-chain đến hạn này.
            "onchain_valid_until": record.order.deadline,
        }

    @app.get("/api/v1/orders")
    async def list_orders(trader: Optional[str] = None, tokenId: Optional[int] = None) -> dict:
        """Mọi lệnh (mọi trạng thái) của một ví, để frontend không mất lịch sử khi F5."""
        if trader is None:
            raise HTTPException(400, "trader query parameter is required")
        if not ADDRESS_RE.match(trader):
            raise HTTPException(400, "trader must be an address (0x + 40 hex characters)")
        t = trader.lower()
        records = sorted(
            (r for r in agent._records.values()
             if r.order.trader_id == t and (tokenId is None or r.order.token_id == tokenId)),
            key=lambda r: r.seq,
        )
        return {"trader": t, "orders": [_order_view(r.order.order_id) for r in records]}

    @app.get("/api/v1/orders/{order_id}")
    async def get_order(order_id: str) -> dict:
        try:
            return _order_view(order_id.lower())
        except KeyError:
            raise HTTPException(404, "order not found")

    corridor_oracle = oracle or CarbonOracleAgent()

    @app.get("/api/v1/oracle/corridor/{token_id}")
    async def oracle_corridor(token_id: int) -> dict:
        """Dải giá tham chiếu để frontend cảnh báo trước khi ký. `enforced` = engine có chặn giá ngoài dải không."""
        return {**corridor_oracle.get_price_corridor_micro(token_id=token_id), "enforced": oracle is not None}

    @app.get("/api/v1/orderbook/{token_id}")
    async def get_orderbook(token_id: int) -> dict:
        return agent.snapshot(token_id)

    @app.post("/api/v1/sessions/run")
    async def run_session(req: RunSessionRequest, x_api_key: Optional[str] = Header(default=None)) -> dict:
        _require_admin(x_api_key)
        now = int(now_fn())
        return await _close_session(req.tokenId, started_at=None, cutoff_at=now)

    async def _close_session(token_id: int, started_at: Optional[float], cutoff_at: Optional[float]) -> dict:
        matches = agent.run_periodic_double_auction(token_id)
        if store:
            store.save_session(
                agent, agent.session_id, token_id, matches, [_trade_hash(m) for m in matches],
                [r for r in agent._records.values() if r.order.token_id == token_id],
                started_at, cutoff_at,
            )
        payload = [
            {
                "bidOrderId": m.bid_order_id,
                "askOrderId": m.ask_order_id,
                "tokenId": m.token_id,
                "amount": m.amount,
                "clearingPrice": m.clearing_price,
                "tradeHash": _trade_hash(m),
                "settlement_status": "pending",
                "tx_hash": None,
                "failure_reason": None,
            }
            for m in matches
        ]
        # `match.executed` mang trạng thái pending: engine chưa có bằng chứng settlement on-chain
        for item in payload:
            await manager.broadcast(
                token_id,
                {"event": "match.executed", "sessionId": agent.session_id, "status": "pending", "data": item},
            )
        await _push_book(token_id)
        return {"session_id": agent.session_id, "matches": payload}

    @app.get("/api/v1/sessions/current")
    async def current_session(token_id: Optional[str] = None) -> dict:
        now = int(now_fn())
        cycle = cycle_seconds
        elapsed = now % cycle
        if elapsed < call_end:
            phase = "CALL"
            cutoff_at = now + (call_end - elapsed)
            phase_ends_at = cutoff_at
        elif elapsed < match_end:
            phase = "MATCH"
            cutoff_at = now - (elapsed - call_end)
            phase_ends_at = now + (match_end - elapsed)
        else:
            phase = "SETTLE"
            cutoff_at = now - (elapsed - call_end)
            phase_ends_at = now + (cycle - elapsed)

        return {
            "session_id": str(agent.session_id + 1),
            "sessionId": str(agent.session_id + 1),
            "next_session_id": agent.session_id + 1,
            "last_session_id": agent.session_id,
            "phase": phase,
            "auto_scheduler": auto_scheduler,
            "duration_seconds": cycle,
            "durationSeconds": cycle,
            "cutoff_at": cutoff_at,
            "cutoffAt": cutoff_at,
            "phase_ends_at": phase_ends_at,
            "phaseEndsAt": phase_ends_at,
            "token_id": token_id or "101",
        }

    @app.get("/api/v1/sessions/{session_id}/matches")
    async def session_matches(session_id: int) -> dict:
        if session_id not in agent.matches:
            raise HTTPException(404, "session not found")
        rows = store.match_rows(session_id) if store else []
        out = []
        for i, m in enumerate(agent.matches[session_id]):
            h = _trade_hash(m)
            row = rows[i] if i < len(rows) else None
            if row is not None:
                status, tx_hash, reason = row["settlement_status"], row["tx_hash"], row["failure_reason"]
            elif h in confirmed_hashes:
                status, tx_hash, reason = "SETTLED", settled_tx.get(h), None
            elif h in failed_trades:
                status, (tx_hash, reason) = "FAILED", failed_trades[h]
            else:
                status, tx_hash, reason = "PENDING", None, None
            out.append({
                "bidOrderId": m.bid_order_id,
                "askOrderId": m.ask_order_id,
                "tokenId": m.token_id,
                "amount": m.amount,
                "clearingPrice": m.clearing_price,
                "tradeHash": h,
                "settlement_status": status.lower(),
                "tx_hash": tx_hash,
                "failure_reason": reason,
            })
        return {"session_id": session_id, "matches": out}

    @app.get("/api/v1/sessions/{session_id}/trades")
    async def session_trades(session_id: int, x_api_key: Optional[str] = Header(default=None)) -> dict:
        """Dữ liệu cho bot settlement (hai lệnh đã ký). Cần X-API-Key khi `admin_key` được đặt."""
        _require_admin(x_api_key)
        if session_id not in agent.matches:
            raise HTTPException(404, "session not found")
        trades, skipped = [], []
        for m in agent.matches[session_id]:
            try:
                trades.append(trade_payload(agent, m))
            except SettlementError as exc:  # một lệnh thiếu chữ ký không được chặn cả phiên
                skipped.append({"bidOrderId": m.bid_order_id, "askOrderId": m.ask_order_id, "reason": str(exc)})
        return {"session_id": session_id, "trades": trades, "skipped": skipped}

    def _known_trades() -> Dict[str, Tuple[str, str, int]]:
        """tradeHash (đúng công thức của hợp đồng) -> (bidId, askId, amount) của mọi match engine đã tạo."""
        known: Dict[str, Tuple[str, str, int]] = {}
        for session_matches in agent.matches.values():
            for m in session_matches:
                h = _trade_hash(m)
                if h is None:
                    continue  # lệnh nạp trực tiếp qua agent, không phải bytes32 của hợp đồng
                known[h] = (m.bid_order_id, m.ask_order_id, m.amount)
        return known

    @app.post("/api/v1/settlements/confirm")
    async def confirm_settlements(req: ConfirmSettlementsRequest, x_api_key: Optional[str] = Header(default=None)) -> dict:
        """Ghi nhận trade đã SETTLED. Tất cả hoặc không gì: kiểm tra hết trước khi ghi."""
        _require_admin(x_api_key)
        known = _known_trades()
        planned: list = []
        seen_now: Set[str] = set()
        duplicated = 0
        for item in req.settlements:
            trade_hash = item.tradeHash.lower()
            if not BYTES32_RE.match(trade_hash):
                raise HTTPException(400, "tradeHash must be 0x + 64 hex characters")
            if trade_hash in confirmed_hashes or trade_hash in seen_now:
                duplicated += 1
                continue
            bid_id, ask_id = item.bidOrderId.lower(), item.askOrderId.lower()
            if known.get(trade_hash) != (bid_id, ask_id, item.amount):
                raise HTTPException(409, f"tradeHash {trade_hash} does not match any match made by the engine")
            seen_now.add(trade_hash)
            planned.append((trade_hash, bid_id, ask_id, item.amount))
            settled_tx[trade_hash] = item.txHash
        extra: Dict[str, int] = {}
        for _, bid_id, ask_id, amount in planned:
            for order_id in (bid_id, ask_id):
                extra[order_id] = extra.get(order_id, 0) + amount
        for order_id, add in extra.items():
            record = agent.get_order(order_id)
            if record.settled_amount + add > record.filled_amount:
                raise HTTPException(409, f"order {order_id}: settled would exceed filled ({record.filled_amount})")
        for trade_hash, bid_id, ask_id, amount in planned:
            agent.confirm_settlement(bid_id, amount)
            agent.confirm_settlement(ask_id, amount)
            confirmed_hashes.add(trade_hash)
        for trade_hash, *_ in planned:
            failed_trades.pop(trade_hash, None)  # thử lại sau FAILED rồi thành công
        if store and planned:
            store.save_orders([agent.get_order(o) for o in extra])
            for trade_hash, *_ in planned:
                store.mark_settled([trade_hash], settled_tx.get(trade_hash))
            store.set_meta("confirmed_hashes", sorted(confirmed_hashes))
        for token_id in {agent.get_order(o).order.token_id for o in extra}:
            await _push_book(token_id)
        return {"accepted": len(planned), "duplicated": duplicated}

    @app.post("/api/v1/settlements/fail")
    async def fail_settlements(req: FailSettlementsRequest, x_api_key: Optional[str] = Header(default=None)) -> dict:
        """Bot báo các trade có event TradeSettlementFailed. Trade đã SETTLED thì giữ nguyên (bỏ qua)."""
        _require_admin(x_api_key)
        known = _known_trades()
        for item in req.failures:
            h = item.tradeHash.lower()
            if not BYTES32_RE.match(h):
                raise HTTPException(400, "tradeHash must be 0x + 64 hex characters")
            if h not in known:
                raise HTTPException(409, f"tradeHash {h} does not match any match made by the engine")
        marked = ignored = 0
        for item in req.failures:
            h = item.tradeHash.lower()
            if h in confirmed_hashes:
                ignored += 1
                continue
            failed_trades[h] = (item.txHash, item.reason)
            if store:
                store.mark_failed(h, item.reason, item.txHash)
            marked += 1
        return {"failed": marked, "ignored_already_settled": ignored}

    @app.websocket("/ws/orderbook/{token_id}")
    async def ws_orderbook(ws: WebSocket, token_id: int) -> None:
        await manager.connect(token_id, ws)
        try:
            await ws.send_json(
                {"event": "orderbook.snapshot", "tokenId": token_id, "data": agent.snapshot(token_id)}
            )
            while True:
                await ws.receive_text()  # giữ kết nối; client không cần gửi gì
        except WebSocketDisconnect:
            manager.disconnect(token_id, ws)

    return app


# Đặt MATCHING_API_KEY để bảo vệ /sessions/run, /sessions/{id}/trades và /settlements/confirm (header X-API-Key).
# Không đặt biến này thì các endpoint đó mở công khai (chỉ dùng khi chạy thử cục bộ).
# ENGINE_DB_PATH: file SQLite (vd data/matching_engine.db); không đặt = chỉ trong bộ nhớ.
# AUTO_SCHEDULER_ENABLED=true bật tự đóng phiên; SESSION_CYCLE_SECONDS=300 (demo) hoặc 900 (production).
def _nonce_fn_from_env() -> Optional[Callable[[str], int]]:
    """WEB3_RPC_URL đặt -> đọc `userNonces(trader)` của hợp đồng đấu giá; không đặt -> bỏ kiểm."""
    rpc = os.environ.get("WEB3_RPC_URL")
    if not rpc:
        return None
    from web3 import Web3  # import muộn: chỉ cần khi bật kiểm nonce on-chain

    w3 = Web3(Web3.HTTPProvider(rpc, request_kwargs={"timeout": 5}))
    abi = [{"name": "userNonces", "type": "function", "stateMutability": "view",
            "inputs": [{"name": "", "type": "address"}], "outputs": [{"name": "", "type": "uint256"}]}]
    contract = w3.eth.contract(
        address=Web3.to_checksum_address(os.environ.get("AUCTION_CONTRACT_ADDRESS", DEFAULT_AUCTION_CONTRACT)),
        abi=abi,
    )
    return lambda trader: contract.functions.userNonces(Web3.to_checksum_address(trader)).call()


# ORACLE_CHECK_ENABLED=false tắt chặn giá ngoài dải (mặc định bật, ±ORACLE_DEVIATION_PCT, mặc định 0.20).
# WEB3_RPC_URL: bật kiểm nonce lệnh >= userNonces on-chain.
def _app_from_env() -> FastAPI:
    db_path = os.environ.get("ENGINE_DB_PATH") or None
    if db_path and db_path != ":memory:":
        os.makedirs(os.path.dirname(os.path.abspath(db_path)), exist_ok=True)
    oracle_on = os.environ.get("ORACLE_CHECK_ENABLED", "true").strip().lower() not in ("0", "false", "no")
    return create_app(
        admin_key=os.environ.get("MATCHING_API_KEY") or None,
        oracle=CarbonOracleAgent() if oracle_on else None,
        onchain_nonce_fn=_nonce_fn_from_env(),
        db_path=db_path,
        auto_scheduler=os.environ.get("AUTO_SCHEDULER_ENABLED", "").strip().lower() in ("1", "true", "yes"),
        cycle_seconds=int(os.environ.get("SESSION_CYCLE_SECONDS", DEFAULT_CYCLE_SECONDS)),
    )


app = _app_from_env()
