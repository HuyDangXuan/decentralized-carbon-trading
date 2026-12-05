"""Stress test Matching Engine (P3.4): NFR-01 (>= 1.000 lệnh/giây) và NFR-03 (p95 POST /orders <= 150 ms).

Phần 1 (thông lượng khớp lệnh thuần): nạp N lệnh vào `DoubleAuctionAgent` rồi chạy một phiên,
N ∈ {1.000, 5.000, 10.000}, lặp `--repeats` lần, báo trung vị. Thông lượng = N / (thời gian nạp + khớp).

Phần 2 (độ trễ API đầu-cuối): chạy uvicorn thật trên 127.0.0.1 (SQLite WAL + Oracle ±20% + ecrecover bật),
gửi `POST /api/v1/orders` đã ký sẵn (thời gian ký là phía ví, không tính) qua HTTP:
tuần tự và đồng thời (`--concurrency`). Đo p50/p95/p99 phía client.

Chạy:  python scripts/benchmark_engine_load.py [--api-orders 2000] [--concurrency 20]
Ra:    system_agents/matching_engine/simulation/results/engine_load_benchmark.json (+ _latency_raw.csv)
Khóa ký là khóa kiểm thử sinh ngẫu nhiên tại chỗ, không phải ví thật.
"""

import argparse
import asyncio
import csv
import json
import os
import platform
import random
import socket
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / "system_agents" / "matching_engine"
OUT_DIR = ENGINE / "simulation" / "results"
sys.path.insert(0, str(ENGINE))

import httpx  # noqa: E402
from eth_account import Account  # noqa: E402
from eth_account.messages import encode_typed_data  # noqa: E402

from auction_agent import DoubleAuctionAgent  # noqa: E402
from order_book import Order, OrderType  # noqa: E402

REF = 14_500_000  # giá tham chiếu lô #101 (micro-USDC)
CONTRACT = "0x6Ee8284848Cf08527175a321fF4B5C5b7e61c46f"


def pct(values, q):
    s = sorted(values)
    i = min(len(s) - 1, max(0, int(round(q / 100 * (len(s) - 1)))))
    return s[i]


# ---------------------------------------------------------------- phần 1
def bench_matching(n: int, repeats: int, seed: int) -> dict:
    runs = []
    for r in range(repeats):
        rng = random.Random(seed + r)
        orders = []
        for i in range(n):
            side = OrderType.BID if i % 2 == 0 else OrderType.ASK
            price = REF + rng.randint(-2_000_000, 2_000_000)
            orders.append(Order(f"o{i}", f"t{i % 997}", side, 101, rng.randint(1, 50), price))
        agent = DoubleAuctionAgent()
        t0 = time.perf_counter()
        for o in orders:
            agent.submit_order(o)
        t1 = time.perf_counter()
        matches = agent.run_periodic_double_auction(101)
        t2 = time.perf_counter()
        runs.append({"submit_s": t1 - t0, "match_s": t2 - t1, "total_s": t2 - t0, "matches": len(matches)})
    med = statistics.median(x["total_s"] for x in runs)
    return {
        "orders": n,
        "repeats": repeats,
        "median_total_s": med,
        "median_submit_s": statistics.median(x["submit_s"] for x in runs),
        "median_match_s": statistics.median(x["match_s"] for x in runs),
        "orders_per_second": n / med,
        "matches_last_run": runs[-1]["matches"],
    }


# ---------------------------------------------------------------- phần 2
def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def signed_orders(count: int, seed: int) -> list:
    rng = random.Random(seed)
    keys = [Account.create() for _ in range(20)]
    domain = {"name": "EPU Carbon Double Auction", "version": "2.0", "chainId": 80002, "verifyingContract": CONTRACT}
    types = {"Order": [
        {"name": "orderId", "type": "bytes32"}, {"name": "trader", "type": "address"},
        {"name": "orderType", "type": "uint8"}, {"name": "tokenId", "type": "uint256"},
        {"name": "amount", "type": "uint128"}, {"name": "pricePerUnit", "type": "uint128"},
        {"name": "nonce", "type": "uint256"}, {"name": "deadline", "type": "uint256"},
    ]}
    deadline = int(time.time()) + 86_400
    bodies = []
    for i in range(count):
        acct = keys[i % len(keys)]
        msg = {"orderId": "0x" + os.urandom(32).hex(), "trader": acct.address, "orderType": i % 2,
               "tokenId": 101, "amount": rng.randint(1, 50),
               "pricePerUnit": REF + rng.randint(-2_000_000, 2_000_000), "nonce": 0, "deadline": deadline}
        sig = acct.sign_message(encode_typed_data(domain_data=domain, message_types=types, message_data=msg)).signature
        bodies.append({"order": msg, "signature": "0x" + sig.hex().removeprefix("0x")})
    return bodies


async def fire(client, bodies, concurrency):
    sem = asyncio.Semaphore(concurrency)
    lat, codes = [], {}

    async def one(b):
        async with sem:
            t0 = time.perf_counter()
            r = await client.post("/api/v1/orders", json=b)
            lat.append((time.perf_counter() - t0) * 1000)
            codes[r.status_code] = codes.get(r.status_code, 0) + 1

    t0 = time.perf_counter()
    await asyncio.gather(*(one(b) for b in bodies))
    return lat, codes, time.perf_counter() - t0


def bench_api(n: int, concurrency: int, seed: int) -> tuple:
    bodies = signed_orders(2 * n + 50, seed)
    tmp = tempfile.mkdtemp()
    port = free_port()
    env = {**os.environ, "ENGINE_DB_PATH": os.path.join(tmp, "bench.db"), "AUTO_SCHEDULER_ENABLED": "false",
           "ORACLE_CHECK_ENABLED": "true", "AUCTION_CONTRACT_ADDRESS": CONTRACT, "PYTHONIOENCODING": "utf-8"}
    env.pop("WEB3_RPC_URL", None)
    env.pop("MATCHING_API_KEY", None)
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "api_service:app", "--host", "127.0.0.1", "--port", str(port),
         "--log-level", "warning"],
        cwd=str(ENGINE), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
    )
    base = f"http://127.0.0.1:{port}"
    try:
        for _ in range(100):
            try:
                if httpx.get(base + "/api/v1/orderbook/101", timeout=1).status_code == 200:
                    break
            except httpx.HTTPError:
                time.sleep(0.1)
        else:
            raise RuntimeError("uvicorn did not start: " + proc.stderr.read().decode(errors="replace")[-2000:])

        async def run():
            limits = httpx.Limits(max_connections=concurrency, max_keepalive_connections=concurrency)
            async with httpx.AsyncClient(base_url=base, timeout=30, limits=limits) as c:
                await fire(c, bodies[:50], 1)  # warm-up, không tính
                seq = await fire(c, bodies[50:50 + n], 1)
                conc = await fire(c, bodies[50 + n:], concurrency)
                return seq, conc

        seq, conc = asyncio.run(run())
    finally:
        proc.terminate()
        proc.wait(timeout=10)

    def summary(name, res, conc_level):
        lat, codes, wall = res
        return {
            "mode": name, "concurrency": conc_level, "requests": len(lat), "status_codes": codes,
            "p50_ms": pct(lat, 50), "p95_ms": pct(lat, 95), "p99_ms": pct(lat, 99), "max_ms": max(lat),
            "mean_ms": statistics.fmean(lat), "throughput_rps": len(lat) / wall,
        }

    raw = [("sequential", x) for x in seq[0]] + [(f"concurrent_{concurrency}", x) for x in conc[0]]
    return [summary("sequential", seq, 1), summary("concurrent", conc, concurrency)], raw


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--sizes", default="1000,5000,10000")
    p.add_argument("--repeats", type=int, default=5)
    p.add_argument("--api-orders", type=int, default=2000)
    p.add_argument("--concurrency", type=int, default=20)
    p.add_argument("--seed", type=int, default=20261204)
    p.add_argument("--out", default=str(OUT_DIR / "engine_load_benchmark.json"))
    a = p.parse_args(argv)

    matching = [bench_matching(int(n), a.repeats, a.seed) for n in a.sizes.split(",")]
    for m in matching:
        print(f"[match] N={m['orders']:>6}: {m['orders_per_second']:>10.0f} lệnh/s "
              f"(nạp {m['median_submit_s']*1000:.1f} ms, khớp {m['median_match_s']*1000:.1f} ms)")
    api, raw = bench_api(a.api_orders, a.concurrency, a.seed)
    for s in api:
        print(f"[api] {s['mode']:<10} c={s['concurrency']:<3} p50={s['p50_ms']:.1f} p95={s['p95_ms']:.1f} "
              f"p99={s['p99_ms']:.1f} ms, {s['throughput_rps']:.0f} req/s, codes={s['status_codes']}")

    nfr01 = min(m["orders_per_second"] for m in matching) >= 1000
    nfr03 = all(s["p95_ms"] <= 150 for s in api)
    result = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "machine": {"platform": platform.platform(), "python": platform.python_version(),
                    "processor": platform.processor(), "cpu_count": os.cpu_count(),
                    "eth_keys_backend": type(__import__("eth_keys.backends", fromlist=["x"]).get_backend()).__name__},
        "params": vars(a),
        "matching": matching,
        "api_post_orders": api,
        "nfr01_orders_per_second_ge_1000": nfr01,
        "nfr03_p95_le_150ms": nfr03,
        "notes": "Phần 2 đo qua HTTP thật tới uvicorn 1 worker, gồm ecrecover + Oracle + ghi SQLite (WAL). "
                 "Không gồm kiểm nonce on-chain (WEB3_RPC_URL tắt) vì phụ thuộc độ trễ RPC.",
    }
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    with open(out.with_name(out.stem + "_latency_raw.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["mode", "latency_ms"])
        w.writerows((m, f"{x:.3f}") for m, x in raw)
    print(f"NFR-01 {'ĐẠT' if nfr01 else 'KHÔNG ĐẠT'}; NFR-03 {'ĐẠT' if nfr03 else 'KHÔNG ĐẠT'} -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
