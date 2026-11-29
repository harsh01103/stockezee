"""Research: find option-selling settings that win at least 70% of trades after costs.

Two families on NIFTY, both defined-risk iron condors with bid/ask fills and charges:
  intraday  - opened at a set time, closed by 15:15 (optional stop and target);
  to_expiry - opened at 10:30 with 1-3 days to expiry and settled at expiry.

Settings are picked on earlier days (win rate >= TARGET_WIN with enough trades, then highest
average net) and scored on later unseen days. Win rate and net profit are both reported,
because a high win rate alone does not mean a strategy makes money.

Usage: python -m backtest.highwin   -> backtest/results/highwin_<time>/report.json
"""
import itertools
import json
from datetime import date, datetime

import numpy as np
import polars as pl

from backtest import data, engine
from backtest.premium import Day, run_day, stats
from backtest.swing import condor

TARGET_WIN = 0.70
MIN_TRADES = 8
HOLDOUT_DAYS, MIN_TRAIN_DAYS, TEST_DAYS, EMBARGO = 5, 12, 5, 4

INTRADAY = {"underlying": ["NIFTY"], "entry": [9 * 60 + 30, 10 * 60 + 30, 11 * 60 + 30, 13 * 60],
            "short_off": [2, 3, 4, 5], "wing": [1, 2], "stop": [None, 1.0, 2.0], "target": [None, 0.5, 0.8],
            "days": ["all", "non_expiry"]}
EXPIRY = {"short_off": [3, 4, 5, 6], "wing": [1, 2, 3], "min_dte": [1], "max_dte": [1, 2, 3]}


def win_rate(x):
    x = [v for v in x if v is not None]
    return (sum(v > 0 for v in x) / len(x), len(x)) if x else (0.0, 0)


def main():
    days = data.recorded_days()
    research, holdout = days[:-HOLDOUT_DAYS], days[-HOLDOUT_DAYS:]
    loaded, closes = {}, {}
    for dname in days:
        d = Day(dname)
        opt = data.load_day(dname).filter(pl.col("strike") > 0)
        d.all_books = {(u, e, float(k), t): {r[0]: r[1:] for r in g.select(["minute", "ltp", "bid", "ask"]).iter_rows()}
                       for (u, e, k, t), g in opt.partition_by(["underlying", "expiry", "strike", "option_type"], as_dict=True).items()}
        d.expiries = sorted(opt.filter(pl.col("underlying") == "NIFTY")["expiry"].unique().to_list())
        loaded[dname], closes[dname] = d, {u: s[max(s)] for u, s in d.spot.items()}

    pnl = {}
    for v in itertools.product(*INTRADAY.values()):
        cfg = dict(zip(INTRADAY, v))
        pnl[json.dumps({"family": "intraday", **cfg}, sort_keys=True)] = {d: run_day(loaded[d], cfg) for d in days}
    for v in itertools.product(*EXPIRY.values()):
        cfg = dict(zip(EXPIRY, v))
        per = {}
        for dname in days:
            per[dname] = None
            for e in loaded[dname].expiries:
                dte = (date.fromisoformat(e) - date.fromisoformat(dname)).days
                if e in closes and cfg["min_dte"] <= dte <= cfg["max_dte"]:
                    per[dname] = condor(loaded, closes, dname, e, cfg)
                    break
        pnl[json.dumps({"family": "to_expiry", **cfg}, sort_keys=True)] = per

    def pick(train):
        best, best_avg = None, -1e18
        for t, per in pnl.items():
            x = [per[d] for d in train if per[d] is not None]
            if len(x) >= MIN_TRADES and sum(v > 0 for v in x) / len(x) >= TARGET_WIN and np.mean(x) > best_avg:
                best, best_avg = t, float(np.mean(x))
        return best

    folds, oos, start = [], [], MIN_TRAIN_DAYS
    while start < len(research):
        train, test = research[:start - EMBARGO], research[start:start + TEST_DAYS]
        start += TEST_DAYS
        best = pick(train)
        if best is None:
            folds.append({"test": f"{test[0]}..{test[-1]}", "chosen": None})
            continue
        res = [pnl[best][d] for d in test]
        oos += res
        wr, n = win_rate(res)
        folds.append({"test": f"{test[0]}..{test[-1]}", "chosen": json.loads(best),
                      "train": stats([pnl[best][d] for d in train]), "test_trades": n, "test_win_rate": round(wr, 3),
                      "test_net": round(float(sum(v for v in res if v is not None)), 0)})
    final = pick(research)
    qualifying = []
    for t, per in pnl.items():
        s = stats([per[d] for d in research])
        if s.get("trades", 0) >= MIN_TRADES and s["win_rate"] >= TARGET_WIN:
            qualifying.append({"settings": json.loads(t), **s})
    qualifying.sort(key=lambda r: -r["avg"])
    report = {
        "run_at": datetime.now().isoformat(timespec="seconds"), "unit": "rupees per lot after all charges",
        "settings_tested": len(pnl), "settings_with_70pct_wins_on_research": len(qualifying),
        "of_those_profitable": int(sum(r["net"] > 0 for r in qualifying)),
        "walk_forward": {"folds": folds, "out_of_sample": stats(oos) if sum(v is not None for v in oos) > 1 else {}},
        "final_choice": None if final is None else {
            "settings": json.loads(final), "research": stats([pnl[final][d] for d in research]),
            "holdout_per_day": [None if pnl[final][d] is None else round(pnl[final][d], 0) for d in holdout]},
        "top_qualifying_on_research": qualifying[:10],
    }
    out = engine.RESULTS_DIR / f"highwin_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    pl.DataFrame([{"settings": t, "day": d, "net": v} for t, per in pnl.items() for d, v in per.items()]).write_parquet(out / "daily.parquet")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
