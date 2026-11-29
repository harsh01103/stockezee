"""Model 3 research: a low-risk index-ETF model for Indian markets.

Money is either in a NIFTY 50 ETF (such as NIFTYBEES) or in a liquid ETF (such as LIQUIDBEES).
No leverage, no options, no short selling. Rules decide each evening which of the two to hold.

Costs per switch (one sell plus one buy, delivery trades): brokerage Rs 0-20 per order, STT 0.001%
on the ETF sale, stamp duty 0.015% on the purchase, exchange and SEBI charges about 0.003%,
GST on charges, DP charge about Rs 15 per sale, and half the bid-ask spread on each side
(0.02% for the index ETF, 0.01% for the liquid ETF). Modelled as 0.08% of the amount switched,
plus a stress case at 0.25%. Index ETF return = NIFTY price return + 1.2% a year of dividends
- 0.05% expense. Liquid ETF = approximate liquid-fund return for each year, less 0.25% costs.
Tax is not deducted (it depends on the holder).

Rules are ranked on 2008-2017 and then checked, unchanged, on 2018-2026.

Usage: python -m research.etf_model   -> backtest/results/etf_model_<time>/report.json
"""
import json
import math
from datetime import datetime
from pathlib import Path

import numpy as np
import polars as pl

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "data" / "public"
OUT = ROOT / "backtest" / "results"

# Approximate category-average liquid fund returns by calendar year (per cent).
LIQUID_YEARLY = {2008: 8.5, 2009: 4.5, 2010: 5.5, 2011: 8.0, 2012: 8.8, 2013: 8.8, 2014: 8.9, 2015: 8.2, 2016: 7.4,
                 2017: 6.6, 2018: 7.2, 2019: 6.9, 2020: 4.5, 2021: 3.3, 2022: 4.8, 2023: 6.9, 2024: 7.2, 2025: 6.6, 2026: 5.8}
DIVIDEND, EXPENSE, LIQUID_COST = 0.012, 0.0005, 0.0025


def load():
    px = pl.read_parquet(PUB / "nifty_1d.parquet").sort("date")
    vix = pl.read_parquet(PUB / "vix_1d.parquet").select("date", pl.col("close").alias("vix"))
    d = px.join(vix, on="date", how="left").with_columns(pl.col("vix").fill_null(strategy="forward"))
    return d


def signals(d):
    c = d["close"].to_numpy()
    dates = d["date"].to_numpy()
    vix = d["vix"].to_numpy()
    n = len(c)
    ma = {k: np.array([c[max(0, i - k + 1):i + 1].mean() if i + 1 >= k else np.nan for i in range(n)]) for k in (20, 50, 100, 150, 200)}
    lr = np.diff(np.log(c), prepend=np.log(c[0]))
    vol20 = np.array([lr[max(1, i - 19):i + 1].std() * math.sqrt(252) if i >= 20 else np.nan for i in range(n)])
    month = np.array([x[:7] for x in dates])
    rank, rev = np.zeros(n, int), np.zeros(n, int)
    for m in np.unique(month):
        idx = np.flatnonzero(month == m)
        rank[idx] = np.arange(1, len(idx) + 1)
        rev[idx] = np.arange(len(idx), 0, -1)
    tom = (rev <= 3) | (rank <= 3)
    above = lambda k: c > ma[k]
    # 50-day rule with a 1% band either side, so small wiggles around the average do not cause switches
    band = np.zeros(n, bool)
    state = False
    for i in range(n):
        if not np.isnan(ma[50][i]):
            if c[i] > ma[50][i] * 1.01:
                state = True
            elif c[i] < ma[50][i] * 0.99:
                state = False
        band[i] = state
    rules = {
        "always in the index ETF": np.ones(n, bool),
        "above 50-day average": above(50),
        "above 50-day average, 1% band": band,
        "above 100-day average": above(100),
        "above 200-day average": above(200),
        "20-day average above 50-day": ma[20] > ma[50],
        "50-day average above 200-day": ma[50] > ma[200],
        "above 50-day and VIX below 25": above(50) & (vix < 25),
        "above 50-day, 1% band, and VIX below 25": band & (vix < 25),
        "turn of the month or above 200-day": tom | above(200),
        "turn of the month or above 50-day": tom | above(50),
    }
    # exposure that scales down when the market is volatile (target 12% volatility), only above the 50-day band
    weights = {name: s.astype(float) for name, s in rules.items()}
    weights["above 50-day, 1% band, volatility-scaled to 12%"] = np.where(band, np.clip(0.12 / np.nan_to_num(vol20, nan=1.0), 0, 1), 0.0)
    weights["above 50-day, 1% band, volatility-scaled to 15%"] = np.where(band, np.clip(0.15 / np.nan_to_num(vol20, nan=1.0), 0, 1), 0.0)
    return weights


def run(d, w, cost):
    c = d["close"].to_numpy()
    dates = d["date"].to_numpy()
    ret = np.concatenate([[0.0], c[1:] / c[:-1] - 1])
    liquid = np.array([(LIQUID_YEARLY.get(int(x[:4]), 6.0) / 100 - LIQUID_COST) / 252 for x in dates])
    held = np.concatenate([[0.0], np.nan_to_num(w[:-1])])          # decided at one close, held from the next session
    turnover = np.abs(np.diff(np.concatenate([[0.0], held])))
    r = held * (ret + (DIVIDEND - EXPENSE) / 252) + (1 - held) * liquid - turnover * cost
    return dates, r, held, turnover


def stats(dates, r, held, turnover, lo, hi):
    m = (dates >= lo) & (dates < hi)
    x, dts = r[m], dates[m]
    eq = np.cumprod(1 + x)
    months, years = {}, {}
    for dt, v in zip(dts, x):
        months[dt[:7]] = months.get(dt[:7], 1.0) * (1 + v)
        years[dt[:4]] = years.get(dt[:4], 1.0) * (1 + v)
    mv, yv = np.array(list(months.values())) - 1, np.array(list(years.values())) - 1
    return {"per_year_pct": round(float(eq[-1] ** (252 / len(x)) - 1) * 100, 1),
            "avg_month_pct": round(float(mv.mean()) * 100, 2), "months_in_profit": round(float((mv > 0).mean()), 2),
            "worst_month_pct": round(float(mv.min()) * 100, 1), "largest_drawdown_pct": round(float((eq / np.maximum.accumulate(eq) - 1).min()) * 100, 1),
            "worst_year_pct": round(float(yv.min()) * 100, 1), "losing_years": int((yv < 0).sum()), "years": len(yv),
            "share_in_index": round(float(held[m].mean()), 2), "switches_per_year": round(float(turnover[m].sum() / 2 / (len(x) / 252)), 1)}


def main():
    d = load()
    weights = signals(d)
    eras = (("2008-2017 (ranking)", "2008-01-01", "2018-01-01"), ("2018-2026 (check)", "2018-01-01", "2030-01-01"),
            ("2023-2026", "2023-01-01", "2030-01-01"), ("2008-2026", "2008-01-01", "2030-01-01"))
    report = {"run_at": datetime.now().isoformat(timespec="seconds"), "rules": {}}
    for name, w in weights.items():
        res = {}
        for label, cost in (("costs 0.08%", 0.0008), ("costs 0.25%", 0.0025)):
            dates, r, held, turnover = run(d, w, cost)
            res[label] = {era: stats(dates, r, held, turnover, lo, hi) for era, lo, hi in eras}
        report["rules"][name] = res
    out = OUT / f"etf_model_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    print(f"{'rule':52s} | {'era':20s} per yr  avg mo  mo up  worst mo  drawdown  worst yr  losing  in idx  sw/yr")
    for name, res in report["rules"].items():
        for era, s in res["costs 0.08%"].items():
            print(f"{name:52s} | {era:20s} {s['per_year_pct']:5.1f}%  {s['avg_month_pct']:5.2f}%  {s['months_in_profit']:.2f}  {s['worst_month_pct']:6.1f}%  {s['largest_drawdown_pct']:6.1f}%  {s['worst_year_pct']:6.1f}%  {s['losing_years']}/{s['years']}   {s['share_in_index']:.2f}   {s['switches_per_year']:4.1f}")
        hi = res["costs 0.25%"]["2018-2026 (check)"]
        print(f"{'':52s} | {'2018-26, costs 0.25%':20s} {hi['per_year_pct']:5.1f}%  drawdown {hi['largest_drawdown_pct']:6.1f}%")
    print("written", out)


if __name__ == "__main__":
    main()
