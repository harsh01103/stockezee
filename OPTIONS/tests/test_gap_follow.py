"""Opening-gap follow paper strategy: entry, stop, target, and the no-trade cases."""
import json
from datetime import datetime

import polars as pl

from strategies import gap_follow as gf

CFG = {"enabled": True, "underlying": "NIFTY", "min_gap_pct": 0.2, "entry_time_ist": "09:20", "entry_window_minutes": 5,
       "itm_strikes": 2, "stop_pct": 25, "target_pct": 25, "exit_time_ist": "15:15", "lots": 1}


def _ticks(now, spot, call=200.0, put=200.0):
    ts = now.timestamp() * 1000
    rows = [{"timestamp": ts, "underlying": "NIFTY", "expiry": "", "strike": 0.0, "option_type": "", "ltp": spot, "bid": 0.0, "ask": 0.0}]
    for strike, kind, mid in [(24000, "CE", call), (24200, "PE", put)]:
        rows.append({"timestamp": ts, "underlying": "NIFTY", "expiry": "2026-07-21", "strike": float(strike),
                     "option_type": kind, "ltp": mid, "bid": mid - 0.5, "ask": mid + 0.5})
    return pl.DataFrame(rows)


def _at(day, hhmm):
    h, m = map(int, hhmm.split(":"))
    return datetime(2026, 7, day, h, m, 30)


def _seed_close(ledger, price=24000.0):
    """The engine saw the previous session's close."""
    gf.on_cycle(_ticks(_at(14, "15:29"), price), _at(14, "15:29"), CFG, ledger)


def test_gap_up_buys_an_in_the_money_call_and_takes_the_target(tmp_path):
    ledger = tmp_path / "ledger.json"
    _seed_close(ledger)
    assert gf.on_cycle(_ticks(_at(15, "09:16"), 24100), _at(15, "09:16"), CFG, ledger) is None
    assert gf.on_cycle(_ticks(_at(15, "09:20"), 24100), _at(15, "09:20"), CFG, ledger) == "opened"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert (trade["strike"], trade["type"]) == (24000, "CE")
    assert trade["stop_price"] == 150.0 and trade["target_price"] == 250.0
    assert gf.on_cycle(_ticks(_at(15, "09:40"), 24150, call=230.0), _at(15, "09:40"), CFG, ledger) is None
    assert gf.on_cycle(_ticks(_at(15, "10:05"), 24200, call=252.0), _at(15, "10:05"), CFG, ledger) == "closed"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert trade["exit_reason"] == "TARGET" and trade["net_pnl"] > 0


def test_gap_down_buys_a_put_and_the_stop_caps_the_loss(tmp_path):
    ledger = tmp_path / "ledger.json"
    _seed_close(ledger, 24200.0)
    assert gf.on_cycle(_ticks(_at(15, "09:20"), 24100), _at(15, "09:20"), CFG, ledger) == "opened"
    assert gf.on_cycle(_ticks(_at(15, "09:50"), 24180, put=149.0), _at(15, "09:50"), CFG, ledger) == "closed"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert (trade["strike"], trade["type"], trade["exit_reason"]) == (24200, "PE", "STOP")
    assert -1.2 * trade["planned_loss"] < trade["net_pnl"] < 0


def test_time_limit_closes_what_is_left(tmp_path):
    ledger = tmp_path / "ledger.json"
    _seed_close(ledger)
    gf.on_cycle(_ticks(_at(15, "09:20"), 24100), _at(15, "09:20"), CFG, ledger)
    assert gf.on_cycle(_ticks(_at(15, "15:15"), 24110, call=210.0), _at(15, "15:15"), CFG, ledger) == "closed"
    assert json.loads(ledger.read_text())["trades"][0]["exit_reason"] == "TIME"


def test_no_trade_on_a_small_gap_or_without_yesterdays_close(tmp_path):
    ledger = tmp_path / "ledger.json"
    assert gf.on_cycle(_ticks(_at(15, "09:20"), 24100), _at(15, "09:20"), CFG, ledger) is None  # no previous close
    ledger2 = tmp_path / "ledger2.json"
    _seed_close(ledger2)
    assert gf.on_cycle(_ticks(_at(15, "09:20"), 24020), _at(15, "09:20"), CFG, ledger2) is None  # 0.08% gap
    ledger3 = tmp_path / "ledger3.json"
    gf.on_cycle(_ticks(_at(14, "14:00"), 24000), _at(14, "14:00"), CFG, ledger3)                 # engine stopped at 14:00
    assert gf.on_cycle(_ticks(_at(15, "09:20"), 24100), _at(15, "09:20"), CFG, ledger3) is None
