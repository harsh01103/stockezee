"""Expiry-day condor paper strategy: entry, settlement and the stopped-early case."""
import json
from datetime import datetime

import polars as pl

from strategies import expiry_condor as ec

DAY = "2026-07-14"
CFG = {"enabled": True, "underlying": "NIFTY", "entry_time_ist": "10:30", "entry_window_minutes": 15,
       "short_strikes_from_atm": 3, "wing_width_strikes": 2, "lots": 1}


def _ticks(now, spot, expiry=DAY, short=6.0, wing=1.0):
    ts = now.timestamp() * 1000
    rows = [{"timestamp": ts, "underlying": "NIFTY", "expiry": "", "strike": 0.0, "option_type": "", "ltp": spot, "bid": 0.0, "ask": 0.0}]
    for strike, kind, mid in [(24150, "CE", short), (23850, "PE", short), (24250, "CE", wing), (23750, "PE", wing)]:
        rows.append({"timestamp": ts, "underlying": "NIFTY", "expiry": expiry, "strike": float(strike),
                     "option_type": kind, "ltp": mid, "bid": mid - 0.05, "ask": mid + 0.05})
    return pl.DataFrame(rows)


def _at(hhmm):
    h, m = map(int, hhmm.split(":"))
    return datetime(2026, 7, 14, h, m, 30)


def test_opens_once_on_expiry_day_and_settles_at_the_close(tmp_path):
    ledger = tmp_path / "ledger.json"
    assert ec.on_cycle(_ticks(_at("10:29"), 24000), _at("10:29"), CFG, ledger) is None
    assert ec.on_cycle(_ticks(_at("10:30"), 24000), _at("10:30"), CFG, ledger) == "opened"
    assert ec.on_cycle(_ticks(_at("10:31"), 24000), _at("10:31"), CFG, ledger) is None
    trade = json.loads(ledger.read_text())["trades"][0]
    assert trade["credit"] == 9.6  # sold 5.9 + 5.9, bought 1.1 + 1.1
    assert [leg["strike"] for leg in trade["legs"]] == [24150, 23850, 24250, 23750]

    assert ec.on_cycle(_ticks(_at("15:29"), 24040), _at("15:29"), CFG, ledger) == "settled"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert trade["status"] == "CLOSED" and trade["net_pnl"] == round(9.6 * 65 - trade["entry_charges"], 2)


def test_loss_is_capped_by_the_wing(tmp_path):
    ledger = tmp_path / "ledger.json"
    ec.on_cycle(_ticks(_at("10:30"), 24000), _at("10:30"), CFG, ledger)
    ec.on_cycle(_ticks(_at("15:29"), 24600), _at("15:29"), CFG, ledger)
    trade = json.loads(ledger.read_text())["trades"][0]
    assert -trade["max_loss"] - 50 < trade["net_pnl"] < -5000  # 100-point wing x 65, less the credit


def test_no_trade_when_it_is_not_expiry_day(tmp_path):
    ledger = tmp_path / "ledger.json"
    assert ec.on_cycle(_ticks(_at("10:30"), 24000, expiry="2026-07-21"), _at("10:30"), CFG, ledger) is None


def test_engine_stopped_before_close_is_flagged_not_guessed(tmp_path):
    ledger = tmp_path / "ledger.json"
    ec.on_cycle(_ticks(_at("10:30"), 24000), _at("10:30"), CFG, ledger)
    next_day = datetime(2026, 7, 15, 9, 20)
    ec.on_cycle(_ticks(next_day, 24100, expiry="2026-07-21"), next_day, CFG, ledger)
    assert json.loads(ledger.read_text())["trades"][0]["status"] == "NEEDS_SETTLE_PRICE"


def test_stop_closes_all_legs_when_the_index_touches_a_short_strike(tmp_path):
    ledger = tmp_path / "ledger.json"
    cfg = {**CFG, "stop_buffer_points": 0}
    ec.on_cycle(_ticks(_at("10:30"), 24000), _at("10:30"), cfg, ledger)
    assert ec.on_cycle(_ticks(_at("12:00"), 24100, short=12.0, wing=2.0), _at("12:00"), cfg, ledger) is None
    assert ec.on_cycle(_ticks(_at("12:05"), 24150, short=30.0, wing=8.0), _at("12:05"), cfg, ledger) == "stopped"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert trade["status"] == "CLOSED" and trade["exit_reason"] == "STOP"
    assert -trade["max_loss"] < trade["net_pnl"] < 0
    assert ec.on_cycle(_ticks(_at("15:29"), 24600), _at("15:29"), cfg, ledger) is None  # nothing left to settle


def test_each_variant_opens_its_own_trade(tmp_path):
    ledger = tmp_path / "ledger.json"
    cfg = {**CFG, "variants": [{"name": "a"}, {"name": "b", "stop_buffer_points": 0}]}
    ec.on_cycle(_ticks(_at("10:30"), 24000), _at("10:30"), cfg, ledger)
    trades = json.loads(ledger.read_text())["trades"]
    assert [t["variant"] for t in trades] == ["a", "b"] and trades[1]["stop_buffer_points"] == 0
