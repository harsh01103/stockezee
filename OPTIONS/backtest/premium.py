"""Research: intraday defined-risk premium selling (iron fly / iron condor) on recorded days.

Sell a call and a put `short_off` strikes either side of the money, buy wings `wing` strikes
further out, on the nearest expiry. Exit at 15:15, or earlier at a stop (loss of `stop` x the
credit received) or a target (`target` share of the credit kept). Fills use the same bid/ask,
slippage and charge rules as the paper auto-trader, on all four legs, both ways.

Settings are chosen on earlier days and scored on later unseen days; the last 5 days are a holdout.

Usage: python -m backtest.premium    -> backtest/results/premium_<time>/report.json
"""
import itertools
import json
import math
from datetime import datetime

import numpy as np
import polars as pl

from backtest import data, engine, execution

LOT = {"NIFTY": 65, "BANKNIFTY": 30}
STEP = {"NIFTY": 50, "BANKNIFTY": 100}
EXIT_MIN = 15 * 60 + 15
MAX_QUOTE_AGE = 3
HOLDOUT_DAYS, MIN_TRAIN_DAYS, TEST_DAYS = 5, 10, 5

GRID = {
    "underlying": ["NIFTY", "BANKNIFTY"],
    "entry": [9 * 60 + 30, 10 * 60 + 30, 11 * 60 + 30, 13 * 60],
    "short_off": [0, 2],
    "wing": [3, 5],
    "stop": [1.0, 2.0, None],
    "target": [None, 0.5],
    "days": ["all", "expiry", "non_expiry"],
}


class Day:
    def __init__(self, day):
        df = data.load_day(day)
        self.day = day
        self.first = int(df["minute"].min())
        self.ist0 = engine.ist_minute(self.first * 60_000)
        self.spot = {u: dict(g.select(["minute", "ltp"]).iter_rows())
                     for (u,), g in df.filter(pl.col("strike") == 0).partition_by("underlying", as_dict=True).items()}
        opt = df.filter((pl.col("strike") > 0) & (pl.col("expiry") >= day))
        self.expiry = {u: g["expiry"].min() for (u,), g in opt.partition_by("underlying", as_dict=True).items()}
        self.book = {}
        for (u, e, k, t), g in opt.partition_by(["underlying", "expiry", "strike", "option_type"], as_dict=True).items():
            if e == self.expiry.get(u):
                self.book[(u, float(k), t)] = {r[0]: r[1:] for r in g.select(["minute", "ltp", "bid", "ask"]).iter_rows()}

    def minute(self, ist):
        return self.first + (ist - self.ist0)

    def quote(self, key, m):
        b = self.book.get(key)
        if not b:
            return None
        for back in range(MAX_QUOTE_AGE + 1):
            q = b.get(m - back)
            if q:
                return q
        return None


def run_day(d, cfg):
    """Net rupees per lot for one day, or None when the trade could not be opened."""
    u = cfg["underlying"]
    is_expiry = d.expiry.get(u) == d.day
    if (cfg["days"] == "expiry" and not is_expiry) or (cfg["days"] == "non_expiry" and is_expiry):
        return None
    m0 = d.minute(cfg["entry"])
    spot = d.spot.get(u, {}).get(m0)
    if not spot:
        return None
    step, lot = STEP[u], LOT[u]
    atm = round(spot / step) * step
    legs = [  # (key, sign): -1 short, +1 long
        ((u, float(atm + cfg["short_off"] * step), "CE"), -1), ((u, float(atm - cfg["short_off"] * step), "PE"), -1),
        ((u, float(atm + (cfg["short_off"] + cfg["wing"]) * step), "CE"), 1),
        ((u, float(atm - (cfg["short_off"] + cfg["wing"]) * step), "PE"), 1),
    ]
    credit, costs = 0.0, 0.0
    for key, sign in legs:
        q = d.quote(key, m0)
        price = (execution.sell_price(q[1], q[2]) if sign < 0 else execution.buy_price(q[1], q[2])) if q else None
        if price is None:
            return None
        credit += -sign * price
        costs += execution.charges(price, lot, is_buy=sign > 0)
    if credit <= 0:
        return None
    m_end = d.minute(EXIT_MIN)
    for m in range(m0 + 1, m_end + 1):
        quotes = [d.quote(key, m) for key, _ in legs]
        if any(q is None for q in quotes):
            continue
        mark = sum(-sign * (q[1] + q[2]) / 2 if q[1] > 0 and q[2] > 0 else -sign * q[0] for (_, sign), q in zip(legs, quotes))
        hit_stop = cfg["stop"] is not None and mark - credit >= cfg["stop"] * credit
        hit_target = cfg["target"] is not None and credit - mark >= cfg["target"] * credit
        if hit_stop or hit_target or m == m_end:
            close = 0.0
            for (key, sign), q in zip(legs, quotes):
                price = execution.exit_fill("SELL" if sign < 0 else "BUY", q[0], q[1], q[2])
                if price is None:
                    break
                close += -sign * price
                costs += execution.charges(price, lot, is_buy=sign < 0)
            else:
                return (credit - close) * lot - costs
    return None  # could not be closed on recorded quotes; excluded and counted


def stats(pnl):
    x = np.array([p for p in pnl if p is not None], dtype=float)
    if len(x) < 2:
        return {"trades": int(len(x))}
    sd = x.std(ddof=1)
    eq = np.cumsum(x)
    return {"trades": int(len(x)), "net": round(float(x.sum()), 0), "avg": round(float(x.mean()), 1),
            "win_rate": round(float((x > 0).mean()), 3), "t_stat": round(float(x.mean() / (sd / math.sqrt(len(x)))), 2) if sd > 0 else None,
            "worst": round(float(x.min()), 0), "max_drawdown": round(float((eq - np.maximum.accumulate(np.concatenate([[0], eq]))[1:]).min()), 0)}


def tag(cfg):
    return json.dumps(cfg, sort_keys=True)


def main():
    days = data.recorded_days()
    research, holdout = days[:-HOLDOUT_DAYS], days[-HOLDOUT_DAYS:]
    loaded = {d: Day(d) for d in days}
    configs = [dict(zip(GRID, v)) for v in itertools.product(*GRID.values())]
    pnl = {tag(c): {d: run_day(loaded[d], c) for d in days} for c in configs}

    def score(t, ds):
        s = stats([pnl[t][d] for d in ds])
        return s.get("t_stat") or -99 if s.get("trades", 0) >= 5 else -99

    folds, oos, start = [], [], MIN_TRAIN_DAYS
    while start < len(research):
        train, test = research[:start - 1], research[start:start + TEST_DAYS]
        start += TEST_DAYS
        best = max(pnl, key=lambda t: score(t, train))
        res = [pnl[best][d] for d in test]
        oos += res
        folds.append({"test": f"{test[0]}..{test[-1]}", "chosen": json.loads(best), "train": stats([pnl[best][d] for d in train]), "test_result": stats(res) if sum(r is not None for r in res) > 1 else {"pnl": res}})
    final = max(pnl, key=lambda t: score(t, research))
    all_research = {t: stats([pnl[t][d] for d in research]) for t in pnl}
    traded = [s for s in all_research.values() if s.get("trades", 0) >= 5]
    by = lambda key, val: stats([p for c in configs if c[key] == val and c["days"] == "all" for d in research for p in [pnl[tag(c)][d]]])
    report = {
        "run_at": datetime.now().isoformat(timespec="seconds"), "unit": "rupees per lot after all charges",
        "configs_tested": len(configs), "share_of_configs_profitable_on_research": round(sum(s["net"] > 0 for s in traded) / max(1, len(traded)), 3),
        "median_config_avg_per_trade": round(float(np.median([s["avg"] for s in traded])), 1),
        "by_underlying": {u: by("underlying", u) for u in GRID["underlying"]},
        "by_entry": {str(e): by("entry", e) for e in GRID["entry"]},
        "by_stop": {str(s): by("stop", s) for s in GRID["stop"]},
        "walk_forward": {"folds": folds, "out_of_sample": stats(oos)},
        "final_choice": {"settings": json.loads(final), "research": all_research[final],
                         "holdout": {"per_day": [pnl[final][d] for d in holdout], **stats([pnl[final][d] for d in holdout])}},
        "top10_research": sorted(({"settings": json.loads(t), **s} for t, s in all_research.items() if s.get("trades", 0) >= 5), key=lambda r: -(r.get("t_stat") or -99))[:10],
    }
    out = engine.RESULTS_DIR / f"premium_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    pl.DataFrame([{"settings": t, "day": d, "net": v} for t, per in pnl.items() for d, v in per.items()]).write_parquet(out / "daily.parquet")
    print(json.dumps({k: report[k] for k in report if k != "top10_research"}, indent=1))
    print("written", out)


if __name__ == "__main__":
    main()
