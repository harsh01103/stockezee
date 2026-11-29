"""Index trend model: start, switch on the 100-day average, value after costs, and no-decision cases."""
import json
from datetime import datetime, timedelta

import polars as pl

from strategies import index_trend as it

CFG = {"enabled": True, "underlying": "NIFTY", "capital": 500000, "ma_days": 5, "decision_time_ist": "15:25", "decision_window_minutes": 4,
       "switch_cost_pct": 0.08, "dividend_yield_pct": 1.2, "expense_pct": 0.05, "liquid_yield_pct": 5.8, "liquid_cost_pct": 0.25,
       "history_max_age_days": 5}
HISTORY = {f"2026-07-0{d}": 24000.0 for d in range(1, 10)}       # flat at 24,000 up to 9 July


def _ticks(now, spot):
    return pl.DataFrame([{"timestamp": now.timestamp() * 1000, "underlying": "NIFTY", "expiry": "", "strike": 0.0,
                          "option_type": "", "ltp": spot, "bid": 0.0, "ask": 0.0}])


def _at(day, hhmm="15:25"):
    h, m = map(int, hhmm.split(":"))
    return datetime(2026, 7, day, h, m, 30)


def _run(ledger, day, spot, hhmm="15:25"):
    return it.on_cycle(_ticks(_at(day, hhmm), spot), _at(day, hhmm), CFG, ledger, history=HISTORY)


def test_starts_in_the_index_above_the_average_and_charges_the_switch(tmp_path):
    ledger = tmp_path / "l.json"
    assert _run(ledger, 10, 24200, "15:10") is None                    # before the decision time
    assert _run(ledger, 10, 24200) == "started"
    data = json.loads(ledger.read_text())
    t = data["trades"][0]
    assert t["holding"] == "INDEX" and t["status"] == "OPEN"
    assert t["switch_cost"] == 400.0 and t["amount_after_cost"] == 499600.0   # 0.08% of 5,00,000
    assert _run(ledger, 10, 24200, "15:27") is None                    # one decision a day


def test_switches_to_liquid_below_the_average_and_books_the_period(tmp_path):
    ledger = tmp_path / "l.json"
    _run(ledger, 10, 24200)
    assert _run(ledger, 13, 24250) == "held"
    assert _run(ledger, 14, 23500) == "switched"                       # average of 24000, 24000, 24200, 24250, 23500 is 23990
    data = json.loads(ledger.read_text())
    closed, liquid = data["trades"]
    assert closed["status"] == "CLOSED" and liquid["holding"] == "LIQUID"
    expected = 499600 * 23500 / 24200 * (1 + 0.0115 * 4 / 365)
    assert abs(closed["value_at_close"] - expected) < 1
    assert abs(closed["net_pnl"] - (expected - 500000)) < 1            # the entry cost is inside the period's result
    assert abs(liquid["amount"] - expected) < 1


def test_liquid_period_earns_its_yield(tmp_path):
    ledger = tmp_path / "l.json"
    _run(ledger, 10, 23000)                                            # starts in the liquid ETF
    _run(ledger, 20, 23000)
    acct = json.loads(ledger.read_text())["account"]
    expected = 499600 * (1 + 0.0555 * 10 / 365)
    assert acct["holding"] == "LIQUID" and abs(acct["value"] - expected) < 1


def test_no_decision_when_daily_history_is_stale(tmp_path):
    ledger = tmp_path / "l.json"
    it.refresh_history, saved = (lambda: False), it.refresh_history     # no download in a test
    try:
        old = {f"2026-06-0{d}": 24000.0 for d in range(1, 9)}
        now = _at(20)
        assert it.on_cycle(_ticks(now, 24200), now, CFG, ledger, history=old) is None
        assert "no decision" in json.loads(ledger.read_text())["decisions"]["2026-07-20"]["skipped"]
    finally:
        it.refresh_history = saved
