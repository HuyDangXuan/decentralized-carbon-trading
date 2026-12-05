"""Tổng hợp Thực nghiệm C (P3.4) từ CSV thô: ghép các phần, tính độ dốc log–log kèm CI 95%, vẽ biểu đồ.

Đầu vào:  <run_dir>/parts/*/exp_c_raw.csv (mỗi phần do run_experiment_c.py ghi cho một (m, k, rule))
Đầu ra (trong <run_dir>):
  exp_c_raw.csv          toàn bộ dòng, sắp theo k, rule, m
  exp_c_slopes.csv       độ dốc OLS log(loss) ~ log(m) cho từng (k, rule) và từng dải m
  exp_c_loss_loglog.png/.svg  loss theo m (log–log), thanh sai số CI 95% của loss, 300 DPI
  strategies/            gom các file strategy_k*_m*_*.npz (đầu vào cho run_experiment_c_multiunit.py)

Mọi số trong báo cáo phải tính lại được từ exp_c_raw.csv bằng script này.
Dải m: "all" = mọi m có trong dữ liệu; "converged" = chỉ các cấu hình `converged = True`;
"4-32" để so với số cũ của spec.

Dùng: python aggregate_experiment_c.py results/exp_c_full
"""

import argparse
import csv
import shutil
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_experiment_c import fit_log_log_ols  # noqa: E402

RANGES = {"all": None, "4-32": (4, 32), "4-64": (4, 64), "8-64": (8, 64)}


def load(run_dir: Path) -> list:
    rows, header = [], None
    for f in sorted((run_dir / "parts").glob("*/exp_c_raw.csv")):
        with open(f, encoding="utf-8") as fh:
            r = csv.DictReader(fh)
            header = header or r.fieldnames
            rows.extend(r)
    if not rows:
        sys.exit(f"không có dữ liệu trong {run_dir / 'parts'}")
    key = lambda x: (float(x["k"]), x["rule"], int(x["m"]))
    seen = {}
    for x in rows:  # nếu một cấu hình xuất hiện hai lần (chạy lại), giữ dòng sau cùng
        seen[key(x)] = x
    return header, [seen[k] for k in sorted(seen)]


def slopes(rows: list) -> list:
    out = []
    groups = sorted({(float(x["k"]), x["rule"]) for x in rows})
    for k, rule in groups:
        g = [x for x in rows if float(x["k"]) == k and x["rule"] == rule]
        for name, rng in RANGES.items():
            for only_conv in (False, True):
                sel = [x for x in g if (rng is None or rng[0] <= int(x["m"]) <= rng[1])
                       and (not only_conv or x["converged"] == "True")]
                ms = [int(x["m"]) for x in sel]
                fit = fit_log_log_ols(ms, [float(x["loss"]) for x in sel])
                out.append({
                    "k": f"{k:g}", "rule": rule, "m_range": name, "converged_only": only_conv,
                    "m_used": " ".join(map(str, ms)), "n": len(ms),
                    "slope": "" if fit["slope"] is None else f"{fit['slope']:.4f}",
                    "ci95_half": "" if fit["ci_half"] is None else f"{fit['ci_half']:.4f}",
                    "ci95_low": "" if fit["ci_low"] is None else f"{fit['ci_low']:.4f}",
                    "ci95_high": "" if fit["ci_high"] is None else f"{fit['ci_high']:.4f}",
                    "r_squared": "" if fit["r_squared"] is None else f"{fit['r_squared']:.4f}",
                    "note": fit["msg"],
                })
    return out


def plot(rows: list, path_png: Path) -> None:
    ks = sorted({float(x["k"]) for x in rows})
    fig, axes = plt.subplots(1, len(ks), figsize=(6 * len(ks), 4.5), squeeze=False)
    for ax, k in zip(axes[0], ks):
        for rule, marker in (("pair", "o"), ("marginal", "s"), ("kda", "^")):
            g = sorted((x for x in rows if float(x["k"]) == k and x["rule"] == rule), key=lambda x: int(x["m"]))
            if not g:
                continue
            m = [int(x["m"]) for x in g]
            loss = [float(x["loss"]) for x in g]
            err = [float(x["loss_ci95"]) for x in g]
            line = ax.errorbar(m, loss, yerr=err, marker=marker, capsize=3, label=rule)
            # điểm chưa hội tụ: tô rỗng để người đọc thấy ngay
            nc = [(mm, ll) for mm, ll, x in zip(m, loss, g) if x["converged"] != "True"]
            if nc:
                ax.scatter(*zip(*nc), s=120, facecolors="none", edgecolors=line[0].get_color(), linewidths=1.5)
        ax.set_xscale("log", base=2)
        ax.set_yscale("log")
        ax.set_xlabel("m (số người mua = số người bán)")
        ax.set_ylabel("loss = 1 − hiệu quả")
        ax.set_title(f"k = {k:g} (vòng rỗng: chưa hội tụ)")
        ax.grid(True, which="both", alpha=0.3)
        ax.legend()
    fig.tight_layout()
    fig.savefig(path_png, dpi=300)
    fig.savefig(path_png.with_suffix(".svg"))
    plt.close(fig)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("run_dir")
    a = p.parse_args(argv)
    run_dir = Path(a.run_dir)
    header, rows = load(run_dir)
    with open(run_dir / "exp_c_raw.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=header)
        w.writeheader()
        w.writerows(rows)
    sl = slopes(rows)
    with open(run_dir / "exp_c_slopes.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(sl[0]))
        w.writeheader()
        w.writerows(sl)
    plot(rows, run_dir / "exp_c_loss_loglog.png")
    strat = run_dir / "strategies"
    strat.mkdir(exist_ok=True)
    for f in (run_dir / "parts").glob("*/strategies/*.npz"):
        shutil.copy2(f, strat / f.name)
    print(f"{len(rows)} cấu hình; độ dốc -> {run_dir / 'exp_c_slopes.csv'}")
    for s in sl:
        if s["m_range"] == "all" and not s["converged_only"] and s["slope"]:
            print(f"  k={s['k']} {s['rule']:<8} m={s['m_used']}: {s['slope']} ± {s['ci95_half']} (R²={s['r_squared']})")
    nc = [x for x in rows if x["converged"] != "True"]
    print(f"Chưa hội tụ: {len(nc)} cấu hình: " + ", ".join(f"k={x['k']} m={x['m']} {x['rule']}" for x in nc))
    return 0


if __name__ == "__main__":
    sys.exit(main())
