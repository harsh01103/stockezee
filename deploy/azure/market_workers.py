"""Reconcile the two market workers on the always-on dashboard VM."""
import json
import logging
import os
import subprocess
from datetime import datetime, timedelta
from pathlib import Path
from urllib.request import Request, urlopen

try:
    from timer.session import IST, market_windows
except ImportError:
    from .timer.session import IST, market_windows

CACHE = Path("/run/stock-options-calendar.json")
WINDOW = Path("/run/stock-options-market-open")
PANIC = Path("/opt/stock-options/OPTIONS/reports/panic.flag")


def write_json(path, value):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value))
    tmp.chmod(0o644)
    tmp.replace(path)


def windows(now):
    cached = []
    if CACHE.exists():
        saved = json.loads(CACHE.read_text())
        checked = datetime.fromisoformat(saved["checked"])
        if checked.date() == now.date():
            cached = market_windows(saved["response"], now.date())
            if now - checked < timedelta(minutes=15):
                return cached
    req = Request(f"https://api.upstox.com/v2/market/timings/{now.date()}", headers={
        "Authorization": "Bearer " + os.environ["UPSTOX_ANALYTICS_TOKEN"],
        "Accept": "application/json", "User-Agent": "StockOptions/1.0",
    })
    try:
        with urlopen(req, timeout=8) as resp:
            payload = json.load(resp)
        verified = market_windows(payload, now.date())
    except (OSError, ValueError, KeyError, TypeError):
        logging.exception("Calendar unavailable")
        return cached
    write_json(CACHE, {"checked": now.isoformat(), "response": payload})
    return verified


def reconcile(now, sessions):
    for start, end in sessions:
        if start <= now < end:
            write_json(WINDOW, {"start": start.timestamp(), "end": end.timestamp()})
            subprocess.run(["systemctl", "start", "stock-options@recorder"], check=True)
            if not PANIC.exists():
                subprocess.run(["systemctl", "start", "stock-options@runner"], check=True)
            return
    WINDOW.unlink(missing_ok=True)
    subprocess.run(["systemctl", "stop", "stock-options@runner", "stock-options@recorder"], check=True)


if __name__ == "__main__":
    try:
        sessions = windows(datetime.now(IST))
    except Exception:
        logging.exception("Cannot establish session hours")
        sessions = []
    reconcile(datetime.now(IST), sessions)
