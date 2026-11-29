"""NFO session windows from the broker's dated exchange calendar (epoch ms)."""
from datetime import datetime, time, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
START = time(8, 45)
STOP = time(15, 45)


def market_windows(payload, day):
    if payload.get("status") != "success" or not isinstance(payload.get("data"), list):
        raise ValueError("Invalid market calendar")
    windows = []
    for row in payload["data"]:
        if row["exchange"] == "NFO":
            start, end = (datetime.fromtimestamp(row[k] / 1000, IST) for k in ("start_time", "end_time"))
            if start.date() != day or end.date() != day or end <= start:
                raise ValueError("Invalid NFO session timestamps")
            windows.append((start, end))
    return windows


def power_action(now, windows, state):
    local = now.astimezone(IST)
    trading_day = any(start.date() == local.date() for start, _ in windows)
    needed = trading_day and START <= local.time() < STOP
    if needed and state in ("deallocated", "stopped"):
        return "start"
    if not needed and state in ("running", "stopped"):
        return "deallocate"
    return None
