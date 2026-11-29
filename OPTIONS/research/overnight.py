"""Overnight effect: hold the index from the close to the next open.

1. Daily history since 2008, by year, after costs and futures carry.
2. The last 60 days of 5-minute bars (15:25 close to next 09:15 open and 09:20 close).
3. Filters known before the close (VIX level, the day's direction, trend).
4. Our own recorded option quotes: buy an in-the-money call near the close, sell it after the
   next open, at bid/ask with slippage and charges (loss limited to the premium paid).

Costs for the index/futures version: 0.04% per round trip (brokerage, STT, exchange, stamp,
one tick each way) plus carry of 6.5% a year, charged per night held.

Usage: python -m research.overnight   -> backtest/results/overnight_<time>/report.json
"""
import json
import math
from datetime import date, datetime
from pathlib import Path

import numpy as np
import polars as pl

from backtest import data, execution
from backtest.lab import LOT, STEP, Market

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "data" / "public"
OUT = ROOT / "backtest" / "results"
COST = 0.0004
CARRY_PER_NIGHT = 0.065 / 252


def stats(r, nights_per_year=252):
    r = np.asarray(r, dtype=float)
    if len(r) < 5:
        return {"nights": int(len(r))}
    eq = np.cumprod(1 + r)
    sd = r.std(ddof=1)
    return {"nights": int(len(r)), "avg_net_pct": round(float(r.mean() * 100), 4), "positive_share": round(float((r > 0).mean()), 3),
            "t": round(float(r.mean() / (sd / math.sqrt(len(r)))), 2) if sd > 0 else None,
            "annual_pct": round(float((eq[-1] ** (nights_per_year / len(r)) - 1) * 100), 1),
            "worst_night_pct": round(float(r.min() * 100), 2),
            "max_drawdown_pct": round(float((eq / np.maximum.accumulate(eq) - 1).min() * 100), 1)}


def daily(name):
    px = pl.read_parquet(PUB / f"{name}_1d.parquet").sort("date")
    vix = pl.read_parquet(PUB / "vix_1d.parquet").select("date", pl.col("close").alias("vix"))
    d = px.join(vix, on="date", how="left").with_columns(
        (pl.col("open").shift(-1) / pl.col("close") - 1).alias("gross"),
        (pl.col("open").shift(-1) != pl.col("close")).alias("real_open"),
        (pl.col("close") / pl.col("open") - 1).alias("day_ret"),
        (pl.col("close") / pl.col("close").rolling_mean(200) - 1).alias("vs_ma200"),
        (pl.col("close") / pl.col("close").shift(5) - 1).alias("ret5"),
    ).filter(pl.col("real_open") & pl.col("gross").is_not_null() & (pl.col("date") >= "2008-01-01"))
    d = d.with_columns((pl.col("gross") - COST - CARRY_PER_NIGHT).alias("net"), pl.col("date").str.slice(0, 4).alias("year"))
    out = {"all": stats(d["net"]), "gross_avg_pct_per_night": round(float(d["gross"].mean() * 100), 4),
           "by_year": {y: stats(g["net"]) for (y,), g in sorted(d.partition_by("year", as_dict=True).items())}}
    f = {}
    v = d.filter(pl.col("vix").is_not_null())
    med = v["vix"].median()
    for label, m in (("VIX below its median", v["vix"] < med), ("VIX above its median", v["vix"] >= med),
                     ("VIX above 25", v["vix"] > 25), ("after an up day", v["day_ret"] > 0), ("after a down day", v["day_ret"] <= 0),
                     ("above 200-day average", v["vs_ma200"] > 0), ("below 200-day average", v["vs_ma200"] <= 0),
                     ("down day, VIX below 25", (v["day_ret"] <= 0) & (v["vix"] <= 25))):
        f[label] = stats(v.filter(m)["net"])
    out["filters"] = f
    for label, lo, hi in (("2008-2017", "2008", "2018"), ("2018-2022", "2018", "2023"), ("2023-2026", "2023", "2030")):
        out[label] = stats(d.filter((pl.col("year") >= lo) & (pl.col("year") < hi))["net"])
    return out


def five_minute(name):
    m = pl.read_parquet(PUB / f"{name}_5m.parquet")
    rows, prev = [], None
    for dname in sorted(m["date"].unique().to_list()):
        d = m.filter(pl.col("date") == dname).sort("minute")
        first = d.filter(pl.col("minute") == 9 * 60 + 15)
        if prev is not None and first.height:
            rows.append({"to_open": float(first["open"][0]) / prev - 1, "to_0920": float(first["close"][0]) / prev - 1})
        last = d.filter(pl.col("minute") == 15 * 60 + 25)
        prev = float(last["close"][0]) if last.height else None
    df = pl.DataFrame(rows)
    return {"to_0915_open": stats(df["to_open"] - COST - CARRY_PER_NIGHT), "to_0920": stats(df["to_0920"] - COST - CARRY_PER_NIGHT)}


def recorded_options(u="NIFTY"):
    """Buy at 15:25, sell at 09:20 the next recorded session (at most 4 calendar days later)."""
    days = [d for d in data.recorded_days() if (data.CACHE_DIR / f"{d}.parquet").exists()]
    t_in, t_out = 15 * 60 + 25 - 9 * 60 - 15, 5
    variants = {"call 4 strikes in the money": (-4, 0), "call 2 strikes in the money": (-2, 0), "at-the-money call": (0, 0),
                "synthetic future (buy call, sell put)": None}
    res = {k: [] for k in variants}
    index_moves = []
    for a, b in zip(days[:-1], days[1:]):
        if (date.fromisoformat(b) - date.fromisoformat(a)).days > 4:
            continue
        df_a = data.load_day(a)
        first = int(df_a["minute"].min())
        m1 = Market(a, u)
        if not m1.ok or m1.last_seen < t_in or np.isnan(m1.spot[t_in]):
            continue
        # contract must still exist tomorrow: use the nearest expiry after day a
        exps = sorted(e for e in df_a.filter((pl.col("underlying") == u) & (pl.col("strike") > 0))["expiry"].unique().to_list() if e > a)
        if not exps:
            continue
        e = exps[0]
        step, lot = STEP[u], LOT[u]
        atm = round(m1.spot[t_in] / step) * step
        df_b = data.load_day(b)
        m2 = Market(b, u)
        if not m2.ok or not m2.from_open:
            continue

        def quote(df, strike, kind, minute_ist):
            q = df.filter((pl.col("underlying") == u) & (pl.col("expiry") == e) & (pl.col("strike") == float(strike)) & (pl.col("option_type") == kind))
            if q.is_empty():
                return None
            ist = ((q["minute"] * 60_000 + data.IST_OFFSET_MS) // 60_000) % 1440
            q = q.with_columns(ist.alias("ist")).filter(pl.col("ist").is_between(minute_ist - 3, minute_ist)).sort("minute")
            return q.row(-1, named=True) if q.height else None

        index_moves.append(m2.spot[t_out] / m1.spot[t_in] - 1)
        for name, spec in variants.items():
            legs = [(atm + spec[0] * step, "CE", 1)] if spec else [(atm, "CE", 1), (atm, "PE", -1)]
            pnl, paid, ok = 0.0, 0.0, True
            for strike, kind, sign in legs:
                q1, q2 = quote(df_a, strike, kind, 15 * 60 + 25), quote(df_b, strike, kind, 9 * 60 + 20)
                if not q1 or not q2:
                    ok = False
                    break
                p_in = execution.buy_price(q1["bid"], q1["ask"]) if sign > 0 else execution.sell_price(q1["bid"], q1["ask"])
                p_out = execution.exit_fill("BUY" if sign > 0 else "SELL", q2["ltp"], q2["bid"], q2["ask"])
                if p_in is None or p_out is None:
                    ok = False
                    break
                pnl += sign * (p_out - p_in) * lot - execution.charges(p_in, lot, is_buy=sign > 0) - execution.charges(p_out, lot, is_buy=sign < 0)
                paid += p_in * lot if sign > 0 else 0.0
            if ok:
                res[name].append({"night": a, "net": round(pnl, 0), "premium": round(paid, 0)})
    out = {"index_move_same_nights": {"nights": len(index_moves), "avg_pct": round(float(np.mean(index_moves) * 100), 3),
                                      "positive_share": round(float((np.array(index_moves) > 0).mean()), 2)}}
    for name, rows in res.items():
        x = np.array([r["net"] for r in rows])
        if len(x) < 3:
            out[name] = {"nights": len(x)}
            continue
        out[name] = {"nights": len(x), "wins": int((x > 0).sum()), "avg_net_per_lot": round(float(x.mean()), 0), "total": round(float(x.sum()), 0),
                     "worst": round(float(x.min()), 0), "best": round(float(x.max()), 0),
                     "t": round(float(x.mean() / (x.std(ddof=1) / math.sqrt(len(x)))), 2),
                     "avg_premium": round(float(np.mean([r["premium"] for r in rows])), 0)}
    return out


def main():
    report = {"run_at": datetime.now().isoformat(timespec="seconds"),
              "costs": {"round_trip_pct": COST * 100, "carry_pct_per_year": 6.5},
              "nifty_daily": daily("nifty"), "banknifty_daily": daily("banknifty"),
              "nifty_5min_last_60_days": five_minute("nifty"), "banknifty_5min_last_60_days": five_minute("banknifty"),
              "recorded_options_nifty": recorded_options("NIFTY"), "recorded_options_banknifty": recorded_options("BANKNIFTY")}
    out = OUT / f"overnight_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1, default=str))
    r = report["nifty_daily"]
    print("NIFTY all", r["all"], "gross/night", r["gross_avg_pct_per_night"])
    for k in ("2008-2017", "2018-2022", "2023-2026"):
        print(k, r[k])
    for y, s in r["by_year"].items():
        print(" ", y, s.get("avg_net_pct"), s.get("positive_share"), s.get("annual_pct"), s.get("worst_night_pct"), s.get("max_drawdown_pct"))
    for k, s in r["filters"].items():
        print(" ", k, s)
    b = report["banknifty_daily"]
    print("BANKNIFTY all", b["all"])
    for k in ("2008-2017", "2018-2022", "2023-2026"):
        print(k, b[k])
    print("5m nifty", report["nifty_5min_last_60_days"])
    print("5m bank", report["banknifty_5min_last_60_days"])
    for u in ("recorded_options_nifty", "recorded_options_banknifty"):
        print(u)
        for k, s in report[u].items():
            print("  ", k, s)
    print("written", out)


if __name__ == "__main__":
    main()
