"""NFO session windows from the broker's dated exchange calendar (epoch ms)."""
from datetime import datetime, time, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
START = time(8, 0)  # Allow boot before the 08:15 pre-market scheduler.
STOP = time(17, 0)  # Allow the 16:10 closing research run to finish.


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
    today = local.date()
    if windows is None:
        # Without a verified calendar, bound fallback runtime to regular weekday hours so outages never strand the VM on 24/7.
        needed = local.weekday() < 5 and START <= local.time() < STOP
    else:
        sessions = [(start, end) for start, end in windows if start.date() == today]
        needed = False
        if sessions:
            first = min(datetime.combine(today, START, IST), min(start for start, _ in sessions) - timedelta(minutes=30))
            last = max(datetime.combine(today, STOP, IST), max(end for _, end in sessions) + timedelta(minutes=60))
            needed = first <= local < last
    if needed and state in ("deallocated", "stopped"):
        return "start"
    if not needed and state in ("running", "stopped"):
        return "deallocate"
    return None
