"""Replay scheduled paper models against local quotes. Run from OPTIONS with
python -m research.paper_replay [YYYY-MM-DD ...]. Zero arguments replay the minute cache.
Ledgers stay in a temporary directory. No broker, web API or daily-history refresh is used.
"""
import json
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

import polars as pl

from backtest import data
from strategies import index_trend, overnight_up, risk, trend_calls


def decision_minutes(day):
    cache = data.CACHE_DIR / f"{day}.parquet"
    files = [cache] if cache.exists() else sorted((data.RAW_DIR / day).glob("*.parquet"))
    if not files:
        raise ValueError(f"No local recordings for {day}")
    cols = ["timestamp", "underlying", "expiry", "strike", "option_type", "ltp", "bid", "ask"]
    ticks = pl.scan_parquet(files).select(cols).filter(pl.col("ltp") > 0)
    minute = (pl.col("timestamp") // 60000).cast(pl.Int64)
    ist = (minute + 330) % 1440
    # Overnight exits may need a later quote if the recorder started after 09:30.
    bars = (ticks.with_columns(minute.alias("minute"))
            .filter(ist.is_between(555, 940))
            .group_by("minute", "underlying", "expiry", "strike", "option_type")
            .agg(pl.col("timestamp").max(), *[pl.col(c).sort_by("timestamp").last() for c in ("ltp", "bid", "ask")])
            .sort("minute").collect(engine="streaming"))
    return bars.partition_by("minute", maintain_order=True)


def replay(days, folder):
    history = index_trend.load_history()
    paths = {name: folder / f"{name}.json" for name in ("spread", "index", "calls", "overlay")}
    hr = trend_calls.load_config()
    spread = {**overnight_up.load_config(), "limits": risk.load_limits(), "limit_ledgers": [paths["spread"]]}
    overlay = {**trend_calls.overnight_config(hr), "limit_ledgers": [paths["calls"], paths["overlay"]],
               "month_stop_ledger": paths["calls"]}
    for day in days:
        first_exit_seen = False
        for bars in decision_minutes(day):
            epoch = (int(bars["minute"][0]) + 1) * 60 - 0.001
            now = datetime.fromtimestamp(epoch, timezone(timedelta(hours=5, minutes=30)))
            minute = now.hour * 60 + now.minute
            if first_exit_seen and 571 <= minute < 920:
                continue
            for name, cfg in (("spread", spread), ("overlay", overlay)):
                overnight_up.on_cycle(bars, now, cfg, paths[name])
            if minute >= 570:
                for name in ("spread", "overlay"):
                    if paths[name].exists():
                        trades = json.loads(paths[name].read_text())["trades"]
                        if any(t["day"] < day and t["status"] == "OPEN" for t in trades):
                            break
                else:
                    first_exit_seen = True
            if 920 <= minute < 930:
                trend_calls.on_cycle(bars, now, hr, paths["calls"], paths["overlay"], history=history)
            if minute >= 925:
                index_trend.on_cycle(bars, now, ledger_path=paths["index"], history=history)
    for name, path in paths.items():
        ledger = json.loads(path.read_text()) if path.exists() else {}
        trades = ledger.get("trades", [])
        closed = [t for t in trades if t["status"] == "CLOSED"]
        print(name, "statuses", dict(Counter(t["status"] for t in trades)),
              "closed net INR", round(sum(t["net_pnl"] for t in closed), 2),
              "exit bases", dict(Counter(t.get("exit_basis", "index") for t in closed)),
              "skips", dict(Counter(d["skipped"] for d in ledger.get("decisions", {}).values() if "skipped" in d)))
        if ledger.get("account"):
            print("index marked account INR", ledger["account"]["value"])


if __name__ == "__main__":
    days = sorted(set(sys.argv[1:])) or sorted(p.stem for p in data.CACHE_DIR.glob("*.parquet"))
    if not days:
        raise SystemExit("No cached sessions found. Supply a recorded date as YYYY-MM-DD.")
    print(f"{len(days)} recorded dates from {days[0]} through {days[-1]}", flush=True)
    with TemporaryDirectory() as tmp:
        replay(days, Path(tmp))
