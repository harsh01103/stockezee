from datetime import datetime, timedelta
from unittest.mock import patch

import pytest

from deploy.azure import market_workers
from deploy.azure.timer.session import IST, market_windows, power_action


def test_special_weekend_session_and_vm_transitions():
    start = datetime(2026, 11, 28, 18, 0, tzinfo=IST)
    end = start + timedelta(hours=1)
    row = dict(exchange="NFO", start_time=int(start.timestamp()*1000), end_time=int(end.timestamp()*1000))
    windows = market_windows({"status": "success", "data": [row]}, start.date())
    win_start = start.replace(hour=8, minute=0)
    win_end = start.replace(hour=20, minute=0)
    assert power_action(win_start - timedelta(seconds=1), windows, "deallocated") is None
    assert power_action(win_start - timedelta(seconds=1), windows, "running") == "deallocate"
    assert power_action(win_start, windows, "deallocated") == "start"
    assert power_action(win_start, windows, "starting") is None
    assert power_action(win_end - timedelta(seconds=1), windows, "running") is None
    assert power_action(win_end, windows, "running") == "deallocate"
    assert power_action(win_end, windows, "stopped") == "deallocate"
    assert power_action(win_end, windows, "deallocating") is None


def test_holiday_and_invalid_calendar():
    now = datetime(2026, 11, 28, 10, 0, tzinfo=IST)
    windows = market_windows({"status": "success", "data": [{"exchange": "MCX"}]}, now.date())
    assert power_action(now, windows, "deallocated") is None
    assert power_action(now, windows, "running") == "deallocate"
    with pytest.raises(ValueError):
        market_windows({"status": "error", "data": []}, now.date())

    # Outage fallback (windows=None): run weekdays 08:00-17:00 IST, deallocate outside window/weekends.
    weekday_in = datetime(2026, 11, 30, 8, 0, tzinfo=IST)
    weekday_after = datetime(2026, 11, 30, 17, 0, tzinfo=IST)
    assert power_action(weekday_in, None, "deallocated") == "start"
    assert power_action(weekday_after, None, "running") == "deallocate"
    assert power_action(now, None, "running") == "deallocate"


def test_market_workers_reconcile_holiday_and_session(tmp_path, monkeypatch):
    window_file = tmp_path / "market-open"
    panic_file = tmp_path / "panic.flag"
    monkeypatch.setattr(market_workers, "WINDOW", window_file)
    monkeypatch.setattr(market_workers, "PANIC", panic_file)

    calls = []
    with patch.object(market_workers.subprocess, "run", side_effect=lambda cmd, check=True: calls.append(cmd)):
        now = datetime(2026, 11, 27, 10, 0, tzinfo=IST)
        # Active NFO session starts recorder + runner
        market_workers.reconcile(now, [(now - timedelta(minutes=15), now + timedelta(hours=5))])
        assert window_file.exists()
        assert calls == [
            ["systemctl", "start", "stock-options@recorder"],
            ["systemctl", "start", "stock-options@runner"],
        ]

        # Panic flag blocks runner start but keeps recorder running
        calls.clear()
        panic_file.write_text("true")
        market_workers.reconcile(now, [(now - timedelta(minutes=15), now + timedelta(hours=5))])
        assert calls == [["systemctl", "start", "stock-options@recorder"]]

        # NSE holiday (empty sessions) stops both workers and removes window file
        calls.clear()
        market_workers.reconcile(now, [])
        assert not window_file.exists()
        assert calls == [["systemctl", "stop", "stock-options@runner", "stock-options@recorder"]]
