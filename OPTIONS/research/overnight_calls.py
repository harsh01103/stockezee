"""Overnight hold after an up day, done with a bought call so the loss per night is capped.

Daily NIFTY and India VIX history since 2011. On each up day (close above open) a call is
bought at the close and sold at the next open. The call is priced with Black-Scholes at that
day's VIX (a model price: no skew, and the same volatility at exit), on the next weekly
expiry after today. Costs: 0.6% of the premium plus 0.004% of the index per round trip
(spread, slippage, charges), which is a little above what our recorded quotes show.

Sizing: the premium paid each night is a fixed share of capital, so that share is the most
that can be lost in one night.

Usage: python -m research.overnight_calls   -> backtest/results/overnight_calls_<time>/report.json
"""
import json
import math
from datetime import date, datetime, timedelta
from pathlib import Path

import numpy as np
import polars as pl
from scipy.stats import norm

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "data" / "public"
OUT = ROOT / "backtest" / "results"
COST_PREMIUM, COST_INDEX = 0.006, 0.00004
ERAS = (("2011-2017", "2011", "2018"), ("2018-2022", "2018", "2023"), ("2023-2024", "2023", "2025"), ("2025-2026", "2025", "2030"))


def bs_call(s, k, t, vol):
    if t <= 0:
        return max(0.0, s - k)
    d1 = (math.log(s / k) + 0.5 * vol * vol * t) / (vol * math.sqrt(t))
    return s * norm.cdf(d1) - k * norm.cdf(d1 - vol * math.sqrt(t))


def next_expiry(d):
    """Weekly NIFTY expiry after day d: Thursdays until August 2025, Tuesdays from September 2025."""
    target = 2 if d >= date(2025, 9, 1) else 4
    e = d + timedelta(days=1)
    while e.isoweekday() != target:
        e += timedelta(days=1)
    return e


def nights(itm_pct, trend_filter=False, min_gain=0.0):
    px = pl.read_parquet(PUB / "nifty_1d.parquet").sort("date")
    vix = pl.read_parquet(PUB / "vix_1d.parquet").select("date", pl.col("close").alias("vix"))
    d = px.join(vix, on="date", how="left").with_columns(
        pl.col("open").shift(-1).alias("next_open"), pl.col("date").shift(-1).alias("next_date"),
        pl.col("close").rolling_mean(200).alias("ma200")).filter(
        (pl.col("date") >= "2011-01-01") & pl.col("next_open").is_not_null() & pl.col("vix").is_not_null() & (pl.col("next_open") != pl.col("close")))
    rows = []
    for r in d.iter_rows(named=True):
        if r["close"] / r["open"] - 1 <= min_gain or (trend_filter and not (r["ma200"] and r["close"] > r["ma200"])):
            continue
        d0, d1 = date.fromisoformat(r["date"]), date.fromisoformat(r["next_date"])
        exp = next_expiry(d0)
        s0, s1, vol = r["close"], r["next_open"], r["vix"] / 100
        k = round(s0 * (1 - itm_pct) / 50) * 50
        t0 = ((exp - d0).days + 0.0) / 365
        t1 = max(((exp - d1).days + 0.26) / 365, 0.0)          # 09:15 the next session
        entry = bs_call(s0, k, t0, vol)
        exit_ = bs_call(s1, k, t1, vol)
        cost = COST_PREMIUM * entry + COST_INDEX * s0
        rows.append({"date": r["date"], "month": r["date"][:7], "premium_pct_of_index": entry / s0,
                     "ret_on_premium": (exit_ - entry - cost) / entry, "index_move": s1 / s0 - 1})
    return pl.DataFrame(rows)


def monthly(df, risk):
    """Monthly returns on capital when each night's premium is `risk` of capital."""
    all_months = pl.DataFrame({"month": sorted({f"{y}-{m:02d}" for y in range(2011, 2027) for m in range(1, 13)
                                                 if f"{y}-{m:02d}" <= df["month"].max()})})
    m = (df.with_columns((1 + risk * pl.col("ret_on_premium")).alias("g")).group_by("month").agg((pl.col("g").product() - 1).alias("r")))
    return all_months.join(m, on="month", how="left").fill_null(0.0).sort("month")


def summary(df, risk):
    out = {}
    for label, lo, hi in ERAS + (("all 2011-2026", "2011", "2030"),):
        x = df.filter((pl.col("date") >= lo) & (pl.col("date") < hi))
        m = monthly(x, risk).filter((pl.col("month") >= lo) & (pl.col("month") < hi))["r"].to_numpy()
        nightly = risk * x["ret_on_premium"].to_numpy()
        eq = np.cumprod(1 + nightly)
        out[label] = {"nights": x.height, "nights_won": round(float((x["ret_on_premium"] > 0).mean()), 3),
                      "avg_month_pct": round(float(m.mean() * 100), 2), "median_month_pct": round(float(np.median(m) * 100), 2),
                      "months_in_profit": round(float((m > 0).mean()), 2), "months_3pct_or_more": round(float((m >= 0.03).mean()), 2),
                      "worst_month_pct": round(float(m.min() * 100), 1), "worst_night_pct": round(float(nightly.min() * 100), 2),
                      "max_drawdown_pct": round(float((eq / np.maximum.accumulate(eq) - 1).min() * 100), 1)}
    return out


def main():
    report = {"run_at": datetime.now().isoformat(timespec="seconds"),
              "costs": {"pct_of_premium": COST_PREMIUM * 100, "pct_of_index": COST_INDEX * 100}, "variants": {}}
    variants = {"call 0.4% in the money (2 strikes)": dict(itm_pct=0.004), "call 0.8% in the money (4 strikes)": dict(itm_pct=0.008),
                "call 2% in the money (10 strikes)": dict(itm_pct=0.02), "at-the-money call": dict(itm_pct=0.0),
                "0.8% in the money, only above the 200-day average": dict(itm_pct=0.008, trend_filter=True)}
    for name, kw in variants.items():
        df = nights(**kw)
        r = df["ret_on_premium"].to_numpy()
        report["variants"][name] = {
            "avg_premium_pct_of_index": round(float(df["premium_pct_of_index"].mean() * 100), 2),
            "avg_return_on_premium_pct": round(float(r.mean() * 100), 2), "worst_night_on_premium_pct": round(float(r.min() * 100), 0),
            "nights_losing_half_the_premium": round(float((r < -0.5).mean()), 3),
            "by_risk_per_night": {f"{int(k * 100)}% of capital": summary(df, k) for k in (0.02, 0.03, 0.05)}}
    out = OUT / f"overnight_calls_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    for name, v in report["variants"].items():
        print(name, "| premium", v["avg_premium_pct_of_index"], "% of index | avg return on premium", v["avg_return_on_premium_pct"],
              "% | worst", v["worst_night_on_premium_pct"], "% | nights losing half", v["nights_losing_half_the_premium"])
        for risk, s in v["by_risk_per_night"].items():
            for era, x in s.items():
                print(f"   {risk:16s} {era:14s} nights {x['nights']:4d} won {x['nights_won']:.2f} avg month {x['avg_month_pct']:6.2f} median {x['median_month_pct']:6.2f} "
                      f"months up {x['months_in_profit']:.2f} months>=3% {x['months_3pct_or_more']:.2f} worst month {x['worst_month_pct']:6.1f} worst night {x['worst_night_pct']:6.2f} dd {x['max_drawdown_pct']:6.1f}")
    print("written", out)


if __name__ == "__main__":
    main()
