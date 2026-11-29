"""Walk-forward evaluation, tuning, calibration and stress tests for the replayed engine.

Usage:
    python -m backtest.evaluate            # full study, writes backtest/results/<run_id>/

Method (no peeking):
  * The last HOLDOUT_DAYS recorded days are set aside and looked at exactly once, at the end.
  * The remaining days are split into rolling folds: choose settings on TRAIN days, then score
    those settings on the next TEST days that the choice never saw. Only TEST results count.
  * A setting is adopted only if it beats the current settings out of sample, overall and in
    most folds. Otherwise the current settings stay and the report says so.
"""
import itertools
import json
import math
import random
import sys
import time
from datetime import datetime
from pathlib import Path

import numpy as np
import polars as pl

from backtest import data, engine

HOLDOUT_DAYS = 5
TRAIN_DAYS = 15
TEST_DAYS = 5
MIN_TRAIN_TRADES = 8
SEED = 7
RESULTS_DIR = engine.RESULTS_DIR

GRID = {
    "publish_threshold": [0.65, 0.70, 0.75, 0.80],
    "enabled_strategies": [["momentum", "mean_reversion", "power_hour"], ["momentum", "power_hour"], ["mean_reversion"]],
    "enabled_underlyings": [["NIFTY", "BANKNIFTY"], ["NIFTY"], ["BANKNIFTY"]],
    "atr_stop_mult": [{"TRENDING": 3.5, "CHOPPY": 2.5, "PANIC": 4.0}, {"TRENDING": 4.5, "CHOPPY": 3.25, "PANIC": 5.0}],
}
STRESS = {
    "costs_+50%": {"charge_mult": 1.5},
    "slippage_x2": {"slippage_pct": 0.002},
    "fill_1min_later": {"fill_delay_min": 2},
    "10%_ticks_missing": {"drop_ticks": 0.10},
}


def grid_configs():
    keys = list(GRID)
    configs = {"current": {}}
    for values in itertools.product(*(GRID[k] for k in keys)):
        tag = "|".join(f"{k}={json.dumps(v, sort_keys=True, separators=(',', ':'))}" for k, v in zip(keys, values))
        configs[tag] = dict(zip(keys, values))
    return configs


# ─────────────────────────────── metrics ───────────────────────────────

def daily_pnl(trades, days):
    per = {d: 0.0 for d in days}
    if trades.height:
        for d, v in trades.group_by("day").agg(pl.col("net_pnl").sum()).iter_rows():
            if d in per:
                per[d] = float(v)
    return np.array([per[d] for d in days])


def max_drawdown(series):
    if len(series) == 0:
        return 0.0
    eq = np.cumsum(series)
    peak = np.maximum.accumulate(np.concatenate([[0.0], eq]))[1:]
    return float((eq - peak).min())


def bootstrap_ci(values, n=5000, seed=SEED):
    if len(values) < 2:
        return (float("nan"), float("nan"))
    rng = np.random.default_rng(seed)
    means = rng.choice(values, size=(n, len(values)), replace=True).mean(axis=1)
    return (float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5)))


def summarize(trades, days):
    dp = daily_pnl(trades, days)
    n = trades.height
    out = {"days": len(days), "trades": n, "net_pnl": round(float(dp.sum()), 2)}
    if n:
        net = trades["net_pnl"].to_numpy()
        wins, losses = net[net > 0], net[net <= 0]
        out.update(
            gross_pnl=round(float(trades["gross_pnl"].sum()), 2),
            charges=round(float(trades["charges"].sum()), 2),
            win_rate=round(float((net > 0).mean()), 4),
            avg_win=round(float(wins.mean()), 2) if len(wins) else 0.0,
            avg_loss=round(float(losses.mean()), 2) if len(losses) else 0.0,
            profit_factor=round(float(wins.sum() / -losses.sum()), 3) if losses.sum() < 0 else None,
            expectancy_per_trade=round(float(net.mean()), 2),
            trade_std=round(float(net.std(ddof=1)), 2) if n > 1 else 0.0,
            max_drawdown_trades=round(max_drawdown(net), 2),
        )
    sd = dp.std(ddof=1) if len(dp) > 1 else 0.0
    downside = dp[dp < 0]
    out.update(
        mean_daily=round(float(dp.mean()), 2) if len(dp) else 0.0,
        sharpe_annual=round(float(dp.mean() / sd * math.sqrt(252)), 3) if sd > 0 else None,
        sortino_annual=round(float(dp.mean() / downside.std(ddof=1) * math.sqrt(252)), 3) if len(downside) > 1 and downside.std(ddof=1) > 0 else None,
        max_drawdown_daily=round(max_drawdown(dp), 2),
        green_days=int((dp > 0).sum()),
        mean_daily_ci95=[round(x, 2) for x in bootstrap_ci(dp)],
    )
    return out


def breakdown(trades, by):
    if not trades.height:
        return []
    return (trades.group_by(by).agg(
        pl.len().alias("trades"), pl.col("net_pnl").sum().round(2).alias("net_pnl"),
        (pl.col("net_pnl") > 0).mean().round(3).alias("win_rate"), pl.col("net_pnl").mean().round(2).alias("avg"),
    ).sort(by).to_dicts())


def monte_carlo_drawdowns(trades, runs=5000, seed=SEED):
    if trades.height < 2:
        return {}
    net = trades["net_pnl"].to_numpy()
    rng = np.random.default_rng(seed)
    dds = np.array([max_drawdown(rng.permutation(net)) for _ in range(runs)])
    return {"median": round(float(np.median(dds)), 2), "p95": round(float(np.percentile(dds, 5)), 2), "worst": round(float(dds.min()), 2)}


def calibration_table(trades, bins=(0.0, 0.70, 0.75, 0.80, 0.85, 1.01)):
    if not trades.height:
        return []
    rows = []
    for lo, hi in zip(bins[:-1], bins[1:]):
        part = trades.filter((pl.col("confidence") >= lo) & (pl.col("confidence") < hi))
        if part.height:
            rows.append({"confidence": f"{lo:.2f}-{min(hi, 1.0):.2f}", "trades": part.height,
                         "observed_win_rate": round(float((part["net_pnl"] > 0).mean()), 3),
                         "avg_net": round(float(part["net_pnl"].mean()), 2)})
    return rows


def isotonic_calibration(train, test):
    """Fit confidence -> P(win) on train trades; report how well it ranks unseen test trades."""
    from sklearn.isotonic import IsotonicRegression
    from sklearn.metrics import brier_score_loss, roc_auc_score
    if train.height < 10 or test.height < 5:
        return {"note": "too few trades to calibrate"}
    iso = IsotonicRegression(out_of_bounds="clip", y_min=0, y_max=1)
    iso.fit(train["confidence"].to_numpy(), (train["net_pnl"] > 0).to_numpy().astype(float))
    y = (test["net_pnl"] > 0).to_numpy().astype(int)
    p = iso.predict(test["confidence"].to_numpy())
    res = {"brier_raw": round(float(brier_score_loss(y, test["confidence"].to_numpy())), 4),
           "brier_calibrated": round(float(brier_score_loss(y, p)), 4),
           "base_rate_test": round(float(y.mean()), 3)}
    if 0 < y.sum() < len(y):
        res["auc_confidence"] = round(float(roc_auc_score(y, test["confidence"].to_numpy())), 3)
    return res


# ─────────────────────────────── study ───────────────────────────────

def folds(days):
    out, start = [], 0
    while start + TRAIN_DAYS + TEST_DAYS <= len(days):
        out.append((days[start:start + TRAIN_DAYS], days[start + TRAIN_DAYS:start + TRAIN_DAYS + TEST_DAYS]))
        start += TEST_DAYS
    return out


def run_study(workers=None):
    started = time.time()
    all_days = data.recorded_days()
    have = [d for d in all_days if (engine.SIGNAL_DIR / f"{d}.parquet").exists()]
    if len(have) < len(all_days):
        raise SystemExit(f"Stage-1 signals missing for {sorted(set(all_days) - set(have))}")
    research, holdout = all_days[:-HOLDOUT_DAYS], all_days[-HOLDOUT_DAYS:]
    configs = grid_configs()
    print(f"{len(configs)} settings x {len(research)} research days", flush=True)
    results = engine.simulate_many(configs, research, workers)

    per_day = {tag: daily_pnl(tr, research) for tag, (tr, _ms) in results.items()}
    day_index = {d: i for i, d in enumerate(research)}
    fold_rows, oos_choice, oos_base = [], [], []
    for train, test in folds(research):
        ti = [day_index[d] for d in train]
        si = [day_index[d] for d in test]
        eligible = [t for t, (tr, _) in results.items() if tr.height and tr.filter(pl.col("day").is_in(train)).height >= MIN_TRAIN_TRADES]
        best = max(eligible or ["current"], key=lambda t: (per_day[t][ti].sum(), t == "current"))
        fold_rows.append({"train": f"{train[0]}..{train[-1]}", "test": f"{test[0]}..{test[-1]}", "chosen": best,
                          "train_net": round(float(per_day[best][ti].sum()), 2),
                          "test_net_chosen": round(float(per_day[best][si].sum()), 2),
                          "test_net_current": round(float(per_day["current"][si].sum()), 2)})
        oos_choice.append(per_day[best][si])
        oos_base.append(per_day["current"][si])
    oos_choice = np.concatenate(oos_choice) if oos_choice else np.array([])
    oos_base = np.concatenate(oos_base) if oos_base else np.array([])
    wins = sum(f["test_net_chosen"] > f["test_net_current"] for f in fold_rows)

    # Adopt a change only if tuning beat the current settings out of sample overall and in most folds.
    tuning_helps = len(fold_rows) > 0 and oos_choice.sum() > oos_base.sum() and wins > len(fold_rows) / 2
    if tuning_helps:
        counts = {}
        for f in fold_rows:
            counts[f["chosen"]] = counts.get(f["chosen"], 0) + 1
        final_tag = max(counts, key=lambda t: (counts[t], per_day[t].sum()))
    else:
        final_tag = "current"
    final = configs[final_tag]

    research_trades, _ = results[final_tag]
    base_trades, base_missed = results["current"]
    first_test = folds(research)[0][1][0] if folds(research) else research[0]
    calib_train = base_trades.filter(pl.col("day") < first_test)
    calib_test = base_trades.filter(pl.col("day") >= first_test)

    # Holdout and stress tests run once, on the final settings only.
    hold = engine.simulate_many({"final": final, "current": {}}, holdout, workers)
    stress = engine.simulate_many({name: {**final, **ov} for name, ov in STRESS.items()}, research, workers)

    report = {
        "run_at": datetime.now().isoformat(timespec="seconds"),
        "approximations": engine.APPROXIMATIONS,
        "days": {"research": research, "holdout": holdout},
        "current_settings_research": summarize(base_trades, research),
        "current_settings_breakdown": {
            "strategy": breakdown(base_trades, "strategy"), "underlying": breakdown(base_trades, "underlying"),
            "exit_reason": breakdown(base_trades, "exit_reason"),
            "entry_hour": breakdown(base_trades.with_columns((pl.col("entry_ist") // 60).alias("hour")), "hour") if base_trades.height else [],
        },
        "missed_orders_current": base_missed.group_by("reason").len().to_dicts() if base_missed.height else [],
        "walk_forward": {"folds": fold_rows,
                         "oos_net_tuned": round(float(oos_choice.sum()), 2), "oos_net_current": round(float(oos_base.sum()), 2),
                         "folds_where_tuning_won": wins, "tuning_adopted": tuning_helps, "final_settings": final_tag},
        "final_settings_research": summarize(research_trades, research),
        "holdout": {"final": summarize(hold["final"][0], holdout), "current": summarize(hold["current"][0], holdout)},
        "stress": {name: summarize(tr, research) for name, (tr, _) in stress.items()},
        "monte_carlo_drawdown_final": monte_carlo_drawdowns(research_trades),
        "calibration": {"table_current": calibration_table(base_trades),
                        "isotonic_out_of_time": isotonic_calibration(calib_train, calib_test)},
        "top_settings_by_research_net": sorted(
            ({"settings": t, "net": round(float(per_day[t].sum()), 2), "trades": results[t][0].height} for t in configs),
            key=lambda x: -x["net"])[:10],
        "seconds": round(time.time() - started),
    }
    run_id = datetime.now().strftime("%Y%m%d_%H%M%S")
    out = RESULTS_DIR / run_id
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=2, default=str))
    (out / "final_settings.json").write_text(json.dumps(final, indent=2))
    research_trades.write_csv(out / "trades_final_research.csv")
    base_trades.write_csv(out / "trades_current_research.csv")
    pl.concat([hold["final"][0]] if hold["final"][0].height else [pl.DataFrame()], how="diagonal").write_csv(out / "trades_final_holdout.csv")
    print(json.dumps({k: report[k] for k in ("current_settings_research", "walk_forward", "holdout", "seconds")}, indent=2, default=str))
    print("written", out)
    return out, report


if __name__ == "__main__":
    run_study(int(sys.argv[1]) if len(sys.argv) > 1 else None)
