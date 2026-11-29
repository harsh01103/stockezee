"""Research: do longer holding periods help?

Part 1. Engine signals held longer: does the index move the signal's way by the close, and by
        the next recorded day's close?
Part 2. NIFTY iron condors opened at 10:30 and held to expiry (cash-settled at intrinsic value
        from the recorded index close), with entry at bid/ask plus slippage and charges. Trades
        that share an expiry are not independent, so results are also grouped by expiry.

Usage: python -m backtest.swing   -> backtest/results/swing_<time>/report.json
"""
import itertools
import json
import math
from datetime import date, datetime

import numpy as np
import polars as pl

from backtest import data, engine, execution
from backtest.premium import Day, LOT, STEP, stats

ENTRY_IST = 10 * 60 + 30
STT_ON_EXERCISE = 0.00125  # on intrinsic value of long options that settle in the money
GRID = {"short_off": [2, 4, 6], "wing": [1, 2, 3], "min_dte": [1, 2, 4], "max_dte": [3, 7]}


def tstat(x):
    x = np.asarray(x, dtype=float)
    return round(float(x.mean() / (x.std(ddof=1) / math.sqrt(len(x)))), 2) if len(x) > 2 and x.std(ddof=1) > 0 else None


def signal_direction(days, closes):
    rows = []
    for i, d in enumerate(days):
        c = pl.read_parquet(engine.SIGNAL_DIR / f"{d}.parquet")
        if not c.height:
            continue
        c = c.filter(~pl.col("_engine").str.starts_with("Mean Reversion")).unique(subset=["_minute", "underlying", "option_type"])
        nxt = days[i + 1] if i + 1 < len(days) else None
        for u, k, s0 in c.select(["underlying", "option_type", "spot"]).iter_rows():
            sign = 1 if k == "CE" else -1
            row = {"day": d, "to_close": sign * (closes[d][u] / s0 - 1) * 1e4}
            if nxt and (date.fromisoformat(nxt) - date.fromisoformat(d)).days <= 4:
                row["to_next_close"] = sign * (closes[nxt][u] / s0 - 1) * 1e4
            rows.append(row)
    df = pl.DataFrame(rows)
    out = {}
    for col in ("to_close", "to_next_close"):
        x = df.filter(pl.col(col).is_not_null())
        by_day = x.group_by("day").agg(pl.col(col).mean())[col].to_numpy()
        out[col] = {"signals": x.height, "avg_move_bp": round(float(x[col].mean()), 2),
                    "right_pct": round(float((x[col] > 0).mean() * 100), 1), "t_stat_by_day": tstat(by_day)}
    return out


def condor(loaded, closes, entry_day, expiry, cfg):
    d = loaded[entry_day]
    u, lot, step = "NIFTY", LOT["NIFTY"], STEP["NIFTY"]
    m0 = d.minute(ENTRY_IST)
    spot = d.spot.get(u, {}).get(m0)
    if not spot:
        return None
    atm = round(spot / step) * step
    legs = [(atm + cfg["short_off"] * step, "CE", -1), (atm - cfg["short_off"] * step, "PE", -1),
            (atm + (cfg["short_off"] + cfg["wing"]) * step, "CE", 1), (atm - (cfg["short_off"] + cfg["wing"]) * step, "PE", 1)]
    credit, costs = 0.0, 0.0
    for k, t, sign in legs:
        book = d.all_books.get((u, expiry, float(k), t))
        q = next((book[m0 - b] for b in range(4) if book and (m0 - b) in book), None)
        price = (execution.sell_price(q[1], q[2]) if sign < 0 else execution.buy_price(q[1], q[2])) if q else None
        if price is None:
            return None
        credit += -sign * price
        costs += execution.charges(price, lot, is_buy=sign > 0)
    if credit <= 0:
        return None
    settle = closes[expiry][u]
    value = 0.0
    for k, t, sign in legs:
        intrinsic = max(0.0, settle - k) if t == "CE" else max(0.0, k - settle)
        value += -sign * intrinsic
        if sign > 0:
            costs += intrinsic * lot * STT_ON_EXERCISE
    return (credit - value) * lot - costs


def main():
    days = data.recorded_days()
    loaded, closes = {}, {}
    for dname in days:
        d = Day(dname)
        df = data.load_day(dname)
        opt = df.filter(pl.col("strike") > 0)
        d.all_books = {(u, e, float(k), t): {r[0]: r[1:] for r in g.select(["minute", "ltp", "bid", "ask"]).iter_rows()}
                       for (u, e, k, t), g in opt.partition_by(["underlying", "expiry", "strike", "option_type"], as_dict=True).items()}
        d.expiries = sorted(opt.filter(pl.col("underlying") == "NIFTY")["expiry"].unique().to_list())
        loaded[dname] = d
        closes[dname] = {u: s[max(s)] for u, s in d.spot.items()}

    report = {"run_at": datetime.now().isoformat(timespec="seconds"),
              "signals_held_longer": signal_direction(days, closes), "condor_to_expiry": {}}

    results = []
    for values in itertools.product(*GRID.values()):
        cfg = dict(zip(GRID, values))
        if cfg["min_dte"] > cfg["max_dte"]:
            continue
        trades = []
        for dname in days:
            for e in loaded[dname].expiries:
                dte = (date.fromisoformat(e) - date.fromisoformat(dname)).days
                if e in closes and cfg["min_dte"] <= dte <= cfg["max_dte"]:
                    p = condor(loaded, closes, dname, e, cfg)
                    if p is not None:
                        trades.append({"entry": dname, "expiry": e, "net": p})
        if len(trades) < 5:
            continue
        by_exp = {}
        for t in trades:
            by_exp.setdefault(t["expiry"], []).append(t["net"])
        cycle_means = [float(np.mean(v)) for v in by_exp.values()]
        results.append({"settings": cfg, **stats([t["net"] for t in trades]), "expiry_cycles": len(by_exp),
                        "cycles_profitable": int(sum(m > 0 for m in cycle_means)),
                        "avg_per_cycle": round(float(np.mean(cycle_means)), 1), "t_stat_by_cycle": tstat(cycle_means),
                        "worst_cycle": round(min(cycle_means), 0)})
    results.sort(key=lambda r: -(r["t_stat_by_cycle"] or -99))
    report["condor_to_expiry"] = {
        "unit": "rupees per lot after charges; one trade per entry day per expiry",
        "settings_tested": len(results), "settings_profitable": int(sum(r["net"] > 0 for r in results)),
        "median_avg_per_trade": round(float(np.median([r["avg"] for r in results])), 1) if results else None,
        "expiries_available": sorted({e for d in days for e in loaded[d].expiries if e in closes}),
        "best_by_cycle_t_stat": results[:8], "worst": results[-3:],
    }
    out = engine.RESULTS_DIR / f"swing_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
