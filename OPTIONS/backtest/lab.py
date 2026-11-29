"""Strategy lab: many option strategies with a hard stop, on every recorded day.

Signals (when and which way):
  mom / fade      index move over 5/15/30 minutes, in units of the day's own volatility
  orb / orb_fade  break of the opening 15/30/60-minute range
  oi / oi_fade    put open interest building faster than call open interest (near the money)
  press / ..      quote pressure: trades printing near the ask in calls versus puts
  vol / ..        call volume versus put volume
  combo           momentum, open-interest flow and quote pressure agreeing
  clock / ..      fixed times, in the direction of the day so far (or against it)
  gap / gap_fade  opening gap against the previous recorded close (several sizes; with and
                  without the first five minutes confirming it)
  prev / ..       direction of the previous session
  pcr / ..        put-call open-interest ratio near the money
  pain            on expiry days, toward the strike where option writers lose least
  rs / ..         this index against the other one since the open
  basis / ..      change in the futures premium implied by calls and puts
  late / ..       the last hour, in the direction of the early afternoon
  avg / ..        index crossing its own session average
  neutral         fixed times, no direction (straddles, strangles, iron fly, iron condor)

Structures: long option (at the money, in the money), debit spread, credit spread, butterfly,
long straddle, long strangle, iron fly, iron condor.

Exits: stop at a share of the amount at risk, target at a multiple of the stop, time limit,
and always out by 15:15. Stops and targets are seen on mid prices and filled one minute later
at bid/ask with slippage and charges. One trade per day per setting.

The recordings hold best bid and ask prices only (no sizes, no depth), so "order book" factors
here are spread, quote pressure, volume and open-interest flow.

Results are in R: net profit divided by the planned stop loss. Settings are ranked on the
earlier days and scored on the later, unseen days.

Usage: python -m backtest.lab   -> backtest/results/lab_<time>/
"""
import itertools
import json
import math
from datetime import date, datetime

import numpy as np
import polars as pl

from backtest import data, engine, execution

LOT = {"NIFTY": 65, "BANKNIFTY": 30}
STEP = {"NIFTY": 50, "BANKNIFTY": 100}
OPEN_IST, EXIT_IST, LAST_ENTRY_IST = 9 * 60 + 15, 15 * 60 + 15, 14 * 60 + 30
HALF = 16            # strikes kept either side of the opening price
NEAR = 5             # strikes either side of the money used for flow factors
MAX_AGE = 3          # minutes a quote may be carried forward
TEST_SHARE = 0.4     # later share of days never used for ranking
MIN_TRADES = 12
RISK_PER_TRADE = 0.02
TICK = execution.TICK_SIZE

STOPS = [0.25, 0.5]
TARGETS = [None, 1.0, 2.0, 3.0]
HOLDS = [30, 90, 360]


def _ffill(a, limit):
    """Carry the last value forward along the last axis, at most `limit` steps (None = no limit)."""
    idx = np.where(np.isnan(a), 0, np.arange(a.shape[-1]))
    np.maximum.accumulate(idx, axis=-1, out=idx)
    out = np.take_along_axis(a, idx, axis=-1)
    if limit is not None:
        out[(np.arange(a.shape[-1]) - idx) > limit] = np.nan
    return out


class Market:
    """One day, one index: minute arrays for the index and the nearest-expiry option chain."""

    def __init__(self, day, u, prev_close=None, prev_dir=0):
        df = data.load_day(day)
        first = int(df["minute"].min())
        off = OPEN_IST - engine.ist_minute(first * 60_000)
        self.day, self.u, self.t0 = day, u, first + off
        self.T = T = 376
        self.prev_close = prev_close
        self.prev_dir = prev_dir
        s = df.filter((pl.col("strike") == 0) & (pl.col("underlying") == u))
        spot = np.full(T, np.nan)
        t = s["minute"].to_numpy() - self.t0
        ok = (t >= 0) & (t < T)
        spot[t[ok]] = s["ltp"].to_numpy()[ok]
        self.spot = _ffill(spot, None)
        seen = np.flatnonzero(~np.isnan(spot))
        self.ok = bool(len(seen) > 200)
        self.last_seen = int(seen[-1]) if len(seen) else 0
        self.seen0 = int(seen[0]) if len(seen) else 0   # recorder start; opening signals need it near 09:15
        self.from_open = self.seen0 <= 10
        if self.ok and self.from_open:
            self.spot[:seen[0]] = spot[seen[0]]  # the first print stands in for the opening minutes
        opt = df.filter((pl.col("strike") > 0) & (pl.col("underlying") == u) & (pl.col("expiry") >= day))
        if not self.ok or opt.is_empty():
            self.ok = False
            return
        self.expiry = opt["expiry"].min()
        self.is_expiry = self.expiry == day
        opt = opt.filter(pl.col("expiry") == self.expiry)
        step = STEP[u]
        first_spot = self.spot[~np.isnan(self.spot)][0]
        self.k0 = round(first_spot / step) * step - HALF * step
        K = 2 * HALF + 1
        ki = np.rint((opt["strike"].to_numpy() - self.k0) / step).astype(int)
        ti = opt["minute"].to_numpy() - self.t0
        ci = (opt["option_type"].to_numpy() == "PE").astype(int)
        keep = (ki >= 0) & (ki < K) & (ti >= 0) & (ti < T) & (np.abs(opt["strike"].to_numpy() - (self.k0 + ki * step)) < 1e-6)
        self.q = {}
        for name in ("ltp", "bid", "ask", "oi", "volume"):
            a = np.full((K, 2, T), np.nan)
            v = opt[name].to_numpy()
            a[ki[keep], ci[keep], ti[keep]] = v[keep]
            if name in ("bid", "ask"):
                a[a <= 0] = np.nan
            self.q[name] = a
        self.fresh = _ffill(np.where(np.isnan(self.q["ltp"]), np.nan, 1.0), MAX_AGE)  # quote seen recently
        raw = {n: self.q[n].copy() for n in ("ltp", "bid", "ask")}
        self.tick = ~np.isnan(raw["ltp"])  # a real print in that minute
        # a minute's bid/ask belong to that minute's tick: carry the whole row forward together
        idx = np.where(np.isnan(raw["ltp"]), 0, np.arange(T))
        np.maximum.accumulate(idx, axis=-1, out=idx)
        for n in ("ltp", "bid", "ask"):
            a = np.take_along_axis(raw[n], idx, axis=-1)
            a[np.isnan(self.fresh)] = np.nan
            self.q[n] = a
        self.q["oi"] = _ffill(self.q["oi"], None)
        self.q["volume"] = _ffill(self.q["volume"], None)
        mid = np.where(np.isnan(self.q["bid"]) | np.isnan(self.q["ask"]), self.q["ltp"], (self.q["bid"] + self.q["ask"]) / 2)
        self.mid = mid
        self._factors(raw)

    def atm(self, t):
        return int(round((self.spot[t] - self.k0) / STEP[self.u]))

    def _factors(self, raw):
        T, sp = self.T, self.spot
        r = np.diff(np.log(sp), prepend=np.log(sp[0]))
        r[np.isnan(r)] = 0.0
        b = self.seen0 if not self.from_open else 0
        self.sigma = np.array([r[b + 1:t + 1].std() if t >= b + 15 else np.nan for t in range(T)])  # per-minute, day so far
        self.ret = {L: np.concatenate([np.full(L, np.nan), sp[L:] / sp[:-L] - 1]) for L in (5, 15, 30)}
        half = (raw["ask"] - raw["bid"]) / 2
        side = np.clip((raw["ltp"] - (raw["ask"] + raw["bid"]) / 2) / np.where(half > 0, half, np.nan), -1, 1)
        self.oi_flow = {L: np.full(T, np.nan) for L in (15, 30)}
        self.vol_imb = {L: np.full(T, np.nan) for L in (15, 30)}
        self.press = np.full(T, np.nan)
        self.spread = np.full(T, np.nan)
        K = 2 * HALF + 1
        for t in range(15, T):
            if np.isnan(sp[t]):
                continue
            a = self.atm(t)
            lo, hi = max(0, a - NEAR), min(K, a + NEAR + 1)
            for L in (15, 30):
                if t < L:
                    continue
                d_oi = np.nansum(self.q["oi"][lo:hi, :, t] - self.q["oi"][lo:hi, :, t - L], axis=0)
                den = abs(d_oi[0]) + abs(d_oi[1])
                if den > 0:
                    self.oi_flow[L][t] = (d_oi[1] - d_oi[0]) / den  # > 0: puts building faster (support)
                d_v = np.nansum(self.q["volume"][lo:hi, :, t] - self.q["volume"][lo:hi, :, t - L], axis=0)
                if d_v.sum() > 0:
                    self.vol_imb[L][t] = (d_v[0] - d_v[1]) / d_v.sum()
            w = side[lo:hi, :, max(0, t - 4):t + 1]
            if np.isfinite(w).any():
                c, p = np.nanmean(w[:, 0, :]) if np.isfinite(w[:, 0, :]).any() else 0.0, np.nanmean(w[:, 1, :]) if np.isfinite(w[:, 1, :]).any() else 0.0
                self.press[t] = c - p  # > 0: calls lifted at the ask more than puts
            m = self.mid[max(0, a - 1):a + 2, :, t]
            h = (self.q["ask"] - self.q["bid"])[max(0, a - 1):a + 2, :, t]
            if np.isfinite(h / m).any():
                self.spread[t] = np.nanmean(h / m)


# ---------------------------------------------------------------- signals

def _first(mask, sign, start=15, end=LAST_ENTRY_IST - OPEN_IST, base=0):
    start += base
    idx = np.flatnonzero(mask[start:end])
    if not len(idx):
        return None
    t = int(idx[0]) + start
    d = int(np.sign(sign[t]))
    return (t, d) if d else None


def _both(out, name, s):
    if s and s[1]:
        out[name] = s
        out[name.replace("_", "fade_", 1) if "_" in name else name + "fade"] = (s[0], -s[1])


def more_signals(mk, other, out, base):
    """Second batch of signal families (13 Nov 2026)."""
    sp, T, K = mk.spot, mk.T, 2 * HALF + 1
    at = lambda ist: ist - OPEN_IST
    usable = lambda t: t >= base + 5 and not np.isnan(sp[t])
    if mk.prev_close and mk.from_open:
        g = sp[5] / mk.prev_close - 1
        for thr in (0.001, 0.003, 0.005):
            if abs(g) > thr:
                _both(out, f"gap_{thr}", (5, int(np.sign(g))))
        if abs(g) > 0.002 and np.sign(sp[10] - sp[5]) == np.sign(g):
            _both(out, "gapconf_10", (10, int(np.sign(g))))
    if mk.prev_dir and mk.from_open:
        for ist in (9 * 60 + 20, 9 * 60 + 45):
            _both(out, f"prev_{ist}", (at(ist), mk.prev_dir))
    oi = mk.q["oi"]
    for ist in (10 * 60, 11 * 60 + 30, 13 * 60 + 30):
        t = at(ist)
        if not usable(t):
            continue
        a = mk.atm(t)
        lo, hi = max(0, a - NEAR), min(K, a + NEAR + 1)
        c, p = np.nansum(oi[lo:hi, 0, t]), np.nansum(oi[lo:hi, 1, t])
        if c > 0 and p > 0:
            for thr in (1.2, 1.5):
                d = 1 if p / c > thr else -1 if c / p > thr else 0   # heavy put writing read as support
                _both(out, f"pcr_{ist}_{thr}", (t, d))
        if mk.is_expiry:
            strikes = mk.k0 + np.arange(K) * STEP[mk.u]
            co, po = np.nan_to_num(oi[:, 0, t]), np.nan_to_num(oi[:, 1, t])
            pain = [float((co * np.maximum(s - strikes, 0)).sum() + (po * np.maximum(strikes - s, 0)).sum()) for s in strikes]
            target = strikes[int(np.argmin(pain))]
            if abs(target / sp[t] - 1) > 0.002:
                out[f"pain_{ist}"] = (t, int(np.sign(target - sp[t])))
        if other is not None and other.ok and mk.from_open and other.from_open and not np.isnan(other.spot[t]):
            rel = (sp[t] / sp[0] - 1) - (other.spot[t] / other.spot[0] - 1)
            if abs(rel) > 0.0015:
                _both(out, f"rs_{ist}", (t, int(np.sign(rel))))
    # futures premium implied by the at-the-money call and put
    basis = np.full(T, np.nan)
    for t in range(max(base, 0), T):
        if np.isnan(sp[t]):
            continue
        a = mk.atm(t)
        if 0 <= a < K:
            basis[t] = mk.mid[a, 0, t] - mk.mid[a, 1, t] + (mk.k0 + a * STEP[mk.u]) - sp[t]
    for L, thr in ((15, 3.0), (15, 6.0), (30, 6.0)):
        ch = np.concatenate([np.full(L, np.nan), basis[L:] - basis[:-L]]) * (50 / STEP[mk.u])
        ch = np.nan_to_num(ch)
        _both(out, f"basis_{L}_{thr}", _first(np.abs(ch) > thr, ch, start=45, base=base))
    t0, t1 = at(13 * 60 + 15), at(14 * 60 + 15)
    if usable(t0) and usable(t1):
        _both(out, "late_855", (t1, int(np.sign(sp[t1] - sp[t0]))))
    cnt = np.cumsum(~np.isnan(sp))
    avg = np.nancumsum(sp) / np.maximum(cnt, 1)
    side = np.sign(sp - avg)
    for hold in (5, 15):
        cross = np.zeros(T)
        for t in range(base + 30 + hold, T):
            w = side[t - hold + 1:t + 1]
            if side[t - hold] != 0 and (w == -side[t - hold]).all():
                cross[t] = -side[t - hold]   # has stayed on the new side for `hold` minutes
        _both(out, f"avg_{hold}", _first(cross != 0, cross, start=30, base=base))


def signals(mk, other=None):
    """{signal name: (minute index, direction)} for one day. Direction 0 means no direction."""
    out, sp, T = {}, mk.spot, mk.T
    base = 0 if mk.from_open else mk.seen0
    more_signals(mk, other, out, base)
    for L, k in itertools.product((5, 15, 30), (1.0, 2.0)):
        z = mk.ret[L] / (mk.sigma * math.sqrt(L))
        z[~np.isfinite(z)] = 0.0
        s = _first(np.abs(z) > k, z, start=max(20, L), base=base)
        if s:
            out[f"mom_{L}_{k}"] = s
            out[f"fade_{L}_{k}"] = (s[0], -s[1])
    for R in (15, 30, 60) if mk.from_open else ():
        hi, lo = np.nanmax(sp[:R]), np.nanmin(sp[:R])
        brk = np.where(sp > hi, 1.0, np.where(sp < lo, -1.0, 0.0))
        s = _first(brk != 0, brk, start=R)
        if s:
            out[f"orb_{R}"] = s
            out[f"orbfade_{R}"] = (s[0], -s[1])
    for name, src, thr in (("oi", mk.oi_flow, (0.4, 0.7)), ("vol", mk.vol_imb, (0.15, 0.3))):
        for L, k in itertools.product((15, 30), thr):
            x = np.nan_to_num(src[L])
            s = _first(np.abs(x) > k, x, start=45, base=base)
            if s:
                out[f"{name}_{L}_{k}"] = s
                out[f"{name}fade_{L}_{k}"] = (s[0], -s[1])
    for k in (0.15, 0.3):
        x = np.nan_to_num(mk.press)
        s = _first(np.abs(x) > k, x, start=30, base=base)
        if s:
            out[f"press_{k}"] = s
            out[f"pressfade_{k}"] = (s[0], -s[1])
    z = np.nan_to_num(mk.ret[15] / (mk.sigma * math.sqrt(15)))
    agree = np.sign(z) * (np.abs(z) > 1.0)
    for name, parts in (("combo_oi", (mk.oi_flow[15],)), ("combo_press", (mk.press,)), ("combo_all", (mk.oi_flow[15], mk.press))):
        ok = agree != 0
        for p in parts:
            ok &= np.sign(np.nan_to_num(p)) == agree
        s = _first(ok, agree, start=45, base=base)
        if s:
            out[name] = s
    for ist in (9 * 60 + 45, 10 * 60 + 30, 11 * 60 + 30, 13 * 60, 14 * 60):
        t = ist - OPEN_IST
        if np.isnan(sp[t]) or t < base + 5:
            continue
        out[f"neutral_{ist}"] = (t, 0)
        d = int(np.sign(sp[t] - sp[0])) if mk.from_open else 0
        if d:
            out[f"clock_{ist}"] = (t, d)
            out[f"clockfade_{ist}"] = (t, -d)
    if mk.prev_close and mk.from_open and not np.isnan(sp[5]):
        g = sp[5] / mk.prev_close - 1
        if abs(g) > 0.002:
            out["gap"] = (5, int(np.sign(g)))
            out["gapfade"] = (5, -int(np.sign(g)))
    return out


# ---------------------------------------------------------------- structures

def legs_for(structure, d, a):
    """[(strike index, 0 call / 1 put, +1 long / -1 short)]; None if not for this direction."""
    c = 0 if d > 0 else 1
    out_ = 1 if d > 0 else -1   # one strike further out of the money for the bought side
    if d != 0:
        return {
            "long_atm": [(a, c, 1)],
            "long_itm": [(a - 2 * out_, c, 1)],
            "long_otm": [(a + 2 * out_, c, 1)],
            "debit": [(a, c, 1), (a + 3 * out_, c, -1)],
            "debit_itm": [(a - 2 * out_, c, 1), (a + 2 * out_, c, -1)],
            "credit": [(a - 1 * out_, 1 - c, -1), (a - 4 * out_, 1 - c, 1)],
            "fly": [(a, c, 1), (a + 2 * out_, c, -1), (a + 2 * out_, c, -1), (a + 4 * out_, c, 1)],
        }.get(structure)
    return {
        "straddle": [(a, 0, 1), (a, 1, 1)],
        "strangle": [(a + 2, 0, 1), (a - 2, 1, 1)],
        "iron_fly": [(a, 0, -1), (a, 1, -1), (a + 3, 0, 1), (a - 3, 1, 1)],
        "iron_condor": [(a + 2, 0, -1), (a - 2, 1, -1), (a + 5, 0, 1), (a - 5, 1, 1)],
        "condor_wide": [(a + 4, 0, -1), (a - 4, 1, -1), (a + 6, 0, 1), (a - 6, 1, 1)],
    }.get(structure)


DIRECTIONAL = ["long_atm", "long_itm", "long_otm", "debit", "debit_itm", "credit", "fly"]
NEUTRAL = ["straddle", "strangle", "iron_fly", "iron_condor", "condor_wide"]


def _sell_px(bid, ltp):
    p = np.maximum(TICK, np.floor((bid - np.maximum(TICK, bid * execution.SLIPPAGE_PCT)) / TICK + 1e-9) * TICK)
    alt = np.floor(ltp * (1 - execution.NO_QUOTE_HAIRCUT_PCT) / TICK + 1e-9) * TICK
    return np.where(np.isnan(bid), alt, p)


def _buy_px(ask, ltp):
    p = np.ceil((ask + np.maximum(TICK, ask * execution.SLIPPAGE_PCT)) / TICK - 1e-9) * TICK
    alt = np.ceil(ltp * (1 + execution.NO_QUOTE_HAIRCUT_PCT) / TICK - 1e-9) * TICK
    return np.where(np.isnan(ask), alt, p)


class Path:
    """A position opened at minute t: mark-to-mid P&L and the P&L if closed, minute by minute."""

    def __init__(self, mk, t, legs):
        self.ok = False
        K = 2 * HALF + 1
        if any(not (0 <= k < K) for k, _, _ in legs):
            return
        lot = LOT[mk.u]
        end = EXIT_IST - OPEN_IST
        cash, costs, width = 0.0, 0.0, 0.0
        mark = np.zeros(end - t + 1)
        gross = np.zeros(end - t + 1)
        exit_px = []
        for k, c, sign in legs:
            bid, ask = mk.q["bid"][k, c, t], mk.q["ask"][k, c, t]
            price = execution.buy_price(None, ask) if sign > 0 else execution.sell_price(bid, None)
            if price is None or np.isnan(price):
                return
            cash -= sign * price
            costs += execution.charges(price, lot, is_buy=sign > 0)
            sl = slice(t, end + 1)
            mark += sign * mk.mid[k, c, sl]
            px = _sell_px(mk.q["bid"][k, c, sl], mk.q["ltp"][k, c, sl]) if sign > 0 else _buy_px(mk.q["ask"][k, c, sl], mk.q["ltp"][k, c, sl])
            gross += sign * px
            exit_px.append((px, sign < 0))
        self.lot, self.entry_costs, self.exit_px = lot, costs, exit_px
        self.mark = (mark + cash) * lot           # NaN where a leg has no recent quote
        self.close = (gross + cash) * lot          # before exit charges
        if cash < 0:
            self.risk = -cash * lot                # debit paid
        else:
            width = max(abs(l[0] - s[0]) for s in legs if s[2] < 0 for l in legs if l[2] > 0 and l[1] == s[1]) * STEP[mk.u]
            self.risk = (width - cash) * lot
            if self.risk <= 0:
                return
        self.ok = True

    def result(self, stop, target, hold):
        """Net rupees and the planned stop in rupees."""
        r = stop * self.risk
        n = len(self.mark)
        last = min(n - 1, hold)
        m = self.mark[1:last + 1]
        hit = (m <= -r) if target is None else ((m <= -r) | (m >= target * r))
        idx = np.flatnonzero(hit)
        j = min(int(idx[0]) + 2, n - 1) if len(idx) else last   # filled the minute after the trigger
        while j < n and np.isnan(self.close[j]):
            j += 1
        if j >= n:
            return None
        cost = self.entry_costs + sum(execution.charges(float(px[j]), self.lot, is_buy=buying) for px, buying in self.exit_px)
        return float(self.close[j]) - cost, r


# ---------------------------------------------------------------- study

def tstat(x):
    x = np.asarray(x, dtype=float)
    sd = x.std(ddof=1) if len(x) > 1 else 0
    return float(x.mean() / (sd / math.sqrt(len(x)))) if sd > 0 else 0.0


def summarise(r, n_days):
    r = np.asarray(r, dtype=float)
    if not len(r):
        return {"trades": 0}
    eq = np.cumsum(r)
    dd = float((eq - np.maximum.accumulate(np.concatenate([[0], eq]))[1:]).min())
    return {"trades": int(len(r)), "win_rate": round(float((r > 0).mean()), 3), "avg_R": round(float(r.mean()), 3),
            "t": round(tstat(r), 2), "worst_R": round(float(r.min()), 2), "max_drawdown_R": round(dd, 2),
            "monthly_pct_at_2pct_risk": round(float(r.sum()) / n_days * 21 * RISK_PER_TRADE * 100, 1)}


def main():
    days = [d for d in data.recorded_days() if (data.CACHE_DIR / f"{d}.parquet").exists() and d != date.today().isoformat()]
    n_test = int(round(len(days) * TEST_SHARE))
    research, test = days[:-n_test], days[-n_test:]
    rows = []
    prev = {}
    for day in days:
        today = {}
        for u in ("NIFTY", "BANKNIFTY"):
            pd_, pc, complete, pdir = prev.get(u, (None, None, False, 0))
            recent = pd_ is not None and (date.fromisoformat(day) - date.fromisoformat(pd_)).days <= 4
            use = recent and complete
            mk = Market(day, u, pc if use else None, pdir if use else 0)  # a gap needs yesterday's real close
            if not mk.ok:
                continue
            today[u] = mk
            whole = mk.from_open and mk.last_seen >= 370
            prev[u] = (day, float(mk.spot[mk.last_seen]), mk.last_seen >= 370,
                       int(np.sign(mk.spot[mk.last_seen] - mk.spot[0])) if whole else 0)
        for u, mk in today.items():
            sig = signals(mk, today.get("BANKNIFTY" if u == "NIFTY" else "NIFTY"))
            paths = {}
            for name, (t, d) in sig.items():
                for structure in (DIRECTIONAL if d else NEUTRAL):
                    key = (t, d, structure)
                    if key not in paths:
                        paths[key] = Path(mk, t, legs_for(structure, d, mk.atm(t)))
                    p = paths[key]
                    if not p.ok:
                        continue
                    for stop, target, hold in itertools.product(STOPS, TARGETS, HOLDS):
                        res = p.result(stop, target, hold)
                        if res is None:
                            continue
                        rows.append((day, u, name, structure, stop, -1.0 if target is None else target, hold,
                                     res[0], res[0] / res[1], mk.is_expiry))
        print(day, len(rows), flush=True)
    df = pl.DataFrame(rows, schema=["day", "u", "signal", "structure", "stop", "target", "hold", "net", "R", "expiry_day"], orient="row")
    df = df.with_columns(pl.col("signal").str.replace(r"_.*$", "").alias("family"), pl.col("day").is_in(test).alias("is_test"))
    out = engine.RESULTS_DIR / f"lab_{datetime.now():%Y%m%d_%H%M%S}"
    out.mkdir(parents=True, exist_ok=True)
    df.write_parquet(out / "trades.parquet")

    keys = ["u", "signal", "structure", "stop", "target", "hold"]
    agg = lambda d: d.group_by(keys).agg(pl.len().alias("n"), pl.col("R").mean().alias("avg_R"), (pl.col("R") > 0).mean().alias("win"),
                                         (pl.col("R").mean() / (pl.col("R").std() / pl.len().sqrt())).alias("t"), pl.col("R").sum().alias("sum_R"))
    res, tst = agg(df.filter(~pl.col("is_test"))), agg(df.filter(pl.col("is_test")))
    both = res.join(tst, on=keys, suffix="_test").filter((pl.col("n") >= MIN_TRADES) & (pl.col("n_test") >= 6))
    top = both.sort("t", descending=True).head(50)
    pick_r = df.filter(pl.col("is_test")).join(top.select(keys), on=keys)["R"].to_numpy()
    top10 = both.sort("t", descending=True).head(10)

    def fam(col):
        return (df.group_by(col).agg(pl.len().alias("trades"), pl.col("R").mean().round(3).alias("avg_R"), (pl.col("R") > 0).mean().round(3).alias("win"),
                                     (pl.col("R").mean() / (pl.col("R").std() / pl.len().sqrt())).round(2).alias("t_naive"))
                .sort("avg_R", descending=True).to_dicts())

    report = {
        "run_at": datetime.now().isoformat(timespec="seconds"), "days": len(days), "research_days": len(research), "test_days": len(test),
        "settings_tested": res.height, "settings_with_enough_trades": both.height, "unit": "R = net profit / planned stop loss",
        "all_settings": {"median_avg_R_research": round(float(both["avg_R"].median()), 3), "median_avg_R_test": round(float(both["avg_R_test"].median()), 3),
                         "share_positive_research": round(float((both["avg_R"] > 0).mean()), 3), "share_positive_test": round(float((both["avg_R_test"] > 0).mean()), 3),
                         "share_positive_both": round(float(((both["avg_R"] > 0) & (both["avg_R_test"] > 0)).mean()), 3),
                         "rank_correlation_research_vs_test": round(float(both.select(pl.corr("avg_R", "avg_R_test", method="spearman")).item()), 3)},
        "top50_by_research_t": {"research_avg_R": round(float(top["avg_R"].mean()), 3), "test_avg_R": round(float(pick_r.mean()), 3),
                                "test_win_rate": round(float((pick_r > 0).mean()), 3), "share_positive_on_test": round(float((top["avg_R_test"] > 0).mean()), 3)},
        "top10_by_research_t": top10.with_columns(pl.col(pl.Float64).round(3)).to_dicts(),
        "by_family": fam("family"), "by_structure": fam("structure"), "by_stop": fam("stop"), "by_target": fam("target"), "by_hold": fam("hold"),
        "by_underlying": fam("u"), "by_expiry_day": fam("expiry_day"),
    }
    both.write_parquet(out / "settings.parquet")
    (out / "report.json").write_text(json.dumps(report, indent=1, default=str))
    print(json.dumps(report, indent=1, default=str))
    print("written", out)


if __name__ == "__main__":
    main()
