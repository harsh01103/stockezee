"""What fits Rs 5,00,000 with whole lots: structures, holding periods and their loss profile.

Everything is in rupees at today's scale (NIFTY 25,000, lot 65, strikes 50 apart), one lot
unless stated, with capital fixed at Rs 5,00,000 (profits are not reinvested).

A. Up-day entries with option structures (single calls and bull call spreads), for several
   holding periods: to the next open, the next close, and 3 or 5 sessions later.
   Black-Scholes at India VIX (model prices, no skew). Costs per leg per round trip: one index
   point of spread and slippage (Rs 65) plus Rs 75 of brokerage and taxes.
B. Index-fund timing with no leverage (in the index fund or in a liquid fund): trend filters,
   turn of the month, yearly momentum, low-VIX filter.
C. Weekly put credit spreads in an uptrend.

Idle cash is assumed to sit in a liquid fund at 6% a year where stated.

Usage: python -m research.capital_fit   -> backtest/results/capital_fit_<time>/report.json
"""
import json
import math
from datetime import date, datetime
from pathlib import Path

import numpy as np
import polars as pl

from research.overnight_calls import bs_call, next_expiry

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "data" / "public"
OUT = ROOT / "backtest" / "results"
CAPITAL = 500_000
SPOT, LOT, STRIKE_PCT = 25_000, 65, 0.002
COST_PER_LEG = 140.0            # rupees per leg per round trip, one lot
LIQUID = 0.06


def frame():
    px = pl.read_parquet(PUB / "nifty_1d.parquet").sort("date")
    vix = pl.read_parquet(PUB / "vix_1d.parquet").select("date", pl.col("close").alias("vix"))
    return px.join(vix, on="date", how="left").with_columns(pl.col("close").rolling_mean(200).alias("ma200")).filter(pl.col("date") >= "2010-06-01")


def structure_trades(d, legs, hold, cost_mult=1.0, lots=1):
    """Rupee result of each up-day entry. legs: [(strikes in the money, +1 buy / -1 sell)].

    hold: "open" (next session's open) or a number of sessions to hold to the close.
    """
    rows = d.to_dicts()
    out = []
    busy_until = -1
    for i, r in enumerate(rows):
        if r["date"] < "2011-01-01" or r["vix"] is None or r["close"] <= r["open"] or i <= busy_until:
            continue
        j = i + 1 if hold == "open" else i + int(hold)
        if j >= len(rows):
            break
        s0, d0 = r["close"], date.fromisoformat(r["date"])
        s1 = rows[j]["open"] if hold == "open" else rows[j]["close"]
        d1 = date.fromisoformat(rows[j]["date"])
        exp = next_expiry(d0)
        while (exp - d1).days < 0:          # longer holds need an expiry that is still alive at the exit
            exp = next_expiry(exp)
        vol = r["vix"] / 100
        t0 = (exp - d0).days / 365
        t1 = max(((exp - d1).days + (0.26 if hold == "open" else 0.0)) / 365, 0.0)
        v0 = sum(sign * bs_call(s0, s0 * (1 - n * STRIKE_PCT), t0, vol) for n, sign in legs) / s0
        v1 = sum(sign * bs_call(s1, s0 * (1 - n * STRIKE_PCT), t1, vol) for n, sign in legs) / s0
        cost = COST_PER_LEG * len(legs) * cost_mult * lots
        debit = v0 * SPOT * LOT * lots
        out.append({"date": r["date"], "exit_date": rows[j]["date"], "month": rows[j]["date"][:7], "pnl": (v1 - v0) * SPOT * LOT * lots - cost, "max_loss": debit + cost})
        if hold != "open":
            busy_until = j - 1                # one position at a time
    return out


def account(trades, month_stop_pct=None, liquid=False):
    """Monthly and yearly results on fixed capital."""
    months, years = {}, {}
    eq, peak, dd = 0.0, 0.0, 0.0
    for t in trades:
        m = t["month"]
        if month_stop_pct is not None and months.get(m, 0.0) <= -CAPITAL * month_stop_pct / 100:
            continue
        months[m] = months.get(m, 0.0) + t["pnl"]
        years[m[:4]] = years.get(m[:4], 0.0) + t["pnl"]
        eq += t["pnl"]
        peak = max(peak, eq)
        dd = min(dd, eq - peak)
    all_months = [f"{y}-{mm:02d}" for y in range(2011, 2027) for mm in range(1, 13) if f"{y}-{mm:02d}" <= "2026-11"]
    base = CAPITAL * LIQUID / 12 if liquid else 0.0
    m = np.array([months.get(k, 0.0) + base for k in all_months])
    y = np.array([years.get(str(k), 0.0) + (CAPITAL * LIQUID if liquid else 0.0) for k in range(2011, 2027)])
    recent = np.array([months.get(k, 0.0) + base for k in all_months if k >= "2025-01"])
    pn = np.array([t["pnl"] for t in trades])
    return {"trades_per_year": round(len(trades) / 15.9, 0), "trades_won": round(float((pn > 0).mean()), 2),
            "largest_possible_loss_per_trade_pct": round(float(np.percentile([t["max_loss"] for t in trades], 95)) / CAPITAL * 100, 2),
            "worst_trade_pct": round(float(pn.min()) / CAPITAL * 100, 2),
            "per_year_pct": round(float(m.sum()) / len(m) * 12 / CAPITAL * 100, 1), "avg_month_pct": round(float(m.mean()) / CAPITAL * 100, 2),
            "months_in_profit": round(float((m > 0).mean()), 2), "worst_month_pct": round(float(m.min()) / CAPITAL * 100, 1),
            "largest_drawdown_pct": round(dd / CAPITAL * 100, 1), "worst_year_pct": round(float(y.min()) / CAPITAL * 100, 1),
            "losing_years": int((y < 0).sum()), "per_year_2025_26_pct": round(float(recent.sum()) / len(recent) * 12 / CAPITAL * 100, 1)}


def fund_timing(d):
    """Index fund when the rule says in, liquid fund otherwise. No leverage."""
    rows = d.filter(pl.col("date") >= "2008-01-01")
    c, dates = rows["close"].to_numpy(), rows["date"].to_numpy()
    full = d["close"].to_numpy()
    off = len(full) - len(c)
    ret = np.concatenate([[0.0], c[1:] / c[:-1] - 1])
    ma = lambda n: np.array([full[off + i - n + 1:off + i + 1].mean() if off + i + 1 >= n else np.nan for i in range(len(c))])
    vix = rows["vix"].fill_null(strategy="forward").to_numpy()
    month = np.array([x[:7] for x in dates])
    # trading-day rank inside each month, from the start and from the end
    rank = np.zeros(len(c), dtype=int)
    rev = np.zeros(len(c), dtype=int)
    for mth in np.unique(month):
        idx = np.flatnonzero(month == mth)
        rank[idx] = np.arange(1, len(idx) + 1)
        rev[idx] = np.arange(len(idx), 0, -1)
    tom = (rev <= 3) | (rank <= 3)                      # held over the last 2 and first 3 sessions (signal the evening before)
    mom12 = np.array([c[i] / c[i - 250] - 1 if i >= 250 else np.nan for i in range(len(c))])
    rules = {"hold the index fund": np.ones(len(c), bool), "above 50-day average": c > ma(50), "above 100-day average": c > ma(100),
             "above 200-day average": c > ma(200), "12-month return positive": mom12 > 0, "VIX below 20": vix < 20,
             "above 200-day average and VIX below 25": (c > ma(200)) & (vix < 25),
             "turn of the month": tom, "turn of the month, above 200-day average": tom & (c > ma(200)),
             "turn of the month or above 200-day average": tom | (c > ma(200))}
    out = {}
    for name, signal in rules.items():
        sig = np.nan_to_num(signal.astype(float))
        held = np.concatenate([[0.0], sig[:-1]])                     # decided at one close, held the next session
        switches = np.abs(np.diff(np.concatenate([[0.0], held])))
        res = {}
        for label, cost in (("low costs (0.05% a round trip)", 0.0005), ("high costs (0.25% a round trip)", 0.0025)):
            r = held * (ret + 0.012 / 252) + (1 - held) * LIQUID / 252 - switches * cost / 2
            def block(mask):
                x = r[mask]
                if len(x) < 100:
                    return None
                eq = np.cumprod(1 + x)
                yrs = {}
                for dt, v in zip(dates[mask], x):
                    yrs[dt[:4]] = yrs.get(dt[:4], 1.0) * (1 + v)
                mths = {}
                for dt, v in zip(dates[mask], x):
                    mths[dt[:7]] = mths.get(dt[:7], 1.0) * (1 + v)
                mv = np.array(list(mths.values())) - 1
                return {"per_year_pct": round(float(eq[-1] ** (252 / len(x)) - 1) * 100, 1),
                        "largest_drawdown_pct": round(float((eq / np.maximum.accumulate(eq) - 1).min()) * 100, 1),
                        "worst_year_pct": round((min(yrs.values()) - 1) * 100, 1), "worst_month_pct": round(float(mv.min()) * 100, 1),
                        "months_in_profit": round(float((mv > 0).mean()), 2)}
            res[label] = {"2008-2026": block(np.ones(len(c), bool)), "2018-2026": block(dates >= "2018-01-01"), "2023-2026": block(dates >= "2023-01-01")}
        res["share_of_days_in_the_index"] = round(float(held.mean()), 2)
        res["switches_per_year"] = round(float(switches.sum() / (len(c) / 252)), 1)
        out[name] = res
    return out


def weekly_put_spreads(d):
    """Sell a put spread for a week when the index is above its 200-day average (one lot)."""
    rows = d.to_dicts()
    out = {}
    for name, short_sd, wing_sd, stop in (("short put 1.0 sd out, stop at the short strike", 1.0, 1.5, True), ("short put 1.5 sd out, stop at the short strike", 1.5, 2.0, True),
                                          ("short put 1.5 sd out, no stop", 1.5, 2.0, False)):
        trades, i = [], 0
        while i + 5 < len(rows):
            r = rows[i]
            if r["date"] < "2011-01-01" or r["vix"] is None or not r["ma200"] or r["close"] <= r["ma200"]:
                i += 1
                continue
            s0, vol, t0 = r["close"], r["vix"] / 100, 5 / 252
            sd = s0 * vol * math.sqrt(t0)
            kp, wp = s0 - short_sd * sd, s0 - wing_sd * sd
            put = lambda s, k, t, v: bs_call(s, k, t, v) - s + k
            val = lambda s, t, v: put(s, kp, t, v) - put(s, wp, t, v)
            credit = val(s0, t0, vol)
            end = None
            for j in range(1, 6):
                s = rows[i + j]["close"]
                if stop and j < 5 and s <= kp:
                    end = val(s, (5 - j) / 252, (rows[i + j]["vix"] or r["vix"]) / 100)
                    break
            if end is None:
                end = val(rows[i + 5]["close"], 0, vol)
            scale = SPOT / s0 * LOT
            trades.append({"date": r["date"], "exit_date": rows[j]["date"], "month": rows[j]["date"][:7], "pnl": (credit - end) * scale - 2 * COST_PER_LEG,
                           "max_loss": (kp - wp - credit) * scale + 2 * COST_PER_LEG})
            i += 5
        out[name] = {"one lot": account(trades, month_stop_pct=None), "one lot, with idle cash in a liquid fund": account(trades, liquid=True)}
    return out


def main():
    d = frame()
    structures = {"call 4 strikes in": [(4, 1)], "call 10 strikes in": [(10, 1)],
                  "spread: buy 2 in, sell 2 out": [(2, 1), (-2, -1)], "spread: buy 4 in, sell 4 out": [(4, 1), (-4, -1)],
                  "spread: buy 6 in, sell 6 out": [(6, 1), (-6, -1)], "spread: buy 10 in, sell at the money": [(10, 1), (0, -1)],
                  "spread: buy 4 in, sell 8 out": [(4, 1), (-8, -1)]}
    A = {}
    for sname, legs in structures.items():
        A[sname] = {}
        for hold in ("open", 1, 3, 5):
            tr = structure_trades(d, legs, hold)
            label = "to the next open" if hold == "open" else f"{hold} session(s), to the close"
            A[sname][label] = {"no monthly stop": account(tr), "monthly stop 3%": account(tr, 3), "monthly stop 3%, idle cash in a liquid fund": account(tr, 3, liquid=True)}
        tr2 = structure_trades(d, legs, "open", cost_mult=2.0)
        A[sname]["to the next open, costs doubled"] = {"monthly stop 3%, idle cash in a liquid fund": account(tr2, 3, liquid=True)}
    report = {"run_at": datetime.now().isoformat(timespec="seconds"), "capital": CAPITAL,
              "A_up_day_structures": A, "B_index_fund_timing": fund_timing(d), "C_weekly_put_spreads": weekly_put_spreads(d)}
    out = OUT / f"capital_fit_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    print("A. structure | hold | variant: per year, months up, worst month, drawdown, worst year, losing years, max loss/trade, 2025-26")
    for sname, holds in A.items():
        for hold, variants in holds.items():
            for v, x in variants.items():
                if v == "no monthly stop" and hold != "to the next open":
                    continue
                print(f"  {sname:38s} {hold:32s} {v:44s} {x['per_year_pct']:5.1f}% {x['months_in_profit']:.2f} {x['worst_month_pct']:6.1f}% {x['largest_drawdown_pct']:6.1f}% "
                      f"{x['worst_year_pct']:6.1f}% {x['losing_years']:2d} {x['largest_possible_loss_per_trade_pct']:5.2f}% {x['per_year_2025_26_pct']:5.1f}% won {x['trades_won']:.2f} n/yr {x['trades_per_year']:.0f}")
    print("B. index fund timing (low costs | high costs): per year / drawdown / worst year, for 2008-2026, 2018-2026, 2023-2026")
    for name, res in report["B_index_fund_timing"].items():
        line = f"  {name:44s} in {res['share_of_days_in_the_index']:.2f} sw/yr {res['switches_per_year']:5.1f} |"
        for cost in ("low costs (0.05% a round trip)", "high costs (0.25% a round trip)"):
            for era in ("2008-2026", "2018-2026", "2023-2026"):
                b = res[cost][era]
                line += f" {b['per_year_pct']:5.1f}/{b['largest_drawdown_pct']:6.1f}/{b['worst_year_pct']:6.1f}"
            line += " |"
        print(line)
    print("C. weekly put spreads")
    for name, res in report["C_weekly_put_spreads"].items():
        for v, x in res.items():
            print(f"  {name:48s} {v:40s} {x['per_year_pct']:5.1f}% up {x['months_in_profit']:.2f} worst month {x['worst_month_pct']:6.1f}% dd {x['largest_drawdown_pct']:6.1f}% worst yr {x['worst_year_pct']:6.1f}% "
                  f"losing yrs {x['losing_years']} max loss/trade {x['largest_possible_loss_per_trade_pct']:5.2f}% 2025-26 {x['per_year_2025_26_pct']:5.1f}% won {x['trades_won']:.2f}")
    print("written", out)


if __name__ == "__main__":
    main()
