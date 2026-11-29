"""Research: expiry-day NIFTY iron condor, looking for less risk per rupee of expected profit.

Varies entry time, distance of the short strikes, wing width and an index-based stop (close all
four legs at bid/ask when the index comes within `stop_buffer` points of a short strike; a
negative value means that many points beyond it; 999 in the output means no stop).
Without a stop the position is settled at intrinsic value from the recorded close.

For each setting: trades, wins, average net, worst recorded day, the largest possible loss
(wing breached, no stop) and the ratio of that loss to the average net.

Usage: python -m backtest.condor_risk   -> backtest/results/condor_risk_<time>/
"""
import itertools
import json
from datetime import datetime

import numpy as np
import polars as pl

from backtest import data, engine, execution
from backtest.premium import Day, LOT, STEP

U = "NIFTY"
STT_ON_EXERCISE = 0.00125
CLOSE_IST = 15 * 60 + 25
GRID = {"entry": [9 * 60 + 30, 10 * 60, 10 * 60 + 30, 11 * 60, 11 * 60 + 30, 12 * 60 + 30, 13 * 60 + 30],
        "short_off": [1, 2, 3, 4, 5], "wing": [1, 2, 3, 4], "stop_buffer": [None, -50, -25, 0, 25]}


def run(d, cfg):
    """(net rupees per lot, max possible loss, exit kind) or None if it could not be traded."""
    step, lot = STEP[U], LOT[U]
    m0 = d.minute(cfg["entry"])
    spot = d.spot.get(U, {}).get(m0)
    if not spot:
        return None
    atm = round(spot / step) * step
    so, w = cfg["short_off"], cfg["wing"]
    legs = [(atm + so * step, "CE", -1), (atm - so * step, "PE", -1),
            (atm + (so + w) * step, "CE", 1), (atm - (so + w) * step, "PE", 1)]
    credit, costs = 0.0, 0.0
    for k, t, sign in legs:
        q = d.quote((U, float(k), t), m0)
        price = (execution.sell_price(q[1], q[2]) if sign < 0 else execution.buy_price(q[1], q[2])) if q else None
        if price is None:
            return None
        credit += -sign * price
        costs += execution.charges(price, lot, is_buy=sign > 0)
    if credit <= 0:
        return None
    max_loss = (w * step - credit) * lot + costs
    last = max(d.spot[U])
    buf = cfg["stop_buffer"]
    if buf is not None:
        touched = False
        for m in range(m0 + 1, d.minute(CLOSE_IST + 4)):
            s = d.spot[U].get(m)
            touched = touched or (s is not None and (s >= legs[0][0] - buf or s <= legs[1][0] + buf))
            if not touched:
                continue
            quotes = [d.quote((U, float(k), t), m) for k, t, _ in legs]  # keep trying until all four trade
            if any(q is None for q in quotes):
                continue
            close, c2 = 0.0, 0.0
            for (k, t, sign), q in zip(legs, quotes):
                price = execution.exit_fill("SELL" if sign < 0 else "BUY", q[0], q[1], q[2])
                if price is None and sign > 0:
                    continue  # no bid for a wing: leave it to expire, counted as worth nothing
                if price is None:
                    break
                close += -sign * price
                c2 += execution.charges(price, lot, is_buy=sign < 0)
            else:
                return (credit - close) * lot - costs - c2, max_loss, "stop"
    settle = d.spot[U][last]
    value = 0.0
    for k, t, sign in legs:
        intrinsic = max(0.0, settle - k) if t == "CE" else max(0.0, k - settle)
        value += -sign * intrinsic
        if sign > 0:
            costs += intrinsic * lot * STT_ON_EXERCISE
    return (credit - value) * lot - costs, max_loss, "settle"


def main():
    days = []
    for name in data.recorded_days():
        d = Day(name)
        if d.expiry.get(U) == name and U in d.spot and max(d.spot[U]) >= d.minute(CLOSE_IST):
            days.append(d)
    rows = []
    for v in itertools.product(*GRID.values()):
        cfg = dict(zip(GRID, v))
        res = [r for r in (run(d, cfg) for d in days) if r is not None]
        if len(res) < len(days):
            continue
        net = np.array([r[0] for r in res])
        ml = float(np.mean([r[1] for r in res]))
        rows.append({**cfg, "stop_buffer": 999 if cfg["stop_buffer"] is None else cfg["stop_buffer"],
                     "trades": len(net), "wins": int((net > 0).sum()), "avg": round(float(net.mean()), 1),
                     "total": round(float(net.sum()), 0), "worst": round(float(net.min()), 0),
                     "stops": sum(r[2] == "stop" for r in res), "max_loss": round(ml, 0),
                     "risk_to_avg": round(ml / net.mean(), 1) if net.mean() > 0 else None,
                     "worst_to_avg": round(-net.min() / net.mean(), 2) if net.mean() > 0 else None})
    df = pl.DataFrame(rows)
    out = engine.RESULTS_DIR / f"condor_risk_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    df.write_parquet(out / "grid.parquet")
    good = df.filter((pl.col("wins") / pl.col("trades") >= 0.7) & (pl.col("avg") > 0))
    report = {"expiry_days": [d.day for d in days], "settings_tested": df.height, "settings_70pct_and_profitable": good.height,
              "by_stop_buffer": df.group_by("stop_buffer").agg(pl.col("avg").median().alias("median_avg"), (pl.col("avg") > 0).mean().alias("share_profitable"), pl.col("worst").median().alias("median_worst")).sort("stop_buffer").to_dicts(),
              "by_entry": df.group_by("entry").agg(pl.col("avg").median().alias("median_avg"), (pl.col("avg") > 0).mean().alias("share_profitable")).sort("entry").to_dicts(),
              "top_by_avg": good.sort("avg", descending=True).head(12).to_dicts(),
              "top_by_risk_to_avg": good.sort("risk_to_avg").head(12).to_dicts()}
    (out / "report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps(report, indent=1))
    print("written", out)


if __name__ == "__main__":
    main()
