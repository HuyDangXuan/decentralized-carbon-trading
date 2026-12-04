"""Chạy lại toàn bộ Thực nghiệm C (P3.4) theo từng cấu hình (m, k), song song có giới hạn.

Mỗi cấu hình ghi vào parts/m{m}_k{k}/exp_c_raw.csv (dùng --resume nên chạy lại được sau khi ngắt).
Giới hạn BLAS 1 luồng/tiến trình để tránh hết RAM khi chạy song song.
Dùng: python run_all.py [--workers 3]
"""
import argparse
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
SIM = HERE.parents[1]
CONFIGS = [(m, k, r) for m in (64, 32, 16, 8, 4, 2) for k in ("0.5", "1") for r in ("pair", "marginal", "kda")]  # nặng trước


def run(cfg):
    m, k, r = cfg
    d = HERE / "parts" / f"m{m}_k{k}_{r}"
    d.mkdir(parents=True, exist_ok=True)
    env = {**os.environ, "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1", "MKL_NUM_THREADS": "1",
           "PYTHONIOENCODING": "utf-8"}
    logs = HERE / "logs"
    logs.mkdir(exist_ok=True)
    t0 = time.time()
    with open(logs / f"m{m}_k{k}_{r}.out", "w", encoding="utf-8") as out, \
         open(logs / f"m{m}_k{k}_{r}.err", "w", encoding="utf-8") as err:
        rc = subprocess.call([sys.executable, "-u", "run_experiment_c.py", "--m", str(m), "--k", k, "--rule", r,
                              "--out", str(d), "--resume"], cwd=SIM, env=env, stdout=out, stderr=err)
    print(f"m={m} k={k} {r} rc={rc} {time.time() - t0:.0f}s", flush=True)
    return rc


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--missing-only", action="store_true", help="chỉ chạy cấu hình chưa có dòng kết quả")
    a = p.parse_args()
    todo = CONFIGS
    if a.missing_only:
        def has_row(c):
            f = HERE / "parts" / f"m{c[0]}_k{c[1]}_{c[2]}" / "exp_c_raw.csv"
            return f.is_file() and len(f.read_text(encoding="utf-8").strip().splitlines()) > 1
        todo = [c for c in CONFIGS if not has_row(c)]
        print("cần chạy:", todo, flush=True)
    with ThreadPoolExecutor(a.workers) as ex:
        rcs = list(ex.map(run, todo))
    print("ALL DONE", rcs)
    sys.exit(max(rcs))
