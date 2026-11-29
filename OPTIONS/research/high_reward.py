"""Model 4 research: higher-reward trend models on Rs 5,00,000, with whole NIFTY lots.

The index trend rule (NIFTY above its 100-day average) decides when to be invested. Instead of
an unlevered ETF, the exposure comes from one of:
  futures   - long NIFTY futures (loss not capped by the instrument);
  call      - a bought monthly call, some strikes in the money (loss capped at the premium);
  spread    - a bought monthly call spread (loss capped at the net premium, gain capped too).
Options are bought with about 45 days to expiry and rolled after 21 sessions, or sold at once when
NIFTY closes below its average. Spare cash earns a liquid-fund return. Options are priced with
Black-Scholes at India VIX (model prices, no skew). Lots are sized from the account each time a
position opens (so gains compound), and never more than allowed by `risk_per_position` of the
account at risk in one position. A monthly stop moves everything to the liquid fund for the rest
of the month once the month's loss reaches it.

Costs per order: brokerage Rs 20, exchange and SEBI charges, GST, stamp duty on purchases, STT
(0.1% of premium on option sales, 0.02% of notional on futures sales), and half the bid-ask
spread (2 index points for monthly options, 1 for futures). Tax is not deducted here.

Usage: python -m research.high_reward   -> backtest/results/high_reward_<time>/report.json
"""
import json
import math
from datetime import date, datetime
from pathlib import Path

import numpy as np
import polars as pl

from research.etf_model import LIQUID_YEARLY
from research.overnight_calls import bs_call

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "data" / "public"
OUT = ROOT / "backtest" / "results"
CAPITAL, LOT, STEP = 500_000, 65, 50
HOLD, T_DAYS = 21, 45


def option_order_cost(premium_pts, lots, sell):
    turnover = premium_pts * LOT * lots
    ex = turnover * 0.0003503
    return 20 + ex + turnover * 0.000001 + (turnover * 0.001 if sell else turnover * 0.00003) + 0.18 * (20 + ex) + 2 * LOT * lots


def futures_order_cost(level, lots, sell):
    turnover = level * LOT * lots
    ex = turnover * 0.0000173
    return 20 + ex + turnover * 0.000001 + (turnover * 0.0002 if sell else turnover * 0.00002) + 0.18 * (20 + ex) + 1 * LOT * lots


def load():
    px = pl.read_parquet(PUB / "nifty_1d.parquet").sort("date")
    vix = pl.read_parquet(PUB / "vix_1d.parquet").select("date", pl.col("close").alias("vix"))
    d = px.join(vix, on="date", how="left").with_columns(pl.col("vix").fill_null(strategy="forward")).filter(pl.col("date") >= "2008-01-01")
    c = d["close"].to_numpy()
    full = pl.read_parquet(PUB / "nifty_1d.parquet").sort("date")["close"].to_numpy()
    off = len(full) - len(c)
    ma = np.array([full[max(0, off + i - 99):off + i + 1].mean() for i in range(len(c))])
    return d["date"].to_list(), c, d["vix"].to_numpy() / 100, ma


def simulate(kind, itm=0, width=0, risk_per_position=0.2, month_stop=None, max_lots=10):
    dates, c, vol, ma = load()
    equity, pos, curve = float(CAPITAL), None, []
    month, month_start, stopped = None, equity, False
    for i, (dt, s) in enumerate(zip(dates, c)):
        r_liq = LIQUID_YEARLY.get(int(dt[:4]), 6.0) / 100 - 0.0025
        if dt[:7] != month:
            month, month_start, stopped = dt[:7], curve[-1][1] if curve else equity, False
        # mark the open position
        if pos is not None:
            days_left = max((pos["expiry"] - date.fromisoformat(dt)).days, 0) / 365
            if kind == "futures":
                value = (s - pos["entry"]) * LOT * pos["lots"]
            else:
                v = bs_call(s, pos["k1"], days_left, vol[i]) - (bs_call(s, pos["k2"], days_left, vol[i]) if width else 0.0)
                value = (v - pos["paid"]) * LOT * pos["lots"]
            mark = pos["cash"] + pos["start"] - pos["cost_in"] + value
        cash_part = equity if pos is None else pos["cash"]
        # liquid return on cash not tied up
        if pos is None:
            equity *= 1 + r_liq / 252
        else:
            pos["cash"] *= 1 + r_liq / 252
        held_days = 0 if pos is None else i - pos["i"]
        want = s > ma[i] and not stopped
        if pos is not None:
            mark = pos["cash"] + pos["start"] - pos["cost_in"] + value
            if month_stop is not None and mark <= month_start * (1 - month_stop):
                want, stopped = False, True
            if not want or held_days >= HOLD:
                # close
                if kind == "futures":
                    out = value - futures_order_cost(s, pos["lots"], True)
                else:
                    v1 = bs_call(s, pos["k1"], days_left, vol[i])
                    v2 = bs_call(s, pos["k2"], days_left, vol[i]) if width else 0.0
                    out = value - option_order_cost(v1, pos["lots"], True) - (option_order_cost(v2, pos["lots"], False) if width else 0.0)
                equity = pos["cash"] + pos["start"] - pos["cost_in"] + out
                pos = None
        if pos is None and want:
            exp = date.fromisoformat(dt)
            from datetime import timedelta
            exp = exp + timedelta(days=T_DAYS)
            t0 = T_DAYS / 365
            if kind == "futures":
                margin = 0.14 * s * LOT
                lots = min(max_lots, int(equity * 0.6 // margin))
                lots = min(lots, max(0, int(equity * risk_per_position // (0.10 * s * LOT))))   # a 10% fall on the position within the limit
                if lots >= 1:
                    cost = futures_order_cost(s, lots, False)
                    pos = {"i": i, "entry": s, "lots": lots, "cash": equity, "start": 0.0, "cost_in": cost, "expiry": exp}
            else:
                k1 = round(s / STEP) * STEP - itm * STEP
                k2 = k1 + width * STEP
                p1 = bs_call(s, k1, t0, vol[i])
                p2 = bs_call(s, k2, t0, vol[i]) if width else 0.0
                paid = p1 - p2
                lots = min(max_lots, int(equity * risk_per_position // (paid * LOT))) if paid > 0 else 0
                if lots >= 1:
                    cost = option_order_cost(p1, lots, False) + (option_order_cost(p2, lots, True) if width else 0.0)
                    pos = {"i": i, "k1": k1, "k2": k2, "paid": paid, "lots": lots, "cash": equity - paid * LOT * lots,
                           "start": paid * LOT * lots, "cost_in": cost, "expiry": exp}
        if pos is not None:
            days_left = max((pos["expiry"] - date.fromisoformat(dt)).days, 0) / 365
            if kind == "futures":
                value = (s - pos["entry"]) * LOT * pos["lots"]
            else:
                v = bs_call(s, pos["k1"], days_left, vol[i]) - (bs_call(s, pos["k2"], days_left, vol[i]) if width else 0.0)
                value = (v - pos["paid"]) * LOT * pos["lots"]
            curve.append((dt, pos["cash"] + pos["start"] - pos["cost_in"] + value))
        else:
            curve.append((dt, equity))
    return curve


def stats(curve, lo, hi):
    x = [(d, v) for d, v in curve if lo <= d < hi]
    v = np.array([b for _, b in x])
    r = v[1:] / v[:-1] - 1
    months, years = {}, {}
    for (d, _), rr in zip(x[1:], r):
        months[d[:7]] = months.get(d[:7], 1.0) * (1 + rr)
        years[d[:4]] = years.get(d[:4], 1.0) * (1 + rr)
    mv, yv = np.array(list(months.values())) - 1, np.array(list(years.values())) - 1
    return {"per_year_pct": round(float((v[-1] / v[0]) ** (252 / len(r)) - 1) * 100, 1), "avg_month_pct": round(float(mv.mean()) * 100, 2),
            "months_in_profit": round(float((mv > 0).mean()), 2), "worst_month_pct": round(float(mv.min()) * 100, 1),
            "largest_drawdown_pct": round(float((v / np.maximum.accumulate(v) - 1).min()) * 100, 1),
            "worst_year_pct": round(float(yv.min()) * 100, 1), "best_year_pct": round(float(yv.max()) * 100, 1),
            "losing_years": int((yv < 0).sum()), "years": len(yv),
            "years_25pct_or_more": int((yv >= 0.25).sum())}


def main():
    variants = {}
    for rpp in (0.10, 0.15, 0.20, 0.30):
        for ms in (None, 0.10):
            variants[f"call 4 in the money, {int(rpp * 100)}% at risk, month stop {ms}"] = dict(kind="call", itm=4, risk_per_position=rpp, month_stop=ms)
            variants[f"call 10 in the money, {int(rpp * 100)}% at risk, month stop {ms}"] = dict(kind="call", itm=10, risk_per_position=rpp, month_stop=ms)
            variants[f"spread 4 in / 6 out, {int(rpp * 100)}% at risk, month stop {ms}"] = dict(kind="spread", itm=4, width=10, risk_per_position=rpp, month_stop=ms)
    for rpp in (0.20, 0.30, 0.40):
        for ms in (None, 0.10):
            variants[f"futures, {int(rpp * 100)}% at risk to a 10% fall, month stop {ms}"] = dict(kind="futures", risk_per_position=rpp, month_stop=ms)
    eras = (("2008-2017", "2008-01-01", "2018-01-01"), ("2018-2026", "2018-01-01", "2030-01-01"), ("2023-2026", "2023-01-01", "2030-01-01"),
            ("2008-2026", "2008-01-01", "2030-01-01"))
    report = {"run_at": datetime.now().isoformat(timespec="seconds"), "capital": CAPITAL, "variants": {}}
    print(f"{'variant':58s} | {'era':10s} per yr  avg mo  mo up  worst mo  drawdown  worst yr  best yr  losing  >=25%")
    for name, kw in variants.items():
        curve = simulate(**kw)
        res = {era: stats(curve, lo, hi) for era, lo, hi in eras}
        report["variants"][name] = res
        for era, s in res.items():
            print(f"{name:58s} | {era:10s} {s['per_year_pct']:5.1f}%  {s['avg_month_pct']:5.2f}%  {s['months_in_profit']:.2f}  {s['worst_month_pct']:6.1f}%  {s['largest_drawdown_pct']:6.1f}%  "
                  f"{s['worst_year_pct']:6.1f}%  {s['best_year_pct']:6.1f}%  {s['losing_years']}/{s['years']}   {s['years_25pct_or_more']}")
    out = OUT / f"high_reward_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    print("written", out)


if __name__ == "__main__":
    main()
