"""Can a learned filter improve the rule-based signals? Tested strictly out of time.

Each simulated trade becomes one example. Its features are what the engine knew when it
published the signal (the `features` snapshot, confidence, strategy, index and time of day),
and its label is whether it made money after costs. A gradient-boosting model is trained only
on days before each test window (with a one-day gap), then keeps or drops each test trade.

Removing a trade could free a slot for another signal; that knock-on effect is not simulated,
so results here are an estimate. The filter is recommended only if it beats "take every signal"
out of sample overall and in most windows.

Usage: python -m backtest.ml_filter <results/run_id>
"""
import json
import sys
from pathlib import Path

import numpy as np
import polars as pl

MIN_TRAIN = 40
EMBARGO_DAYS = 1
TEST_DAYS = 5
SEED = 7


def build_matrix(trades):
    feats = [json.loads(f) for f in trades["features"].to_list()]
    keys = sorted({k for f in feats for k, v in f.items() if isinstance(v, (int, float))})
    # Keep features present in most trades; columns that are almost always missing only add noise.
    keys = [k for k in keys if sum(k in f for f in feats) >= 0.8 * len(feats)]
    X = np.array([[f.get(k, np.nan) for k in keys] for f in feats], dtype=float)
    extra = np.column_stack([
        trades["confidence"].to_numpy(),
        (trades["entry_ist"].to_numpy() / 60.0),
        (trades["underlying"] == "BANKNIFTY").to_numpy().astype(float),
        trades["strategy"].str.starts_with("Mean Reversion").to_numpy().astype(float),
    ])
    return np.hstack([X, extra]), keys + ["confidence", "entry_hour", "is_banknifty", "is_mean_reversion"]


def evaluate(trades):
    from sklearn.ensemble import HistGradientBoostingClassifier

    trades = trades.sort(["day", "entry_minute"])
    X, names = build_matrix(trades)
    y = (trades["net_pnl"] > 0).to_numpy().astype(int)
    net = trades["net_pnl"].to_numpy()
    days = sorted(trades["day"].unique().to_list())
    day_arr = trades["day"].to_numpy()
    folds, kept_all, base_all = [], 0.0, 0.0
    start = 0
    while start < len(days):
        test_days = days[start:start + TEST_DAYS]
        train_days = days[: max(0, start - EMBARGO_DAYS)]
        start += TEST_DAYS
        tr = np.isin(day_arr, train_days)
        te = np.isin(day_arr, test_days)
        if tr.sum() < MIN_TRAIN or te.sum() == 0 or len(set(y[tr])) < 2:
            continue
        model = HistGradientBoostingClassifier(max_depth=3, learning_rate=0.05, max_iter=150,
                                               min_samples_leaf=10, l2_regularization=1.0, random_state=SEED)
        model.fit(X[tr], y[tr])
        p = model.predict_proba(X[te])[:, 1]
        keep = p >= 0.5
        folds.append({"test": f"{test_days[0]}..{test_days[-1]}", "train_trades": int(tr.sum()),
                      "test_trades": int(te.sum()), "kept": int(keep.sum()),
                      "net_all": round(float(net[te].sum()), 2), "net_kept": round(float(net[te][keep].sum()), 2)})
        kept_all += float(net[te][keep].sum())
        base_all += float(net[te].sum())
    wins = sum(f["net_kept"] > f["net_all"] for f in folds)
    helps = bool(folds) and kept_all > base_all and wins > len(folds) / 2
    return {
        "examples": int(len(y)), "features": names, "folds": folds,
        "oos_net_take_all": round(base_all, 2), "oos_net_filtered": round(kept_all, 2),
        "folds_where_filter_won": wins, "recommend_filter": helps,
        "note": "Knock-on effects of skipped trades on later signals are not simulated.",
    }


if __name__ == "__main__":
    run = Path(sys.argv[1])
    trades = pl.read_csv(run / (sys.argv[2] if len(sys.argv) > 2 else "trades_final_research.csv"))
    if trades.height < MIN_TRAIN:
        result = {"recommend_filter": False, "note": f"Only {trades.height} trades: too few to train a filter honestly."}
    else:
        result = evaluate(trades)
    (run / f"ml_filter_{Path(sys.argv[2]).stem if len(sys.argv) > 2 else 'final'}.json").write_text(json.dumps(result, indent=2))
    print(json.dumps({k: v for k, v in result.items() if k != "features"}, indent=2))
