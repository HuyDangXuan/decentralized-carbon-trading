"""
Lưu trữ bền vững cho Matching Engine (NFR-09) bằng `sqlite3` chuẩn, chế độ WAL.

Bốn bảng: `orders`, `sessions`, `matches`, `meta_state`. API ghi write-through sau mỗi thao tác
(đặt/hủy lệnh, chạy phiên, xác nhận settlement); khi khởi động lại, `restore()` nạp lại trạng thái
vào `DoubleAuctionAgent`.

Các số uint128/uint256 (amount, price, nonce, deadline) lưu dạng TEXT vì có thể vượt int64 của SQLite.
"""

import json
import sqlite3
import threading
import time
from typing import Dict, Iterable, List, Optional, Set, Tuple

from auction_agent import DoubleAuctionAgent, OrderRecord, OrderStatus
from order_book import MatchResult, Order, OrderType

SCHEMA = """
CREATE TABLE IF NOT EXISTS orders (
    order_id TEXT PRIMARY KEY,
    trader TEXT NOT NULL,
    order_type TEXT NOT NULL,
    token_id TEXT NOT NULL,
    amount TEXT NOT NULL,
    remaining_amount TEXT NOT NULL,
    filled_amount TEXT NOT NULL,
    settled_amount TEXT NOT NULL,
    price_per_unit TEXT NOT NULL,
    time_in_force TEXT NOT NULL,
    nonce TEXT,
    deadline TEXT,
    status TEXT NOT NULL,
    rollover_count INTEGER NOT NULL,
    seq INTEGER NOT NULL,
    created_at REAL NOT NULL,
    raw_payload_json TEXT,
    signature TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_trader ON orders(trader);
CREATE TABLE IF NOT EXISTS sessions (
    session_id INTEGER PRIMARY KEY,
    token_id TEXT NOT NULL,
    phase TEXT NOT NULL,
    started_at REAL,
    cutoff_at REAL,
    clearing_price TEXT,
    total_matched_volume TEXT NOT NULL,
    status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    seq_in_session INTEGER NOT NULL,
    token_id TEXT NOT NULL,
    bid_order_id TEXT NOT NULL,
    ask_order_id TEXT NOT NULL,
    amount TEXT NOT NULL,
    clearing_price TEXT NOT NULL,
    trade_hash TEXT,
    settlement_status TEXT NOT NULL DEFAULT 'PENDING',
    tx_hash TEXT,
    failure_reason TEXT,
    created_at REAL NOT NULL,
    UNIQUE (session_id, seq_in_session)
);
CREATE INDEX IF NOT EXISTS idx_matches_hash ON matches(trade_hash);
CREATE TABLE IF NOT EXISTS meta_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""

SETTLEMENT_STATUSES = ("PENDING", "SETTLED", "FAILED")


def _int_or_none(v: Optional[str]) -> Optional[int]:
    return None if v is None else int(v)


class EngineStore:
    """Kho SQLite. Một kết nối dùng chung, khóa bằng `threading.Lock` (FastAPI có thể gọi từ threadpool)."""

    def __init__(self, db_path: str):
        self.db_path = db_path
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False, isolation_level=None)
        self._conn.row_factory = sqlite3.Row
        if db_path != ":memory:":
            self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA synchronous=NORMAL")
        self._conn.executescript(SCHEMA)

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def journal_mode(self) -> str:
        return self._conn.execute("PRAGMA journal_mode").fetchone()[0]

    # ------------------------------------------------------------- ghi
    def _tx(self):
        store = self

        class _Tx:
            def __enter__(self_inner):
                store._lock.acquire()
                store._conn.execute("BEGIN IMMEDIATE")
                return store._conn

            def __exit__(self_inner, exc_type, exc, tb):
                try:
                    store._conn.execute("ROLLBACK" if exc_type else "COMMIT")
                finally:
                    store._lock.release()
                return False

        return _Tx()

    @staticmethod
    def _order_row(r: OrderRecord, raw_payload: Optional[dict]) -> tuple:
        o = r.order
        return (
            o.order_id, o.trader_id, o.order_type.value, str(o.token_id), str(o.amount),
            str(r.remaining_amount), str(r.filled_amount), str(r.settled_amount), str(o.price),
            o.time_in_force, None if o.nonce is None else str(o.nonce),
            None if o.deadline is None else str(o.deadline), r.status.value, r.rollover_count, r.seq,
            o.timestamp, None if raw_payload is None else json.dumps(raw_payload), o.signature,
        )

    def save_orders(self, records: Iterable[OrderRecord], raw_payloads: Optional[Dict[str, dict]] = None) -> None:
        """Upsert lệnh. `raw_payload_json` chỉ ghi lần đầu (không bị ghi đè thành NULL khi cập nhật trạng thái)."""
        raw_payloads = raw_payloads or {}
        rows = [self._order_row(r, raw_payloads.get(r.order.order_id)) for r in records]
        if not rows:
            return
        with self._tx() as c:
            c.executemany(
                """INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                   ON CONFLICT(order_id) DO UPDATE SET
                     remaining_amount=excluded.remaining_amount, filled_amount=excluded.filled_amount,
                     settled_amount=excluded.settled_amount, status=excluded.status,
                     rollover_count=excluded.rollover_count""",
                rows,
            )

    def save_session(
        self,
        agent: DoubleAuctionAgent,
        session_id: int,
        token_id: int,
        matches: List[MatchResult],
        trade_hashes: List[Optional[str]],
        touched: Iterable[OrderRecord],
        started_at: Optional[float],
        cutoff_at: Optional[float],
    ) -> None:
        """Ghi một phiên đã đóng, các match của nó, các lệnh bị ảnh hưởng và last_session_id trong MỘT giao dịch."""
        prices = {int(m.clearing_price) for m in matches}
        clearing = str(prices.pop()) if len(prices) == 1 else (None if not prices else "MULTI")
        volume = sum(m.amount for m in matches)
        now = time.time()
        order_rows = [self._order_row(r, None) for r in touched]
        with self._tx() as c:
            c.execute(
                "INSERT OR REPLACE INTO sessions VALUES (?,?,?,?,?,?,?,?)",
                (session_id, str(token_id), "CLOSED", started_at, cutoff_at, clearing, str(volume), "CLOSED"),
            )
            c.executemany(
                """INSERT OR REPLACE INTO matches
                   (session_id, seq_in_session, token_id, bid_order_id, ask_order_id, amount, clearing_price,
                    trade_hash, settlement_status, created_at)
                   VALUES (?,?,?,?,?,?,?,?, 'PENDING', ?)""",
                [
                    (session_id, i, str(m.token_id), m.bid_order_id, m.ask_order_id, str(m.amount),
                     str(int(m.clearing_price)), h, now)
                    for i, (m, h) in enumerate(zip(matches, trade_hashes))
                ],
            )
            if order_rows:
                c.executemany(
                    """INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                       ON CONFLICT(order_id) DO UPDATE SET
                         remaining_amount=excluded.remaining_amount, filled_amount=excluded.filled_amount,
                         settled_amount=excluded.settled_amount, status=excluded.status,
                         rollover_count=excluded.rollover_count""",
                    order_rows,
                )
            c.execute(
                "INSERT OR REPLACE INTO meta_state VALUES ('last_session_id', ?)", (str(agent.session_id),)
            )

    def mark_settled(self, trade_hashes: Iterable[str], tx_hash: Optional[str] = None) -> None:
        with self._tx() as c:
            c.executemany(
                "UPDATE matches SET settlement_status='SETTLED', tx_hash=COALESCE(?, tx_hash), failure_reason=NULL "
                "WHERE trade_hash=?",
                [(tx_hash, h) for h in trade_hashes],
            )

    def mark_failed(self, trade_hash: str, reason: str, tx_hash: Optional[str] = None) -> None:
        with self._tx() as c:
            c.execute(
                "UPDATE matches SET settlement_status='FAILED', failure_reason=?, tx_hash=COALESCE(?, tx_hash) "
                "WHERE trade_hash=? AND settlement_status != 'SETTLED'",
                (reason, tx_hash, trade_hash),
            )

    def set_meta(self, key: str, value) -> None:
        with self._tx() as c:
            c.execute("INSERT OR REPLACE INTO meta_state VALUES (?, ?)", (key, json.dumps(value)))

    # -------------------------------------------------------------- đọc
    def get_meta(self, key: str, default=None):
        with self._lock:
            row = self._conn.execute("SELECT value FROM meta_state WHERE key=?", (key,)).fetchone()
        if row is None:
            return default
        try:
            return json.loads(row[0])
        except ValueError:
            return row[0]

    def match_rows(self, session_id: int) -> List[sqlite3.Row]:
        with self._lock:
            return self._conn.execute(
                "SELECT * FROM matches WHERE session_id=? ORDER BY seq_in_session", (session_id,)
            ).fetchall()

    def restore(self, agent: DoubleAuctionAgent) -> Tuple[Set[Tuple[str, int]], Set[str]]:
        """Nạp toàn bộ trạng thái vào `agent` (phải đang rỗng). Trả về (used_cancel_nonces, confirmed_hashes)."""
        if agent._records or agent.matches or agent.session_id:
            raise RuntimeError("restore() requires an empty agent")
        with self._lock:
            orders = self._conn.execute("SELECT * FROM orders ORDER BY seq").fetchall()
            matches = self._conn.execute("SELECT * FROM matches ORDER BY session_id, seq_in_session").fetchall()
            sessions = self._conn.execute("SELECT session_id FROM sessions").fetchall()
        for row in orders:
            order = Order(
                order_id=row["order_id"],
                trader_id=row["trader"],
                order_type=OrderType(row["order_type"]),
                token_id=int(row["token_id"]),
                amount=int(row["amount"]),
                price=int(row["price_per_unit"]),
                timestamp=row["created_at"],
                signature=row["signature"],
                time_in_force=row["time_in_force"],
                deadline=_int_or_none(row["deadline"]),
                nonce=_int_or_none(row["nonce"]),
            )
            agent._records[order.order_id] = OrderRecord(
                order=order,
                seq=row["seq"],
                remaining_amount=int(row["remaining_amount"]),
                rollover_count=row["rollover_count"],
                filled_amount=int(row["filled_amount"]),
                settled_amount=int(row["settled_amount"]),
                status=OrderStatus(row["status"]),
            )
        agent._next_seq = (orders[-1]["seq"] + 1) if orders else 1
        for s in sessions:
            agent.matches.setdefault(s["session_id"], [])
        for m in matches:
            agent.matches.setdefault(m["session_id"], []).append(
                MatchResult(
                    bid_order_id=m["bid_order_id"],
                    ask_order_id=m["ask_order_id"],
                    token_id=int(m["token_id"]),
                    amount=int(m["amount"]),
                    clearing_price=int(m["clearing_price"]),
                    timestamp=m["created_at"],
                    session_id=m["session_id"],
                )
            )
        agent.session_id = int(self.get_meta("last_session_id", 0))
        cancel = {(t, int(n)) for t, n in self.get_meta("used_cancel_nonces", [])}
        confirmed = set(self.get_meta("confirmed_hashes", []))
        return cancel, confirmed
