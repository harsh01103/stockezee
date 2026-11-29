"""Long-history checks on public index data (NIFTY, NIFTY Bank, India VIX; daily from 2007-08,
5-minute for the last 60 days). Run `python -m research.public_data` first.

A. Opening-gap follow: does the index keep going the gap's way after the open?
B. Expiry-day condor: how often does the index end outside the short strikes and the wings?
C. Volatility premium: India VIX against the volatility that followed, and a weekly defined-risk
   iron condor priced with Black-Scholes at VIX (no skew: a model price, not a recorded one).
D. Daily rules on the index: trend, short-term reversal, overnight versus intraday, calendar.
E. Machine-learning direction model, walk-forward by year.

Index returns are before leverage. Costs: 0.03% per round trip on index trades.

Usage: python -m research.longrun   -> backtest/results/longrun_<time>/report.json
"""
import json
import math
from datetime import date, datetime
from pathlib import Path

import numpy as np
import polars as pl
from scipy.stats import norm
from sklearn.ensemble import HistGradientBoostingClassifier

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "data" / "public"
OUT = ROOT / "backtest" / "results"
COST = 0.0003
SPLIT = "2018-01-01"
RECORDED_FROM, RECORDED_TO = "2026-06-23", "2026-08-18"   # our own recordings; reported apart


def tstat(x):
    x = np.asarray(x, dtype=float)
    return round(float(x.mean() / (x.std(ddof=1) / math.sqrt(len(x)))), 2) if len(x) > 2 and x.std(ddof=1) > 0 else None


def perf(daily, label=""):
    """Annualised figures for a series of daily returns (zeros on days with no position)."""
    r = np.asarray(daily, dtype=float)
    if len(r) < 30:
        return {"days": len(r)}
    eq = np.cumprod(1 + r)
    dd = float((eq / np.maximum.accumulate(eq) - 1).min())
    ann = float(eq[-1] ** (252 / len(r)) - 1)
    sd = r.std(ddof=1)
    return {"days": len(r), "in_market": round(float((r != 0).mean()), 2), "annual_pct": round(ann * 100, 1),
            "monthly_pct": round(((1 + ann) ** (1 / 12) - 1) * 100, 2), "sharpe": round(float(r.mean() / sd * math.sqrt(252)), 2) if sd > 0 else None,
            "max_drawdown_pct": round(dd * 100, 1)}


def halves(dates, r):
    d = np.asarray(dates)
    return {"2008-2017": perf(r[d < SPLIT]), "2018-2026": perf(r[d >= SPLIT])}


# ------------------------------------------------------------------ A. gap

def gap_daily(px, name):
    d = px.with_columns((pl.col("open") / pl.col("close").shift(1) - 1).alias("gap"),
                        (pl.col("close") / pl.col("open") - 1).alias("oc"),
                        (pl.col("high") / pl.col("open") - 1).alias("up"), (1 - pl.col("low") / pl.col("open")).alias("down")).drop_nulls()
    d = d.filter(pl.col("open") != pl.col("close").shift(1))   # early years carry the previous close as the open
    out = {}
    for thr in (0.002, 0.005):
        g = d.filter(pl.col("gap").abs() >= thr)
        sign = np.sign(g["gap"].to_numpy())
        follow = sign * g["oc"].to_numpy()
        fav = np.where(sign > 0, g["up"].to_numpy(), g["down"].to_numpy())
        adv = np.where(sign > 0, g["down"].to_numpy(), g["up"].to_numpy())
        x = 0.0025   # about 60 NIFTY points: the index move behind a 25% move in the option
        only_fav, only_adv, both = (fav >= x) & (adv < x), (adv >= x) & (fav < x), (fav >= x) & (adv >= x)
        dates = g["date"].to_numpy()
        rows = {}
        for label, m in (("2008-2017", dates < SPLIT), ("2018-2026", (dates >= SPLIT) & ~((dates >= RECORDED_FROM) & (dates <= RECORDED_TO))),
                         ("our recorded period", (dates >= RECORDED_FROM) & (dates <= RECORDED_TO))):
            if m.sum() < 5:
                continue
            f = follow[m]
            rows[label] = {"gap_days": int(m.sum()), "open_to_close_in_gap_direction_pct": round(float(f.mean() * 100), 3),
                           "share_ending_gap_way": round(float((f > 0).mean()), 3), "t": tstat(f),
                           "target_first_at_best": round(float((only_fav[m].sum() + both[m].sum()) / max(1, (only_fav[m] | only_adv[m] | both[m]).sum())), 3),
                           "target_first_at_worst": round(float(only_fav[m].sum() / max(1, (only_fav[m] | only_adv[m] | both[m]).sum())), 3)}
        out[f"gap>={thr * 100:.1f}%"] = rows
    return out


def gap_intraday(m5, name):
    """Entry at the 09:20 bar's close; first touch of +/-0.25% decides, else out at 15:15."""
    days = sorted(m5["date"].unique().to_list())
    res, prev_close = [], None
    for dname in days:
        d = m5.filter(pl.col("date") == dname).sort("minute")
        mins = d["minute"].to_numpy()
        if prev_close is None or mins[0] > 9 * 60 + 20 or mins[-1] < 15 * 60:
            prev_close = float(d["close"][-1]) if mins[-1] >= 15 * 60 + 20 else None
            continue
        o = float(d["open"][0])
        entry_row = d.filter(pl.col("minute") == 9 * 60 + 20)
        gap = o / prev_close - 1
        this_close = float(d["close"][-1]) if mins[-1] >= 15 * 60 + 20 else None
        if abs(gap) >= 0.002 and entry_row.height:
            e = float(entry_row["close"][0])
            s = 1 if gap > 0 else -1
            x = 0.0025 * e
            after = d.filter((pl.col("minute") > 9 * 60 + 20) & (pl.col("minute") <= 15 * 60 + 10))
            outcome = None
            for hi, lo in zip(after["high"].to_list(), after["low"].to_list()):
                fav = (hi - e) >= x if s > 0 else (e - lo) >= x
                adv = (e - lo) >= x if s > 0 else (hi - e) >= x
                if fav and adv:
                    outcome = "both_in_one_bar"
                    break
                if fav or adv:
                    outcome = "target" if fav else "stop"
                    break
            if outcome is None:
                outcome = "time_up" if s * (float(after["close"][-1]) - e) > 0 else "time_down"
            res.append({"date": dname, "gap_pct": round(gap * 100, 2), "outcome": outcome,
                        "recorded_by_us": RECORDED_FROM <= dname <= RECORDED_TO or dname in ("2026-10-12", "2026-10-13")})
        prev_close = this_close
    fresh = [r for r in res if not r["recorded_by_us"]]
    count = lambda rows, k: sum(r["outcome"] == k for r in rows)
    return {"sessions": len(days), "gap_days_not_in_our_recordings": len(fresh),
            "target_first": count(fresh, "target"), "stop_first": count(fresh, "stop"),
            "neither_ended_up": count(fresh, "time_up"), "neither_ended_down": count(fresh, "time_down"),
            "both_in_one_bar": count(fresh, "both_in_one_bar"), "days": fresh}


# ------------------------------------------------------------------ B. condor

def condor_daily(px, vix):
    d = px.join(vix.select("date", pl.col("close").alias("vix")), on="date", how="left").with_columns(
        (pl.col("close") / pl.col("open") - 1).abs().alias("move"), pl.col("vix").shift(1).alias("vix_prev")).drop_nulls()
    d = d.with_columns(pl.col("date").str.to_date().dt.weekday().alias("wd"))
    rec = d.filter((pl.col("date") >= RECORDED_FROM) & (pl.col("date") <= RECORDED_TO))
    lo, hi = float(rec["vix_prev"].min()), float(rec["vix_prev"].max())
    short, wing = 150 / 24500, 250 / 24500     # distances as a share of the index
    credit_pts, cost = 7.6, 110.0                # average of the recorded days, per lot of 65
    out = {"vix_range_in_recorded_period": [round(lo, 1), round(hi, 1)]}
    for label, f in (("all days since 2008", d), ("days with VIX in the recorded range", d.filter(pl.col("vix_prev").is_between(lo, hi))),
                     ("2018-2026, VIX in the recorded range", d.filter(pl.col("vix_prev").is_between(lo, hi) & (pl.col("date") >= SPLIT))),
                     ("our recorded period", rec)):
        mv = f["move"].to_numpy()
        spot = 24500.0
        loss_pts = np.clip(mv - short, 0, wing - short) * spot
        pnl = (credit_pts - loss_pts) * 65 - cost
        out[label] = {"days": int(len(mv)), "ends_beyond_short_strike": round(float((mv > short).mean()), 3),
                      "ends_beyond_wing": round(float((mv > wing).mean()), 3), "win_rate": round(float((pnl > 0).mean()), 3),
                      "avg_net_per_lot": round(float(pnl.mean()), 0), "worst": round(float(pnl.min()), 0)}
    out["note"] = "open-to-close move stands in for 10:30-to-close; credit fixed at the recorded average, so high-VIX eras are excluded rather than repriced"
    return out


def condor_intraday(m5):
    rows = []
    for dname in sorted(m5["date"].unique().to_list()):
        d = m5.filter(pl.col("date") == dname).sort("minute")
        e = d.filter(pl.col("minute") == 10 * 60 + 30)
        if not e.height or d["minute"][-1] < 15 * 60 + 20:
            continue
        s0, s1 = float(e["open"][0]), float(d["close"][-1])
        after = d.filter(pl.col("minute") >= 10 * 60 + 30)
        rows.append({"date": dname, "weekday": date.fromisoformat(dname).isoweekday(), "move": abs(s1 - s0),
                     "max_excursion": max(float(after["high"].max()) - s0, s0 - float(after["low"].min()))})
    df = pl.DataFrame(rows)
    out = {}
    for label, f in (("all sessions", df), ("Tuesdays (weekly expiry)", df.filter(pl.col("weekday") == 2))):
        out[label] = {"days": f.height, "ended_beyond_150": int((f["move"] > 150).sum()), "ended_beyond_250": int((f["move"] > 250).sum()),
                      "touched_175_stop": int((f["max_excursion"] >= 175).sum()), "median_move": round(float(f["move"].median()), 0)}
    return out


# ------------------------------------------------------------------ C. volatility premium

def bs(spot, strike, t, vol, call):
    if t <= 0:
        return max(0.0, spot - strike) if call else max(0.0, strike - spot)
    d1 = (math.log(spot / strike) + 0.5 * vol * vol * t) / (vol * math.sqrt(t))
    d2 = d1 - vol * math.sqrt(t)
    return spot * norm.cdf(d1) - strike * norm.cdf(d2) if call else strike * norm.cdf(-d2) - spot * norm.cdf(-d1)


def vol_premium(px, vix):
    d = px.join(vix.select("date", pl.col("close").alias("vix")), on="date").sort("date")
    c, v, dates = d["close"].to_numpy(), d["vix"].to_numpy() / 100, d["date"].to_numpy()
    lr = np.diff(np.log(c))
    realised = np.array([lr[i:i + 21].std(ddof=1) * math.sqrt(252) if i + 21 <= len(lr) else np.nan for i in range(len(c))])
    ok = ~np.isnan(realised)
    out = {"vix_minus_realised_next_21d": {"avg_vol_points": round(float((v[ok] - realised[ok]).mean() * 100), 2),
                                           "share_of_days_vix_higher": round(float((v[ok] > realised[ok]).mean()), 3)}}
    step, hold = 50, 5
    for name, sd_short, sd_wing, stop in (("1.0sd shorts, stop at short strike", 1.0, 1.5, True), ("1.0sd shorts, no stop", 1.0, 1.5, False),
                                          ("1.5sd shorts, stop at short strike", 1.5, 2.0, True), ("0.7sd shorts, stop at short strike", 0.7, 1.2, True)):
        rets, when = [], []
        i = 1
        while i + hold < len(c):
            s0, iv = c[i], v[i]
            t0 = hold / 252
            sd = s0 * iv * math.sqrt(t0)
            kc, kp = round((s0 + sd_short * sd) / step) * step, round((s0 - sd_short * sd) / step) * step
            wc, wp = round((s0 + sd_wing * sd) / step) * step, round((s0 - sd_wing * sd) / step) * step
            if wc <= kc or wp >= kp:
                i += hold
                continue
            value = lambda s, t, vol: (bs(s, kc, t, vol, True) + bs(s, kp, t, vol, False) - bs(s, wc, t, vol, True) - bs(s, wp, t, vol, False))
            credit = value(s0, t0, iv) * 0.94                      # 6% of the credit lost to spreads on four legs
            fees = 4 * 2 * 25 / 65                                  # eight orders, in index points per lot of 65
            max_loss = max(wc - kc, kp - wp) - credit + fees
            end = None
            for j in range(1, hold + 1):
                s, t = c[i + j], (hold - j) / 252
                if stop and j < hold and (s >= kc or s <= kp):
                    end = value(s, t, v[i + j]) * 1.06
                    break
            if end is None:
                end = value(c[i + hold], 0, iv)
            rets.append((credit - end - fees) / max_loss)        # return on the capital at risk
            when.append(dates[i])
            i += hold
        r, w = np.array(rets), np.array(when)
        res = {}
        for label, m in (("2008-2017", w < SPLIT), ("2018-2026", w >= SPLIT)):
            x = r[m]
            eq = np.cumsum(x)
            res[label] = {"trades": int(len(x)), "win_rate": round(float((x > 0).mean()), 3), "avg_return_on_risk_pct": round(float(x.mean() * 100), 2),
                          "t": tstat(x), "worst_pct": round(float(x.min() * 100), 0),
                          "monthly_pct_on_risk_capital": round(float(x.mean() * 100 * 21 / hold), 1),
                          "max_drawdown_pct_of_risk_capital": round(float((eq - np.maximum.accumulate(np.concatenate([[0], eq]))[1:]).min() * 100), 0)}
        out[f"weekly iron condor, {name}"] = res
    out["note"] = "priced at VIX with no skew and a flat 6% spread cost; real put wings cost more, so real credits are lower than modelled"
    return out


# ------------------------------------------------------------------ D. daily rules

def daily_rules(px):
    d = px.sort("date")
    o, c, dates = d["open"].to_numpy(), d["close"].to_numpy(), d["date"].to_numpy()
    cc = np.concatenate([[0], c[1:] / c[:-1] - 1])
    oc = c / o - 1
    on = np.concatenate([[0], o[1:] / c[:-1] - 1])
    real_open = np.concatenate([[False], o[1:] != c[:-1]])

    def run(pos, ret=cc):
        pos = np.nan_to_num(np.asarray(pos, dtype=float))
        held = np.concatenate([[0], pos[:-1]])                   # decided at one close, held over the next day
        turn = np.abs(np.diff(np.concatenate([[0], held])))
        return held * ret - turn * COST / 2

    out = {"buy and hold": halves(dates, cc)}
    for n in (20, 60, 120, 250):
        mom = np.concatenate([np.full(n, 0.0), np.sign(c[n:] / c[:-n] - 1)])
        out[f"trend {n}d, long/short"] = halves(dates, run(mom))
        out[f"trend {n}d, long only"] = halves(dates, run(np.maximum(mom, 0)))
    for fast, slow in ((10, 50), (50, 200)):
        ma = lambda n: np.concatenate([np.full(n - 1, np.nan), np.convolve(c, np.ones(n) / n, mode="valid")])
        out[f"moving average {fast}/{slow}, long/short"] = halves(dates, run(np.sign(ma(fast) - ma(slow))))
    for n in (2, 3, 5):
        rev = np.concatenate([np.full(n, 0.0), -np.sign(c[n:] / c[:-n] - 1)])
        out[f"reversal after {n} days"] = halves(dates, run(rev))
    delta = np.diff(c, prepend=c[0])
    up, dn = np.maximum(delta, 0), np.maximum(-delta, 0)
    rsi = np.full(len(c), 50.0)
    for i in range(2, len(c)):
        u, w = up[i - 1:i + 1].mean(), dn[i - 1:i + 1].mean()
        rsi[i] = 100 * u / (u + w) if u + w > 0 else 50
    ma200 = np.concatenate([np.full(199, np.nan), np.convolve(c, np.ones(200) / 200, mode="valid")])
    out["RSI(2) below 10 in an uptrend, long next day"] = halves(dates, run(((rsi < 10) & (c > ma200)).astype(float)))
    m = real_open
    out["overnight only (close to open)"] = halves(dates[m], (on - COST)[m])
    out["intraday only (open to close)"] = halves(dates[m], (oc - COST)[m])
    gap_follow = np.where(np.abs(on) >= 0.002, np.sign(on) * oc - COST, 0.0)
    out["gap follow, open to close (index)"] = halves(dates[m], gap_follow[m])
    out["gap fade, open to close (index)"] = halves(dates[m], np.where(np.abs(on) >= 0.002, -np.sign(on) * oc - COST, 0.0)[m])
    wd = np.array([date.fromisoformat(x).isoweekday() for x in dates])
    for k, nm in ((1, "Monday"), (2, "Tuesday"), (3, "Wednesday"), (4, "Thursday"), (5, "Friday")):
        out[f"long on {nm} only"] = halves(dates, np.where(wd == k, cc - COST, 0.0))
    dom = np.array([int(x[8:]) for x in dates])
    out["turn of month (last 2, first 3 sessions)"] = halves(dates, np.where((dom >= 27) | (dom <= 4), cc, 0.0))
    return out


# ------------------------------------------------------------------ E. machine learning

def ml_direction(px, bank, vix):
    d = (px.join(bank.select("date", pl.col("close").alias("bank")), on="date", how="left")
           .join(vix.select("date", pl.col("close").alias("vix")), on="date", how="left").sort("date"))
    c, o, h, low = (d[k].to_numpy() for k in ("close", "open", "high", "low"))
    dates = d["date"].to_numpy()
    feats = {}
    for n in (1, 2, 3, 5, 10, 20, 60):
        feats[f"ret_{n}"] = np.concatenate([np.full(n, np.nan), c[n:] / c[:-n] - 1])
    lr = np.diff(np.log(c), prepend=np.log(c[0]))
    for n in (5, 20, 60):
        feats[f"vol_{n}"] = np.array([lr[i - n + 1:i + 1].std() if i >= n else np.nan for i in range(len(c))])
    feats["range"] = (h - low) / c
    feats["close_in_range"] = np.where(h > low, (c - low) / np.where(h > low, h - low, 1), 0.5)
    feats["gap"] = np.concatenate([[np.nan], o[1:] / c[:-1] - 1])
    feats["intraday"] = c / o - 1
    v = d["vix"].to_numpy()
    feats["vix"] = v
    feats["vix_chg_1"] = np.concatenate([[np.nan], v[1:] / v[:-1] - 1])
    feats["vix_chg_5"] = np.concatenate([np.full(5, np.nan), v[5:] / v[:-5] - 1])
    feats["vix_vs_realised"] = v / 100 - feats["vol_20"] * math.sqrt(252)
    b = d["bank"].to_numpy()
    feats["bank_rel_5"] = np.concatenate([np.full(5, np.nan), b[5:] / b[:-5] - 1]) - feats["ret_5"]
    feats["weekday"] = np.array([date.fromisoformat(x).isoweekday() for x in dates], dtype=float)
    X = np.column_stack(list(feats.values()))
    nxt = np.concatenate([c[1:] / c[:-1] - 1, [np.nan]])          # next day's close-to-close return
    y = (nxt > 0).astype(int)
    years = np.array([int(x[:4]) for x in dates])
    strat, hits, used = np.zeros(len(c)), [], np.zeros(len(c), dtype=bool)
    for yr in range(2014, int(years.max()) + 1):
        tr = (years < yr) & ~np.isnan(nxt) & (years >= 2008)
        te = (years == yr) & ~np.isnan(nxt)
        if tr.sum() < 500 or not te.any():
            continue
        model = HistGradientBoostingClassifier(max_depth=3, learning_rate=0.03, max_iter=200, l2_regularization=1.0,
                                               min_samples_leaf=40, random_state=0).fit(X[tr], y[tr])
        p = model.predict_proba(X[te])[:, 1]
        pos = np.where(p > 0.55, 1.0, np.where(p < 0.45, -1.0, 0.0))
        strat[te] = pos * nxt[te] - np.abs(pos) * COST
        used[te] = True
        hits += list(((p > 0.5) == (y[te] == 1)))
    r = strat[used]
    return {"test_years": "2014-2026, each year predicted by a model trained only on earlier years",
            "direction_accuracy": round(float(np.mean(hits)), 3), "share_of_days_up": round(float(y[used].mean()), 3),
            "days_traded_share": round(float((r != 0).mean()), 2), "strategy": perf(r),
            "buy_and_hold_same_days": perf(nxt[used])}


def main():
    px, bank, vix = (pl.read_parquet(PUB / f"{n}_1d.parquet") for n in ("nifty", "banknifty", "vix"))
    m5, b5 = pl.read_parquet(PUB / "nifty_5m.parquet"), pl.read_parquet(PUB / "banknifty_5m.parquet")
    report = {
        "run_at": datetime.now().isoformat(timespec="seconds"),
        "data": {"nifty_daily": [px["date"].min(), px["date"].max(), px.height], "five_minute_sessions": m5["date"].n_unique()},
        "A_gap_follow": {"nifty_daily": gap_daily(px, "nifty"), "banknifty_daily": gap_daily(bank, "banknifty"),
                         "nifty_5min_last_60_days": gap_intraday(m5, "nifty"), "banknifty_5min_last_60_days": gap_intraday(b5, "banknifty")},
        "B_expiry_condor": {"daily": condor_daily(px, vix), "five_minute_last_60_days": condor_intraday(m5)},
        "C_volatility_premium": vol_premium(px, vix),
        "D_daily_rules": daily_rules(px),
        "E_machine_learning": ml_direction(px, bank, vix),
    }
    out = OUT / f"longrun_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1, default=str))
    print(json.dumps(report, indent=1, default=str))
    print("written", out)


if __name__ == "__main__":
    main()
