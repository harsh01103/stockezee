"""Two checks on our own recorded option quotes.

1. Calibration: the overnight-call model (Black-Scholes at VIX plus a cost allowance) against
   what the same calls really cost and fetched in the recordings, night by night.
2. Arbitrage: box spreads (buy the cheap synthetic future at one strike, sell the dear one at
   another). The payoff at expiry is fixed, so any profit after costs is locked in. Counted only
   when all four quotes printed within a few seconds of each other.

Usage: python -m research.arbitrage   -> backtest/results/arbitrage_<time>/report.json
"""
import json
import math
from datetime import date, datetime
from pathlib import Path

import numpy as np
import polars as pl

from backtest import data, execution
from backtest.lab import LOT, STEP
from research.overnight_calls import COST_INDEX, COST_PREMIUM, bs_call

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "backtest" / "results"
PUB = ROOT / "data" / "public"
SYNC_MS = 5_000
SETTLEMENT_STT = 50.0      # rupees per lot allowed for tax on the long leg that settles in the money


def ist(col="minute"):
    return ((pl.col(col) * 60_000 + data.IST_OFFSET_MS) // 60_000) % 1440


def calibration(u="NIFTY"):
    days = [d for d in data.recorded_days() if (data.CACHE_DIR / f"{d}.parquet").exists()]
    vix = dict(pl.read_parquet(PUB / "vix_1d.parquet").select("date", "close").iter_rows())
    step, lot = STEP[u], LOT[u]
    rows = []
    for a, b in zip(days[:-1], days[1:]):
        if (date.fromisoformat(b) - date.fromisoformat(a)).days > 4 or a not in vix:
            continue
        da, db = data.load_day(a).with_columns(ist().alias("ist")), data.load_day(b).with_columns(ist().alias("ist"))
        sa = da.filter((pl.col("strike") == 0) & (pl.col("underlying") == u) & pl.col("ist").is_between(15 * 60 + 22, 15 * 60 + 25)).sort("minute")
        sb = db.filter((pl.col("strike") == 0) & (pl.col("underlying") == u) & pl.col("ist").is_between(9 * 60 + 17, 9 * 60 + 20)).sort("minute")
        if sa.is_empty() or sb.is_empty():
            continue
        s0, s1 = sa["ltp"][-1], sb["ltp"][-1]
        exps = sorted(e for e in da.filter((pl.col("underlying") == u) & (pl.col("strike") > 0))["expiry"].unique().to_list() if e > a)
        if not exps:
            continue
        e = exps[0]
        atm = round(s0 / step) * step
        for n in (2, 4, 10):
            k = atm - n * step
            pick = lambda df, lo, hi: df.filter((pl.col("underlying") == u) & (pl.col("expiry") == e) & (pl.col("strike") == float(k))
                                                & (pl.col("option_type") == "CE") & pl.col("ist").is_between(lo, hi)).sort("minute")
            qa, qb = pick(da, 15 * 60 + 22, 15 * 60 + 25), pick(db, 9 * 60 + 17, 9 * 60 + 20)
            if qa.is_empty() or qb.is_empty():
                continue
            qa, qb = qa.row(-1, named=True), qb.row(-1, named=True)
            p_in = execution.buy_price(qa["bid"], qa["ask"])
            p_out = execution.exit_fill("BUY", qb["ltp"], qb["bid"], qb["ask"])
            if p_in is None or p_out is None:
                continue
            real = ((p_out - p_in) * lot - execution.charges(p_in, lot, True) - execution.charges(p_out, lot, False)) / (p_in * lot)
            t0 = (date.fromisoformat(e) - date.fromisoformat(a)).days / 365
            t1 = max(((date.fromisoformat(e) - date.fromisoformat(b)).days + 0.26) / 365, 0.0)
            vol = vix[a] / 100
            m_in = bs_call(s0, k, t0, vol)
            model = (bs_call(s1, k, t1, vol) - m_in - COST_PREMIUM * m_in - COST_INDEX * s0) / m_in
            mid = (qa["bid"] + qa["ask"]) / 2 if qa["bid"] > 0 and qa["ask"] > 0 else None
            rows.append({"night": a, "strikes_itm": n, "real": real, "model": model, "up_day": None,
                         "spread_pct": (qa["ask"] - qa["bid"]) / mid * 100 if mid else None,
                         "real_premium": p_in, "model_premium": m_in, "index_move_pct": (s1 / s0 - 1) * 100})
    df = pl.DataFrame(rows)
    out = {}
    for n in (2, 4, 10):
        x = df.filter(pl.col("strikes_itm") == n)
        if x.height < 3:
            out[f"{n} strikes in the money"] = {"nights": x.height}
            continue
        out[f"{n} strikes in the money"] = {
            "nights": x.height, "real_avg_return_on_premium_pct": round(float(x["real"].mean() * 100), 2),
            "model_avg_return_on_premium_pct": round(float(x["model"].mean() * 100), 2),
            "model_minus_real_pct": round(float((x["model"] - x["real"]).mean() * 100), 2),
            "correlation": round(float(np.corrcoef(x["real"].to_numpy(), x["model"].to_numpy())[0, 1]), 3),
            "avg_entry_spread_pct_of_premium": round(float(x["spread_pct"].drop_nulls().mean()), 2),
            "real_premium_vs_model_pct": round(float((x["real_premium"] / x["model_premium"] - 1).mean() * 100), 2),
            "nights_won_real": int((x["real"] > 0).sum())}
    return out


def boxes(u="NIFTY"):
    days = [d for d in data.recorded_days() if (data.CACHE_DIR / f"{d}.parquet").exists()]
    step, lot = STEP[u], LOT[u]
    minutes, found, best = 0, [], []
    for day in days:
        df = data.load_day(day)
        opt = df.filter((pl.col("underlying") == u) & (pl.col("strike") > 0) & (pl.col("expiry") >= day))
        if opt.is_empty():
            continue
        e = opt["expiry"].min()
        spot = df.filter((pl.col("strike") == 0) & (pl.col("underlying") == u))
        if spot.is_empty():
            continue
        opt = opt.filter((pl.col("expiry") == e) & (pl.col("bid") > 0) & (pl.col("ask") > 0))
        c = opt.filter(pl.col("option_type") == "CE").select("minute", "strike", pl.col("bid").alias("cb"), pl.col("ask").alias("ca"), pl.col("timestamp").alias("ct"))
        p = opt.filter(pl.col("option_type") == "PE").select("minute", "strike", pl.col("bid").alias("pb"), pl.col("ask").alias("pa"), pl.col("timestamp").alias("pt"))
        j = c.join(p, on=["minute", "strike"]).join(spot.select("minute", pl.col("ltp").alias("spot")), on="minute")
        j = j.filter(((pl.col("strike") - pl.col("spot")).abs() <= 8 * step) & ((pl.col("ct") - pl.col("pt")).abs() <= SYNC_MS))
        for (m,), g in j.partition_by("minute", as_dict=True).items():
            if g.height < 2:
                continue
            minutes += 1
            k, cb, ca, pb, pa = (g[x].to_numpy() for x in ("strike", "cb", "ca", "pb", "pa"))
            t = np.minimum(g["ct"].to_numpy(), g["pt"].to_numpy())
            buy_syn = np.array([execution.buy_price(None, a) - execution.sell_price(b, None) for a, b in zip(ca, pb)]) + k     # cost of a long future
            sell_syn = np.array([execution.sell_price(b, None) - execution.buy_price(None, a) for b, a in zip(cb, pa)]) + k    # proceeds of a short one
            top = -1e9
            for i in range(len(k)):          # buy the synthetic at strike i, sell it at strike j
                for jx in range(len(k)):
                    if i == jx or abs(t[i] - t[jx]) > SYNC_MS:
                        continue
                    fees = (execution.charges(ca[i], lot, True) + execution.charges(pb[i], lot, False)
                            + execution.charges(cb[jx], lot, False) + execution.charges(pa[jx], lot, True) + SETTLEMENT_STT)
                    net = (sell_syn[jx] - buy_syn[i]) * lot - fees
                    top = max(top, net)
                    if net > 0:
                        found.append({"day": day, "minute": int(m), "buy_strike": float(k[i]), "sell_strike": float(k[jx]), "net": round(float(net), 0)})
            best.append(top)
    best = np.array(best)
    by_minute = {}
    for f in found:
        key = (f["day"], f["minute"])
        by_minute[key] = max(by_minute.get(key, 0), f["net"])
    nets = np.array(list(by_minute.values())) if by_minute else np.array([])
    return {"minutes_checked": minutes, "minutes_with_a_locked_in_profit": len(by_minute),
            "share_of_minutes": round(len(by_minute) / max(1, minutes), 5),
            "avg_profit_per_lot_when_found": round(float(nets.mean()), 0) if len(nets) else None,
            "largest_profit_per_lot": round(float(nets.max()), 0) if len(nets) else None,
            "median_best_box_per_minute": round(float(np.median(best)), 0) if len(best) else None,
            "days_with_any": len({k[0] for k in by_minute}), "examples": sorted(found, key=lambda f: -f["net"])[:8]}


def main():
    report = {"run_at": datetime.now().isoformat(timespec="seconds"),
              "calibration_nifty": calibration("NIFTY"), "box_arbitrage_nifty": boxes("NIFTY"), "box_arbitrage_banknifty": boxes("BANKNIFTY")}
    out = OUT / f"arbitrage_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps(report, indent=1))
    print("written", out)


if __name__ == "__main__":
    main()
