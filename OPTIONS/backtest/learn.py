"""Train a learned trade-quality score on every candidate the engine produced.

Each stage-1 candidate (one contract at one minute) is labelled with what buying it would
really have returned: enter at the next minute's ask plus slippage, exit at the bid after
HORIZON_MIN minutes, earlier if the price falls STOP_PCT below entry, never later than 15:20,
minus all charges. A gradient-boosting model then learns to predict that net return from
what the engine knew at signal time.

No peeking: scores for a day always come from a model trained only on earlier days, with a
one-day gap. The last HOLDOUT_DAYS days are scored by a model trained on the research days only.

Usage: python -m backtest.learn     -> backtest/ml/{labels,scores}.parquet, report.json, model.joblib
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
import polars as pl

from backtest import data, engine, execution

ML_DIR = engine.BT_DIR / "ml"
HORIZON_MIN = 20
STOP_PCT = 0.06
HOLDOUT_DAYS = 5
MIN_TRAIN_DAYS = 10
TEST_DAYS = 5
EMBARGO_DAYS = 1
SEED = 7
LOT = {"NIFTY": 65, "BANKNIFTY": 30}
KEYS = ["day", "_minute", "underlying", "expiry", "strike", "option_type"]

# Scale-free inputs only: nothing that identifies the date or the absolute price level.
RAW_FEATURES = [
    "delta", "iv", "rsi_14", "ema_cross_pct", "vwap_deviation", "bb_pct_b", "bb_bandwidth", "momentum_5",
    "price_velocity", "volume_burst", "oi_zscore_15m", "volume_zscore_15m", "dpcr_dt", "pcr",
    "volatility_regime", "volume_regime", "trend_regime", "compression_score", "regime_confidence",
    "oi_density", "liquidity_wall_score", "s_vwap", "s_oi_flow", "s_momentum", "s_vwap_fade",
    "s_bb_reversal", "s_exhaustion", "composite_alpha_score", "opportunity_score", "confidence",
]
FEATURES = RAW_FEATURES + ["spread_pct", "theta_pct", "moneyness", "days_to_expiry", "log_premium",
                           "minute_of_day", "is_call", "is_banknifty", "is_mean_reversion"]


def load_candidates(days):
    frames = []
    for d in days:
        df = pl.read_parquet(engine.SIGNAL_DIR / f"{d}.parquet")
        if df.height:
            frames.append(df.with_columns(pl.lit(d).alias("day")))
    return pl.concat(frames, how="diagonal_relaxed")


def label_day(day, cands):
    """Net return per rupee of premium for buying each candidate, by the rule in the module doc."""
    q = data.load_day(day).filter(pl.col("strike") > 0)
    books = {}
    for (u, e, k, t), g in q.partition_by(["underlying", "expiry", "strike", "option_type"], as_dict=True).items():
        books[(u, e, float(k), t)] = {r["minute"]: r for r in g.iter_rows(named=True)}
    out = []
    for c in cands.iter_rows(named=True):
        book = books.get((c["underlying"], str(c["expiry"]), float(c["strike"]), c["option_type"]))
        m = c["_minute"]
        row = {k: c[k] for k in KEYS}
        entry_q = book.get(m + 1) if book else None
        entry = execution.buy_price(entry_q["bid"], entry_q["ask"]) if entry_q else None
        if entry is None or engine.ist_minute((m + 1) * 60_000) >= engine.FLATTEN_MIN:
            out.append({**row, "net_ret": None, "net_per_lot": None})
            continue
        exit_price, last = None, entry_q
        for mm in range(m + 2, m + 2 + HORIZON_MIN):
            x = book.get(mm)
            if x:
                last = x
            done = mm == m + 1 + HORIZON_MIN or engine.ist_minute(mm * 60_000) >= engine.FLATTEN_MIN
            if (x and x["ltp"] <= entry * (1 - STOP_PCT)) or done:
                exit_price = execution.exit_fill("BUY", last["ltp"], last["bid"], last["ask"])
                break
        if exit_price is None:
            out.append({**row, "net_ret": None, "net_per_lot": None})
            continue
        lot = LOT.get(c["underlying"], 65)
        net = (exit_price - entry) * lot - execution.charges(entry, lot, True) - execution.charges(exit_price, lot, False)
        out.append({**row, "net_ret": net / (entry * lot), "net_per_lot": net})
    return pl.DataFrame(out, schema_overrides={"net_ret": pl.Float64, "net_per_lot": pl.Float64})


def feature_frame(c):
    for name in RAW_FEATURES:
        if name not in c.columns:
            c = c.with_columns(pl.lit(None, dtype=pl.Float64).alias(name))
    mid = (pl.col("bid") + pl.col("ask")) / 2
    return c.with_columns(
        ((pl.col("ask") - pl.col("bid")) / mid).alias("spread_pct"),
        (pl.col("theta").abs() / pl.col("ltp")).alias("theta_pct"),
        ((pl.col("strike") - pl.col("spot")) / pl.col("spot")).alias("moneyness"),
        ((pl.col("expiry").str.to_date("%Y-%m-%d") - pl.col("day").str.to_date("%Y-%m-%d")).dt.total_days()).cast(pl.Float64).alias("days_to_expiry"),
        pl.col("ltp").log().alias("log_premium"),
        (((pl.col("_minute") * 60_000 + engine.IST_MS) // 60_000) % 1440).cast(pl.Float64).alias("minute_of_day"),
        (pl.col("option_type") == "CE").cast(pl.Float64).alias("is_call"),
        (pl.col("underlying") == "BANKNIFTY").cast(pl.Float64).alias("is_banknifty"),
        pl.col("_engine").str.starts_with("Mean Reversion").cast(pl.Float64).alias("is_mean_reversion"),
    )


def matrix(df):
    x = df.select([pl.col(f).cast(pl.Float64) for f in FEATURES]).to_numpy()
    x[~np.isfinite(x)] = np.nan  # the model treats NaN as "missing"
    return x


def new_model():
    from sklearn.ensemble import HistGradientBoostingRegressor
    return HistGradientBoostingRegressor(max_depth=3, learning_rate=0.04, max_iter=200, min_samples_leaf=40,
                                         l2_regularization=2.0, random_state=SEED)


def spearman(a, b):
    from scipy.stats import spearmanr
    return float(spearmanr(a, b).statistic) if len(a) > 5 else float("nan")


def bucket_table(df, score_col, buckets=5):
    d = df.sort(score_col)
    n, rows = d.height, []
    for i in range(buckets):
        part = d[int(i * n / buckets): int((i + 1) * n / buckets)]
        if part.height:
            rows.append({"bucket": i + 1, "n": part.height, "avg_net_per_lot": round(float(part["net_per_lot"].mean()), 1),
                         "win_rate": round(float((part["net_per_lot"] > 0).mean()), 3)})
    return rows


def main():
    days = data.recorded_days()
    research, holdout = days[:-HOLDOUT_DAYS], days[-HOLDOUT_DAYS:]
    cands = feature_frame(load_candidates(days))
    labels = pl.concat([label_day(d, cands.filter(pl.col("day") == d)) for d in days])
    df = cands.join(labels, on=KEYS, how="left").unique(subset=KEYS, keep="first", maintain_order=True)
    lab = df.filter(pl.col("net_ret").is_not_null())
    clip = lambda y: np.clip(y, -0.25, 0.25)  # a few huge moves must not dominate the fit

    scored, folds, start = [], [], MIN_TRAIN_DAYS
    while start < len(research):
        test = research[start:start + TEST_DAYS]
        train = research[: start - EMBARGO_DAYS]
        start += TEST_DAYS
        tr, te = lab.filter(pl.col("day").is_in(train)), df.filter(pl.col("day").is_in(test))
        model = new_model().fit(matrix(tr), clip(tr["net_ret"].to_numpy()))
        te = te.with_columns(pl.Series("ml_score", model.predict(matrix(te))))
        scored.append(te)
        tl = te.filter(pl.col("net_ret").is_not_null())
        folds.append({"test": f"{test[0]}..{test[-1]}", "train_examples": tr.height, "test_examples": tl.height,
                      "rank_corr_model": round(spearman(tl["ml_score"].to_numpy(), tl["net_ret"].to_numpy()), 3),
                      "rank_corr_old_confidence": round(spearman(tl["confidence"].to_numpy(), tl["net_ret"].to_numpy()), 3),
                      "avg_net_per_lot_all": round(float(tl["net_per_lot"].mean()), 1),
                      "avg_net_per_lot_top20pct": round(float(tl.sort("ml_score")[int(tl.height * 0.8):]["net_per_lot"].mean()), 1)})
    tr = lab.filter(pl.col("day").is_in(research))
    final = new_model().fit(matrix(tr), clip(tr["net_ret"].to_numpy()))
    hold = df.filter(pl.col("day").is_in(holdout))
    hold = hold.with_columns(pl.Series("ml_score", final.predict(matrix(hold))))
    oos = pl.concat(scored)
    oos_l = oos.filter(pl.col("net_ret").is_not_null())
    hold_l = hold.filter(pl.col("net_ret").is_not_null())

    from sklearn.inspection import permutation_importance
    imp = permutation_importance(final, matrix(oos_l), clip(oos_l["net_ret"].to_numpy()), n_repeats=5, random_state=SEED)
    top = sorted(zip(FEATURES, imp.importances_mean), key=lambda x: -x[1])[:12]

    report = {
        "label": f"net return of buy at next-minute ask, exit at bid after {HORIZON_MIN} min or {STOP_PCT:.0%} stop, all charges",
        "examples": {"candidates": df.height, "labelled": lab.height, "research": tr.height},
        "base_rate": {"avg_net_per_lot_all_candidates": round(float(lab["net_per_lot"].mean()), 1),
                      "win_rate_all_candidates": round(float((lab["net_per_lot"] > 0).mean()), 3)},
        "walk_forward_folds": folds,
        "oos_rank_corr_model": round(spearman(oos_l["ml_score"].to_numpy(), oos_l["net_ret"].to_numpy()), 3),
        "oos_rank_corr_old_confidence": round(spearman(oos_l["confidence"].to_numpy(), oos_l["net_ret"].to_numpy()), 3),
        "oos_buckets_by_model_score": bucket_table(oos_l, "ml_score"),
        "oos_buckets_by_old_confidence": bucket_table(oos_l, "confidence"),
        "holdout_rank_corr_model": round(spearman(hold_l["ml_score"].to_numpy(), hold_l["net_ret"].to_numpy()), 3),
        "holdout_buckets_by_model_score": bucket_table(hold_l, "ml_score"),
        "top_features_out_of_sample": [{"feature": f, "importance": round(float(v), 5)} for f, v in top],
        "score_quantiles_oos": {str(q): round(float(np.quantile(oos["ml_score"].to_numpy(), q)), 5) for q in (0.5, 0.7, 0.8, 0.9, 0.95)},
    }
    ML_DIR.mkdir(parents=True, exist_ok=True)
    pl.concat([oos, hold]).select(KEYS + ["ml_score"]).write_parquet(ML_DIR / "scores.parquet")
    df.select(KEYS + ["net_ret", "net_per_lot"]).write_parquet(ML_DIR / "labels.parquet")
    (ML_DIR / "report.json").write_text(json.dumps(report, indent=2))
    import joblib
    joblib.dump({"model": final, "features": FEATURES, "trained_on": [research[0], research[-1]]}, ML_DIR / "model.joblib")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
