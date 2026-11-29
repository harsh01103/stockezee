"""Builds a per-minute market cache from the recorder's raw Parquet files.

For every contract (and each index) it keeps the last tick of each minute, with that
tick's real timestamp. The engine resamples ticks to one-minute bars anyway, so feeding
these rows produces the same bars while making whole-day replays fast.
"""
import glob
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import polars as pl

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
CACHE_DIR = Path(__file__).resolve().parent / "cache"
COLUMNS = ["timestamp", "underlying", "expiry", "strike", "option_type", "ltp", "bid", "ask", "volume", "oi"]
# Recorded from 14 Nov 2026 on; null for earlier days.
BOOK_COLUMNS = (["ltq", "atp", "iv", "tbq", "tsq", "delta", "gamma", "theta", "vega", "depth_levels"]
                + [f"{side}_{kind}{i}" for i in range(1, 6) for side in ("bid", "ask") for kind in ("p", "q")])
IST_OFFSET_MS = 19_800_000
SESSION_START_MIN = 9 * 60 + 15
SESSION_END_MIN = 15 * 60 + 30
MIN_FILES_FOR_A_SESSION = 200


def recorded_days(min_files=MIN_FILES_FOR_A_SESSION):
    days = []
    for d in sorted(p for p in RAW_DIR.iterdir() if p.is_dir()):
        n = sum(1 for _ in d.glob("*.parquet"))
        if n >= min_files:
            days.append(d.name)
    return days


def _read(path):
    try:
        df = pl.read_parquet(path)
    except Exception:
        return None
    missing = [c for c in COLUMNS if c not in df.columns]
    if missing:
        return None
    book = [pl.col(c).cast(pl.Float64) if c in df.columns else pl.lit(None, dtype=pl.Float64).alias(c) for c in BOOK_COLUMNS]
    return df.select(COLUMNS + book).with_columns(
        pl.col("timestamp").cast(pl.Float64),
        pl.col("strike").cast(pl.Float64),
        pl.col("expiry").cast(pl.Utf8).fill_null(""),
        *[pl.col(c).cast(pl.Float64) for c in ("ltp", "bid", "ask", "volume", "oi")],
    )


def build_day(day, force=False):
    out = CACHE_DIR / f"{day}.parquet"
    if out.exists() and not force:
        return day, "cached", pl.scan_parquet(out).select(pl.len()).collect().item()
    files = sorted((RAW_DIR / day).glob("*.parquet"))
    if not files:
        return day, "no data", 0
    # Compact a few flushes at a time. Full-depth recordings can exceed memory
    # if every tick of a session is materialized alongside all the book columns.
    chunks = []
    for offset in range(0, len(files), 48):
        frames = [df for path in files[offset:offset + 48] if (df := _read(path)) is not None]
        if frames:
            chunks.append(_minute_rows(pl.concat(frames, how="vertical_relaxed")))
    if not chunks:
        return day, "no data", 0
    df = _minute_rows(pl.concat(chunks, how="vertical_relaxed"))
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    df.write_parquet(out)
    return day, "built", df.height


def _minute_rows(df):
    ist_min = ((pl.col("timestamp") + IST_OFFSET_MS) // 60_000) % 1440
    df = df.filter(ist_min.is_between(SESSION_START_MIN, SESSION_END_MIN) & (pl.col("ltp") > 0))
    # Older captures labelled the BANKNIFTY index as NIFTY; the price level tells them apart.
    df = df.with_columns(
        pl.when(pl.col("strike") == 0)
        .then(pl.when(pl.col("ltp") > 40000).then(pl.lit("BANKNIFTY")).otherwise(pl.lit("NIFTY")))
        .otherwise(pl.col("underlying"))
        .alias("underlying"),
        (pl.col("timestamp") // 60_000).cast(pl.Int64).alias("minute"),
    )
    keys = ["underlying", "expiry", "strike", "option_type", "minute"]
    df = (
        df.sort(keys + ["timestamp"])
        .unique(subset=keys, keep="last", maintain_order=True)
        .with_columns(pl.lit(0.0).alias("spot"), pl.lit("cache").alias("source_file"))
        .sort(["minute", "underlying", "expiry", "strike", "option_type"])
    )
    return df


def build_all(days=None, workers=None, force=False):
    days = days or recorded_days()
    workers = workers or max(1, min(8, (os.cpu_count() or 2) - 1))
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for day, status, rows in pool.map(build_day, days, [force] * len(days)):
            print(f"{day} {status} rows={rows}", flush=True)
    return days


def load_day(day):
    return pl.read_parquet(CACHE_DIR / f"{day}.parquet")


if __name__ == "__main__":
    build_all(sys.argv[1:] or None)
