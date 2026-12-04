"""Kiểm thử P3.1: lưu SQLite + khôi phục sau restart (NFR-09) và bộ lập lịch phiên tự động (FR-06)."""

import asyncio
import os
import shutil
import sqlite3
import sys
import tempfile
import time
import unittest

_ENGINE_DIR = os.path.dirname(os.path.abspath(__file__))
if _ENGINE_DIR not in sys.path:
    sys.path.insert(0, _ENGINE_DIR)

try:
    from fastapi.testclient import TestClient

    import api_service
    from auction_agent import DoubleAuctionAgent

    HAVE_DEPS = True
except ImportError:  # pragma: no cover
    HAVE_DEPS = False

CYCLE = 300
NOW = 1_000_000_100.0  # elapsed = 200 trong chu kỳ 300 -> đang Call Phase
FUTURE = 2_000_000_000
ALICE = "0x" + "a1" * 20
BOB = "0x" + "b2" * 20
CAROL = "0x" + "c3" * 20


def oid(n: int) -> str:
    return "0x" + f"{n:064x}"


@unittest.skipUnless(HAVE_DEPS, "cần fastapi, eth-account, httpx")
class TestPersistence(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.db = os.path.join(self.tmp, "engine.db")
        self.clock = [NOW]
        self.apps = []
        self.client = self.boot()

    def tearDown(self):
        for app in self.apps:
            if app.state.store:
                app.state.store.close()
        shutil.rmtree(self.tmp, ignore_errors=True)

    # ---- tiện ích
    def boot(self, **kw):
        """Tạo app mới trên cùng file DB = mô phỏng tắt server và bật lại."""
        now = lambda: self.clock[0]
        app = api_service.create_app(
            agent=DoubleAuctionAgent(now_fn=now), verify_signatures=False, now_fn=now,
            db_path=self.db, cycle_seconds=CYCLE, **kw,
        )
        self.apps.append(app)
        self.app = app
        return TestClient(app)

    def restart(self, **kw):
        self.app.state.store.close()
        self.apps.remove(self.app)
        self.client = self.boot(**kw)
        return self.client

    def place(self, n, trader, side, price, amount, token=101, nonce=0, deadline=FUTURE, tif="GTC"):
        body = {
            "order": {"orderId": oid(n), "trader": trader, "orderType": side, "tokenId": token,
                      "amount": amount, "pricePerUnit": price, "nonce": nonce, "deadline": deadline},
            "signature": "0x", "time_in_force": tif,
        }
        r = self.client.post("/api/v1/orders", json=body)
        self.assertEqual(r.status_code, 201, r.text)

    def run_session(self, token=101):
        r = self.client.post("/api/v1/sessions/run", json={"tokenId": token})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def tick(self):
        return asyncio.run(self.app.state.scheduler_tick())

    # ---- lưu trữ
    def test_wal_mode_enabled(self):
        self.assertEqual(self.app.state.store.journal_mode().lower(), "wal")

    def test_default_is_in_memory(self):
        app = api_service.create_app(verify_signatures=False)
        self.assertIsNone(app.state.store)

    def test_restart_keeps_orderbook_orders_and_session_id(self):
        """Tiêu chí nghiệm thu: 2 lệnh đối ứng, tắt/bật lại, sổ lệnh và /orders còn nguyên, session_id không về 1."""
        self.place(1, ALICE, 0, 15_000_000, 10)
        self.place(2, BOB, 1, 14_000_000, 4)
        self.run_session()  # phiên 1: khớp 4, lệnh 1 còn 6 (ROLLED_OVER)
        self.place(3, BOB, 1, 16_000_000, 3)
        book_before = self.client.get("/api/v1/orderbook/101").json()
        orders_before = self.client.get(f"/api/v1/orders?trader={ALICE}").json()

        self.restart()
        self.assertEqual(self.client.get("/api/v1/orderbook/101").json(), book_before)
        self.assertEqual(self.client.get(f"/api/v1/orders?trader={ALICE}").json(), orders_before)
        cur = self.client.get("/api/v1/sessions/current").json()
        self.assertEqual((cur["last_session_id"], cur["next_session_id"]), (1, 2))
        self.assertEqual(self.run_session()["session_id"], 2)

    def test_order_lifecycle_fields_survive_restart(self):
        self.place(1, ALICE, 0, 15_000_000, 10)
        self.place(2, BOB, 1, 14_000_000, 4)
        self.run_session()
        self.restart()
        got = self.client.get(f"/api/v1/orders/{oid(1)}").json()
        self.assertEqual(
            (got["status"], got["remaining_amount"], got["filled_amount"], got["rollover_count"]),
            ("ROLLED_OVER", 6, 4, 1),
        )
        self.assertEqual(self.client.get(f"/api/v1/orders/{oid(2)}").json()["status"], "FILLED")

    def test_fifo_sequence_continues_after_restart(self):
        self.place(1, ALICE, 1, 10_000_000, 5)
        self.restart()
        self.place(2, BOB, 1, 10_000_000, 5)
        agent = self.app.state.agent
        self.assertLess(agent.get_order(oid(1)).seq, agent.get_order(oid(2)).seq)

    def test_duplicate_order_id_rejected_after_restart(self):
        self.place(1, ALICE, 0, 15_000_000, 1)
        self.restart()
        body = {"order": {"orderId": oid(1), "trader": ALICE, "orderType": 0, "tokenId": 101, "amount": 1,
                          "pricePerUnit": 1, "nonce": 0, "deadline": FUTURE}, "signature": "0x"}
        self.assertEqual(self.client.post("/api/v1/orders", json=body).status_code, 409)

    def test_uint256_values_round_trip(self):
        big = 2**256 - 1
        self.place(1, ALICE, 0, 2**128 - 1, 2**128 - 1, nonce=big, deadline=big)
        self.restart()
        o = self.app.state.agent.get_order(oid(1)).order
        self.assertEqual((o.nonce, o.deadline, o.price, o.amount), (big, big, 2**128 - 1, 2**128 - 1))

    def test_cancel_and_cancel_nonce_survive_restart(self):
        self.place(1, ALICE, 0, 15_000_000, 1)
        self.place(2, ALICE, 0, 15_000_000, 1)
        body = {"signature": "0x", "cancel_nonce": 7, "deadline": FUTURE}
        self.assertEqual(self.client.request("DELETE", f"/api/v1/orders/{oid(1)}", json=body).status_code, 200)
        self.restart()
        self.assertEqual(self.client.get(f"/api/v1/orders/{oid(1)}").json()["status"], "CANCELLED")
        self.assertEqual(self.client.get("/api/v1/orderbook/101").json()["bids"][0]["orders"], 1)
        r = self.client.request("DELETE", f"/api/v1/orders/{oid(2)}", json=body)
        self.assertEqual(r.status_code, 409)  # cancel_nonce 7 của Alice đã dùng trước restart

    def test_matches_have_settlement_status_and_confirm_survives_restart(self):
        self.place(1, ALICE, 0, 15_000_000, 4)
        self.place(2, BOB, 1, 14_000_000, 4)
        self.run_session()
        m = self.client.get("/api/v1/sessions/1/matches").json()["matches"][0]
        self.assertEqual((m["settlement_status"], m["tx_hash"], m["failure_reason"]), ("pending", None, None))
        self.assertTrue(m["tradeHash"].startswith("0x"))

        item = {"tradeHash": m["tradeHash"], "bidOrderId": oid(1), "askOrderId": oid(2), "amount": 4}
        r = self.client.post("/api/v1/settlements/confirm", json={"settlements": [item]})
        self.assertEqual(r.json(), {"accepted": 1, "duplicated": 0})

        self.restart()
        m2 = self.client.get("/api/v1/sessions/1/matches").json()["matches"][0]
        self.assertEqual(m2["settlement_status"], "settled")
        self.assertEqual(self.client.get(f"/api/v1/orders/{oid(1)}").json()["settled_amount"], 4)
        r = self.client.post("/api/v1/settlements/confirm", json={"settlements": [item]})
        self.assertEqual(r.json(), {"accepted": 0, "duplicated": 1})

    def test_failed_settlement_reported(self):
        self.place(1, ALICE, 0, 15_000_000, 4)
        self.place(2, BOB, 1, 14_000_000, 4)
        self.run_session()
        h = self.client.get("/api/v1/sessions/1/matches").json()["matches"][0]["tradeHash"]
        self.app.state.store.mark_failed(h, "InsufficientAllowance", tx_hash="0x" + "ee" * 32)
        m = self.client.get("/api/v1/sessions/1/matches").json()["matches"][0]
        self.assertEqual((m["settlement_status"], m["failure_reason"]), ("failed", "InsufficientAllowance"))

    def test_session_row_written(self):
        self.place(1, ALICE, 0, 15_000_000, 4)
        self.place(2, BOB, 1, 14_000_000, 4)
        self.run_session()
        con = sqlite3.connect(self.db)
        try:
            row = con.execute("SELECT session_id, token_id, total_matched_volume, status FROM sessions").fetchone()
        finally:
            con.close()
        self.assertEqual(row, (1, "101", "4", "CLOSED"))

    # ---- GET /orders
    def test_list_orders_filters_and_validates(self):
        self.place(1, ALICE, 0, 15_000_000, 1, token=101)
        self.place(2, ALICE, 0, 15_000_000, 1, token=202)
        self.place(3, BOB, 1, 15_000_000, 1, token=101)
        all_alice = self.client.get(f"/api/v1/orders?trader={ALICE.upper().replace('0X', '0x')}").json()
        self.assertEqual([o["orderId"] for o in all_alice["orders"]], [oid(1), oid(2)])
        only_101 = self.client.get(f"/api/v1/orders?trader={ALICE}&tokenId=101").json()
        self.assertEqual([o["orderId"] for o in only_101["orders"]], [oid(1)])
        self.assertEqual(self.client.get("/api/v1/orders").status_code, 400)
        self.assertEqual(self.client.get("/api/v1/orders?trader=0x123").status_code, 400)

    # ---- scheduler
    def test_scheduler_runs_once_per_cycle_after_cutoff(self):
        self.place(1, ALICE, 0, 15_000_000, 2)
        self.place(2, BOB, 1, 14_000_000, 1)
        self.assertEqual(self.tick(), [])  # elapsed 200 < 270: còn Call Phase
        self.clock[0] = NOW + 75  # elapsed 275
        self.assertEqual(self.tick(), [101])
        self.assertEqual(self.app.state.agent.session_id, 1)
        self.assertEqual(self.tick(), [])  # cùng chu kỳ: không chạy lại
        self.place(3, BOB, 1, 14_000_000, 1)
        self.clock[0] = NOW + 75 + CYCLE
        self.assertEqual(self.tick(), [101])
        self.assertEqual(self.app.state.agent.session_id, 2)
        self.assertEqual(self.client.get(f"/api/v1/orders/{oid(1)}").json()["status"], "FILLED")

    def test_scheduler_only_tokens_with_active_orders(self):
        self.place(1, ALICE, 0, 15_000_000, 1, token=101)
        self.place(2, CAROL, 1, 15_000_000, 1, token=303)
        self.clock[0] = NOW + 75
        self.assertEqual(self.tick(), [101, 303])
        self.assertEqual(self.app.state.agent.session_id, 2)  # mỗi token một phiên
        self.clock[0] = NOW + 75 + CYCLE
        # IOC không có; GTC chưa khớp nên vẫn ROLLED_OVER -> vẫn chạy. Hủy hết thì không chạy.
        agent = self.app.state.agent
        for n in (1, 2):
            agent.cancel_order(oid(n))
        self.assertEqual(self.tick(), [])

    def test_scheduler_does_not_rerun_cycle_after_restart(self):
        self.place(1, ALICE, 0, 15_000_000, 1)
        self.clock[0] = NOW + 75
        self.assertEqual(self.tick(), [101])
        self.restart()
        self.assertEqual(self.tick(), [])  # chu kỳ này đã chạy trước khi restart
        self.assertEqual(self.app.state.agent.session_id, 1)

    def test_background_scheduler_runs_in_lifespan(self):
        self.place(1, ALICE, 0, 15_000_000, 1)
        self.place(2, BOB, 1, 15_000_000, 1)
        self.clock[0] = NOW + 75
        self.restart(auto_scheduler=True, scheduler_poll_seconds=0.01)
        with self.client:
            deadline = time.time() + 5
            while self.app.state.agent.session_id == 0 and time.time() < deadline:
                time.sleep(0.02)
        self.assertEqual(self.app.state.agent.session_id, 1)
        self.assertEqual(self.app.state.agent.get_order(oid(1)).status.value, "FILLED")

    def test_current_session_uses_cycle_seconds(self):
        self.clock[0] = 9_000_000  # 9_000_000 % 900 = 0
        app = api_service.create_app(verify_signatures=False, now_fn=lambda: self.clock[0], cycle_seconds=900)
        cur = TestClient(app).get("/api/v1/sessions/current").json()
        self.assertEqual((cur["phase"], cur["duration_seconds"], cur["cutoff_at"]), ("CALL", 900, 9_000_810))

    def test_cycle_seconds_validated(self):
        with self.assertRaises(ValueError):
            api_service.create_app(cycle_seconds=5)


if __name__ == "__main__":
    unittest.main()
