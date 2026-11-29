"""Export recorded trading days for the web Demo Lab replay.

Reads the capture pipeline's raw tick files (``OPTIONS/data/raw/<YYYY-MM-DD>/*.parquet``) and writes,
for every usable day and for each of NIFTY and BANKNIFTY, one compact JSON file:

    web/app/public/demo-data/<UNDERLYING>/<YYYY-MM-DD>.json

plus ``web/app/public/demo-data/manifest.json`` listing every exported day, its coverage and expiry,
and every skipped day with the reason.

Per day and underlying the JSON holds (all arrays share the day's minute grid ``times``):

* ``spot``      1-minute OHLC index candles built from real index ticks (``strike == 0``). Minutes with
                no index tick are carried forward from the previous minute and listed in ``filled``.
* ``strikes``   the union of ATM +/-10 strikes over the day (ATM taken from each minute's spot) on the
                nearest recorded expiry.
* ``ce``/``pe`` last traded price per minute per strike (``null`` before the first recorded trade).
* ``ceB``/``ceA``/``peB``/``peA``  best bid / ask per minute, stored as signed offsets from the last
                price in 0.05 ticks (``bid = ltp - ceB * 0.05``, ``ask = ltp + ceA * 0.05``); ``null`` if
                no two-sided quote was recorded yet.
* ``oiCe``/``oiPe`` open interest every 5 minutes (row ``k`` covers minutes ``5k .. 5k+4``).

Both underlyings of one day share the same ``times`` grid so the app can switch index without moving
the replay clock.

Reading a day touches 1,000-3,000 parquet files, so the minute-level aggregation of each day is cached
in ``OPTIONS/data/cache/demo_export/<date>.pkl`` and reused while the day's file count is unchanged.
Days whose JSON output is already up to date are skipped entirely unless ``--force`` is given.

Usage (from the repository root)::

    python OPTIONS/tools/export_demo_days.py            # incremental
    python OPTIONS/tools/export_demo_days.py --force    # rebuild every JSON from the cache
    python OPTIONS/tools/export_demo_days.py --days 2026-07-07 2026-07-08
    python OPTIONS/tools/export_demo_days.py --sample-engine   # (re)write the SAMPLE engine trades

The sample engine file is only written when ``engine/trades.json`` is missing or is itself a sample, so a
real backtest export is never overwritten.
"""

from __future__ import annotations

import argparse
import json
import math
import pickle
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date as Date, datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "OPTIONS" / "data" / "raw"
CACHE_DIR = ROOT / "OPTIONS" / "data" / "cache" / "demo_export"
OUT_DIR = ROOT / "web" / "app" / "public" / "demo-data"

EXPORT_VERSION = 2  # bump when the JSON layout changes (the app reads `v`)
CACHE_VERSION = 1
UNDERLYINGS = {
    "NIFTY": {"lotSize": 65, "strikeStep": 50},
    "BANKNIFTY": {"lotSize": 30, "strikeStep": 100},
}
RATE = 0.065
TICK = 0.05
STRIKES_EACH_SIDE = 10
SESSION_OPEN_MIN = 9 * 60 + 15  # 09:15 IST
SESSION_LAST_MIN = 15 * 60 + 29  # last 1-minute candle starts 15:29
IST_OFFSET_MS = 330 * 60 * 1000
MIN_FILES = 61  # days with 1-60 files are partial captures
MIN_SESSION_MINUTES = 30  # each underlying needs at least this many minutes with real index ticks
COLUMNS = ["timestamp", "underlying", "expiry", "strike", "option_type", "ltp", "bid", "ask", "oi"]
SOURCE_NOTE = (
    "Recorded Upstox market data from this project's capture pipeline: real index ticks for the candles, "
    "real option last price, best bid/ask and open interest for the chain."
)


# --------------------------------------------------------------------------------------------------
# Reading and caching
# --------------------------------------------------------------------------------------------------
def _read_one(path: Path) -> pd.DataFrame | None:
    try:
        return pd.read_parquet(path, columns=COLUMNS)
    except Exception:  # noqa: BLE001 - a corrupt capture file must not stop the export
        try:
            df = pd.read_parquet(path)
        except Exception:  # noqa: BLE001
            return None
        missing = [c for c in COLUMNS if c not in df.columns]
        return None if missing else df[COLUMNS]


def read_day(day: str) -> pd.DataFrame:
    files = sorted((RAW_DIR / day).glob("*.parquet"))
    with ThreadPoolExecutor(max_workers=8) as pool:
        frames = [f for f in pool.map(_read_one, files) if f is not None and len(f)]
    if not frames:
        return pd.DataFrame(columns=COLUMNS)
    return pd.concat(frames, ignore_index=True)


def aggregate_day(day: str, raw: pd.DataFrame) -> dict:
    """Reduce a day's ticks to per-minute index candles and per-minute option quotes."""
    df = raw.copy()
    df["timestamp"] = pd.to_numeric(df["timestamp"], errors="coerce")
    df["strike"] = pd.to_numeric(df["strike"], errors="coerce").fillna(0)
    for c in ("ltp", "bid", "ask", "oi"):
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df = df[df["timestamp"].notna() & (df["ltp"] > 0)]
    df = df.sort_values("timestamp", kind="stable")
    minute = ((df["timestamp"].astype("int64") + IST_OFFSET_MS) // 60_000) % 1440
    df = df.assign(minute=minute.astype(int))
    df = df[(df["minute"] >= SESSION_OPEN_MIN) & (df["minute"] <= SESSION_LAST_MIN)]

    # Index ticks. Older captures label BANKNIFTY index ticks as NIFTY; the level tells them apart.
    idx = df[df["strike"] == 0].copy()
    idx["underlying"] = np.where(idx["ltp"] > 40000, "BANKNIFTY", "NIFTY")
    candles = (
        idx.groupby(["underlying", "minute"])["ltp"].agg(o="first", h="max", l="min", c="last").reset_index()
    )

    opts = df[(df["strike"] > 0) & df["option_type"].isin(["CE", "PE"])].copy()
    opts["expiry"] = opts["expiry"].astype(str)
    opts.loc[opts["bid"] <= 0, "bid"] = np.nan
    opts.loc[opts["ask"] <= 0, "ask"] = np.nan
    opts.loc[opts["oi"] <= 0, "oi"] = np.nan
    quotes = (
        opts.groupby(["underlying", "expiry", "strike", "option_type", "minute"])
        .agg(ltp=("ltp", "last"), bid=("bid", "last"), ask=("ask", "last"), oi=("oi", "last"))
        .reset_index()
    )
    return {"version": CACHE_VERSION, "day": day, "candles": candles, "quotes": quotes}


def load_day(day: str, n_files: int, refresh: bool) -> dict:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = CACHE_DIR / f"{day}.pkl"
    if path.exists() and not refresh:
        try:
            with path.open("rb") as fh:
                cached = pickle.load(fh)
            if cached.get("version") == CACHE_VERSION and cached.get("files") == n_files:
                return cached
        except Exception:  # noqa: BLE001 - rebuild a corrupt cache
            pass
    t0 = time.time()
    agg = aggregate_day(day, read_day(day))
    agg["files"] = n_files
    with path.open("wb") as fh:
        pickle.dump(agg, fh, protocol=pickle.HIGHEST_PROTOCOL)
    print(f"  read {day}: {n_files} files in {time.time() - t0:.1f}s", flush=True)
    return agg


# --------------------------------------------------------------------------------------------------
# Building the JSON payload
# --------------------------------------------------------------------------------------------------
def hhmm(minute: int) -> str:
    return f"{minute // 60:02d}:{minute % 60:02d}"


def _num(v: float, nd: int = 2):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    r = round(float(v), nd)
    return int(r) if r == int(r) else r


def _int(v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    return int(round(float(v)))


def spot_series(candles: pd.DataFrame, und: str, grid: list[int]) -> tuple[pd.DataFrame, list[int]] | None:
    c = candles[candles["underlying"] == und].set_index("minute")[["o", "h", "l", "c"]]
    if len(c) < MIN_SESSION_MINUTES:
        return None
    s = c.reindex(grid)
    missing = s["c"].isna()
    filled_idx = [i for i, m in enumerate(missing) if m]
    close = s["c"].ffill().bfill()
    # A carried-forward minute is a flat candle at the previous close.
    for col in ("o", "h", "l"):
        s[col] = s[col].where(~missing, close)
    s["c"] = close
    return s, filled_idx


def nearest_expiry(quotes: pd.DataFrame, und: str, day: str) -> str | None:
    exps = sorted(e for e in quotes.loc[quotes["underlying"] == und, "expiry"].unique() if e and e >= day)
    return exps[0] if exps else None


def build_payload(day: str, und: str, agg: dict, grid: list[int]) -> dict | None:
    cfg = UNDERLYINGS[und]
    step = cfg["strikeStep"]
    spot = spot_series(agg["candles"], und, grid)
    if spot is None:
        return None
    s, filled = spot
    quotes = agg["quotes"]
    expiry = nearest_expiry(quotes, und, day)
    if expiry is None:
        return None
    q = quotes[(quotes["underlying"] == und) & (quotes["expiry"] == expiry)]
    available = set(q["strike"].astype(int).unique())

    atms = (np.round(s["c"].to_numpy() / step) * step).astype(int)
    wanted: set[int] = set()
    for a in np.unique(atms):
        wanted.update(int(a + k * step) for k in range(-STRIKES_EACH_SIDE, STRIKES_EACH_SIDE + 1))
    strikes = sorted(k for k in wanted if k in available)
    if len(strikes) < 5:
        return None

    q = q[q["strike"].astype(int).isin(strikes)]
    payload: dict = {}
    for kind, key in (("CE", "ce"), ("PE", "pe")):
        qk = q[q["option_type"] == kind]
        ltp = qk.pivot_table(index="minute", columns="strike", values="ltp", aggfunc="last")
        ltp = ltp.reindex(index=grid, columns=strikes).ffill()
        bid = qk.pivot_table(index="minute", columns="strike", values="bid", aggfunc="last")
        bid = bid.reindex(index=grid, columns=strikes).ffill()
        ask = qk.pivot_table(index="minute", columns="strike", values="ask", aggfunc="last")
        ask = ask.reindex(index=grid, columns=strikes).ffill()
        oi = qk.pivot_table(index="minute", columns="strike", values="oi", aggfunc="last")
        oi = oi.reindex(index=grid, columns=strikes).ffill().fillna(0)

        lv = ltp.to_numpy()
        bv = np.round((lv - bid.to_numpy()) / TICK)
        av = np.round((ask.to_numpy() - lv) / TICK)
        payload[key] = [[_num(x) for x in row] for row in lv]
        payload[key + "B"] = [[_int(x) for x in row] for row in bv]
        payload[key + "A"] = [[_int(x) for x in row] for row in av]
        oiv = oi.to_numpy()
        payload["oi" + kind.capitalize()] = [[_int(x) for x in oiv[min(r + 4, len(grid) - 1)]] for r in range(0, len(grid), 5)]

    weekday = Date.fromisoformat(day).strftime("%A")
    real_minutes = len(grid) - len(filled)
    return {
        "v": EXPORT_VERSION,
        "meta": {
            "date": day,
            "weekday": weekday,
            "underlying": und,
            "expiry": expiry,
            "expiryClose": f"{expiry}T15:30:00+05:30",
            "lotSize": cfg["lotSize"],
            "strikeStep": step,
            "rate": RATE,
            "tick": TICK,
            "source": SOURCE_NOTE,
            "coverage": round(real_minutes / max(1, SESSION_LAST_MIN - SESSION_OPEN_MIN + 1), 3),
        },
        "strikes": strikes,
        "times": [hhmm(m) for m in grid],
        "filled": filled,
        "spot": {k: [_num(x) for x in s[k].to_numpy()] for k in ("o", "h", "l", "c")},
        **payload,
    }


def day_grid(agg: dict) -> list[int]:
    """The day's minute grid: from the first minute with both index ticks and option quotes recorded
    (some captures started the index feed before the option chain) to the last index tick."""
    minutes = agg["candles"]["minute"]
    if minutes.empty:
        return []
    start = int(minutes.min())
    quotes = agg["quotes"]["minute"]
    if not quotes.empty:
        start = max(start, int(quotes.min()))
    end = int(minutes.max())
    return list(range(start, end + 1)) if end >= start else []


# --------------------------------------------------------------------------------------------------
# Sample engine trades (clearly labelled; replaced by the real backtest export later)
# --------------------------------------------------------------------------------------------------
def _ist_ms(day: str, hm: str) -> int:
    dt = datetime.fromisoformat(f"{day}T{hm}:00+05:30")
    return int(dt.timestamp() * 1000)


def sample_engine_trades(payloads: dict[str, dict[str, dict]]) -> list[dict]:
    """A simple, deterministic momentum rule run over the exported prices, so the UI has data to show.

    Each day and index: at the first minute 45 minutes after the grid opens, buy the ATM call if the index
    is above its open (else the ATM put), exit at +30% / -20% of premium or 15:15.
    """
    trades: list[dict] = []
    n = 0
    for day in sorted(payloads):
        for und, p in sorted(payloads[day].items()):
            times, closes = p["times"], p["spot"]["c"]
            if len(times) < 120:
                continue
            i0 = 45
            kind = "CE" if closes[i0] >= closes[0] else "PE"
            step = p["meta"]["strikeStep"]
            atm = int(round(closes[i0] / step) * step)
            if atm not in p["strikes"]:
                continue
            col = p["strikes"].index(atm)
            series = p["ce" if kind == "CE" else "pe"]
            entry = series[i0][col]
            if not entry:
                continue
            exit_i, reason = None, "time"
            for i in range(i0 + 1, len(times)):
                px = series[i][col]
                if px is None:
                    continue
                if px >= entry * 1.3:
                    exit_i, reason = i, "target"
                    break
                if px <= entry * 0.8:
                    exit_i, reason = i, "stop"
                    break
                if times[i] >= "15:15":
                    exit_i = i
                    break
            if exit_i is None:
                exit_i = len(times) - 1
            exit_px = series[exit_i][col] or entry
            qty = p["meta"]["lotSize"]
            gross = (exit_px - entry) * qty
            charges = 40 + (entry + exit_px) * qty * 0.0006 + exit_px * qty * 0.00125
            n += 1
            trades.append(
                {
                    "id": f"S{n:04d}",
                    "underlying": und,
                    "expiry": p["meta"]["expiry"],
                    "strike": atm,
                    "option_type": kind,
                    "side": "BUY",
                    "qty": qty,
                    "entry_ts": _ist_ms(day, times[i0]),
                    "entry_price": entry,
                    "exit_ts": _ist_ms(day, times[exit_i]),
                    "exit_price": exit_px,
                    "exit_reason": reason,
                    "net_pnl": round(gross - charges, 2),
                    "strategy": "sample_momentum",
                    "confidence": round(0.5 + min(0.4, abs(closes[i0] - closes[0]) / closes[0] * 50), 2),
                }
            )
    return trades


def write_sample_engine(payloads: dict[str, dict[str, dict]]) -> None:
    path = OUT_DIR / "engine" / "trades.json"
    if path.exists():
        try:
            existing = json.loads(path.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            existing = None
        if not (isinstance(existing, dict) and existing.get("sample") is True):
            print("  engine/trades.json exists and is not a sample: left untouched")
            return
    path.parent.mkdir(parents=True, exist_ok=True)
    doc = {
        "schema": 1,
        "sample": True,
        "label": "SAMPLE - illustrative trades from a simple rule, not the engine's real backtest",
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "trades": sample_engine_trades(payloads),
    }
    path.write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    print(f"  wrote SAMPLE engine trades: {len(doc['trades'])} trades")


# --------------------------------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------------------------------
def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--days", nargs="*", help="only these YYYY-MM-DD days")
    ap.add_argument("--force", action="store_true", help="rewrite JSON even when up to date")
    ap.add_argument("--refresh-cache", action="store_true", help="re-read raw parquet even when cached")
    ap.add_argument("--sample-engine", action="store_true", help="(re)write the SAMPLE engine trades file")
    args = ap.parse_args(argv)

    if not RAW_DIR.exists():
        print(f"raw data folder not found: {RAW_DIR}", file=sys.stderr)
        return 1
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest_path = OUT_DIR / "manifest.json"
    old_manifest = {}
    if manifest_path.exists():
        try:
            old_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            old_manifest = {}
    old_days = {d["date"]: d for d in old_manifest.get("days", [])} if old_manifest.get("version") == EXPORT_VERSION else {}

    all_days = sorted(p.name for p in RAW_DIR.iterdir() if p.is_dir() and len(p.name) == 10)
    selected = set(args.days) if args.days else None
    days_out: list[dict] = []
    skipped: list[dict] = []
    payloads: dict[str, dict[str, dict]] = {}

    for day in all_days:
        n_files = sum(1 for _ in (RAW_DIR / day).glob("*.parquet"))
        if n_files < MIN_FILES:
            skipped.append({"date": day, "files": n_files, "reason": f"only {n_files} capture files"})
            continue
        outputs = {u: OUT_DIR / u / f"{day}.json" for u in UNDERLYINGS}
        prev = old_days.get(day)
        up_to_date = (
            prev is not None
            and prev.get("files") == n_files
            and all(outputs[u].exists() for u in prev.get("underlyings", []))
        )
        in_scope = selected is None or day in selected
        if up_to_date and not ((args.force or args.refresh_cache) and in_scope):
            days_out.append(prev)
            if args.sample_engine:
                payloads[day] = {u: json.loads(outputs[u].read_text(encoding="utf-8")) for u in prev["underlyings"]}
            continue
        if not in_scope:
            if prev:
                days_out.append(prev)
            continue

        print(f"{day}: {n_files} files", flush=True)
        agg = load_day(day, n_files, args.refresh_cache)
        grid = day_grid(agg)
        built: dict[str, dict] = {}
        reasons: list[str] = []
        for und in UNDERLYINGS:
            p = build_payload(day, und, agg, grid) if grid else None
            if p is None:
                reasons.append(f"{und}: fewer than {MIN_SESSION_MINUTES} minutes of index ticks or no chain")
            else:
                built[und] = p
        if not built:
            skipped.append({"date": day, "files": n_files, "reason": "; ".join(reasons)})
            continue
        entry: dict = {
            "date": day,
            "weekday": Date.fromisoformat(day).strftime("%A"),
            "files": n_files,
            "first": hhmm(grid[0]),
            "last": hhmm(grid[-1]),
            "minutes": len(grid),
            "underlyings": sorted(built),
        }
        if reasons:
            entry["notes"] = reasons
        for und, p in built.items():
            path = outputs[und]
            path.parent.mkdir(parents=True, exist_ok=True)
            text = json.dumps(p, separators=(",", ":"))
            path.write_text(text, encoding="utf-8")
            c = p["spot"]
            entry[und] = {
                "expiry": p["meta"]["expiry"],
                "coverage": p["meta"]["coverage"],
                "open": c["o"][0],
                "high": max(c["h"]),
                "low": min(c["l"]),
                "close": c["c"][-1],
                "strikes": len(p["strikes"]),
                "bytes": len(text.encode("utf-8")),
            }
        for und in UNDERLYINGS:
            if und not in built and outputs[und].exists():
                outputs[und].unlink()
        days_out.append(entry)
        payloads[day] = built

    days_out.sort(key=lambda d: d["date"])
    total_bytes = sum(d[u]["bytes"] for d in days_out for u in d["underlyings"])
    manifest = {
        "version": EXPORT_VERSION,
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": SOURCE_NOTE,
        "rate": RATE,
        "underlyings": UNDERLYINGS,
        "days": days_out,
        "skipped": skipped,
        "totalBytes": total_bytes,
    }
    manifest_path.write_text(json.dumps(manifest, indent=1), encoding="utf-8")

    if args.sample_engine:
        write_sample_engine(payloads)

    print(f"\nExported {len(days_out)} days, {total_bytes / 1e6:.1f} MB of day JSON.")
    if skipped:
        print("Skipped days:")
        for s in skipped:
            print(f"  {s['date']}: {s['reason']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
