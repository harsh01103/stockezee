"""Market clock used by every trading decision.

Live, it is the wall clock. A replay or backtest sets it to the time of the tick being
processed, so time-of-day rules, cooldowns, stale-tick filters and time to expiry behave
exactly as they would have on that day. Only compute timing and the live watchdog keep
using the real clock.
"""
import time as _time
from datetime import datetime, timezone, timedelta

IST = timezone(timedelta(hours=5, minutes=30))

_override_ms = None


def set_ms(epoch_ms):
    """Freeze the clock at a market timestamp (epoch milliseconds)."""
    global _override_ms
    _override_ms = float(epoch_ms)


def clear():
    """Return to the wall clock."""
    global _override_ms
    _override_ms = None


def is_simulated():
    return _override_ms is not None


def now_ms():
    return _override_ms if _override_ms is not None else _time.time() * 1000.0


def now_s():
    return now_ms() / 1000.0


def now():
    """Exchange wall time for rules that compare naive session timestamps."""
    return datetime.fromtimestamp(now_s(), IST).replace(tzinfo=None)
