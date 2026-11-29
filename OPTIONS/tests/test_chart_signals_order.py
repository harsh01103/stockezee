"""Spot indicators must be calculated in time order, and give the same answer every run."""
import polars as pl

from research.chart_signals import compute_chart_signals

START_MS = 1_792_000_000_000
MINUTE_MS = 60_000
MINUTES = 300


def _frame():
    rows = []
    for underlying, base in (("NIFTY", 22000.0), ("BANKNIFTY", 55000.0)):
        for minute in range(MINUTES):
            for strike in (100.0, 200.0):
                rows.append({
                    "timestamp": START_MS + minute * MINUTE_MS,
                    "underlying": underlying,
                    "expiry": "2026-10-27",
                    "strike": strike,
                    "option_type": "CE",
                    "ltp": 100.0 + minute,
                    "spot": base + minute,
                    "volume": 1,
                })
    return pl.DataFrame(rows).sort(["timestamp", "underlying", "strike"])


def test_vwap_follows_time_order():
    # With a volume of 1 each minute, VWAP is the running average of spot.
    df = compute_chart_signals(_frame()).filter(pl.col("strike") == 100.0)
    for underlying, base in (("NIFTY", 22000.0), ("BANKNIFTY", 55000.0)):
        vwap = df.filter(pl.col("underlying") == underlying).sort("timestamp")["vwap"].to_list()
        expected = [base + minute / 2 for minute in range(MINUTES)]
        assert all(abs(got - want) < 1e-3 for got, want in zip(vwap, expected))


def test_repeat_runs_match():
    first = compute_chart_signals(_frame())
    for _ in range(25):
        assert compute_chart_signals(_frame()).equals(first)
