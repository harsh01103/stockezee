"""Overnight-after-an-up-day paper strategy: entry, next-morning exit and the no-trade cases."""
import json
from datetime import datetime

import polars as pl

from strategies import overnight_up as ou

CFG = {"enabled": True, "underlying": "NIFTY", "min_day_gain_pct": 0.0, "entry_time_ist": "15:24", "entry_window_minutes": 4,
       "itm_strikes": 2, "exit_time_ist": "09:20", "lots": 1}


def _ticks(now, spot, call=200.0, expiries=("2026-07-14", "2026-07-21"), short=None):
    ts = now.timestamp() * 1000
    rows = [{"timestamp": ts, "underlying": "NIFTY", "expiry": "", "strike": 0.0, "option_type": "", "ltp": spot, "bid": 0.0, "ask": 0.0}]
    for e in expiries:
        rows.append({"timestamp": ts, "underlying": "NIFTY", "expiry": e, "strike": 24000.0, "option_type": "CE",
                     "ltp": call, "bid": call - 0.5, "ask": call + 0.5})
        if short is not None:
            rows.append({"timestamp": ts, "underlying": "NIFTY", "expiry": e, "strike": 24200.0, "option_type": "CE",
                         "ltp": short, "bid": short - 0.5, "ask": short + 0.5})
    return pl.DataFrame(rows)


def _at(day, hhmm):
    h, m = map(int, hhmm.split(":"))
    return datetime(2026, 7, day, h, m, 30)


def test_regular_session_open_replaces_legacy_preopen_reference(tmp_path):
    ledger = tmp_path / "ledger.json"
    ledger.write_text(json.dumps({"trades": [], "open": {"NIFTY": {
        "day": "2026-07-14", "minute": 540, "price": 24500}}}))
    ou.on_cycle(_ticks(_at(14, "09:15"), 24000), _at(14, "09:15"), CFG, ledger)
    assert ou.on_cycle(_ticks(_at(14, "15:24"), 24100), _at(14, "15:24"), CFG, ledger) == "opened"
    assert json.loads(ledger.read_text())["trades"][0]["day_open"] == 24000


def test_up_day_buys_a_call_on_the_next_expiry_and_sells_it_next_morning(tmp_path):
    ledger = tmp_path / "ledger.json"
    ou.on_cycle(_ticks(_at(14, "09:16"), 24000), _at(14, "09:16"), CFG, ledger)
    assert ou.on_cycle(_ticks(_at(14, "15:24"), 24100), _at(14, "15:24"), CFG, ledger) == "opened"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert (trade["strike"], trade["expiry"]) == (24000, "2026-07-21")           # 14 July expires today, so it is skipped
    assert abs(trade["max_loss"] - (trade["entry_price"] * 65 + 2 * trade["entry_charges"])) < 0.05   # premium and charges both ways
    assert ou.on_cycle(_ticks(_at(15, "09:16"), 24150, call=240.0), _at(15, "09:16"), CFG, ledger) is None
    assert ou.on_cycle(_ticks(_at(15, "09:20"), 24150, call=240.0), _at(15, "09:20"), CFG, ledger) == "closed"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert trade["status"] == "CLOSED" and trade["net_pnl"] > 0


def test_loss_cannot_exceed_the_premium_paid(tmp_path):
    ledger = tmp_path / "ledger.json"
    ou.on_cycle(_ticks(_at(14, "09:16"), 24000), _at(14, "09:16"), CFG, ledger)
    ou.on_cycle(_ticks(_at(14, "15:24"), 24100), _at(14, "15:24"), CFG, ledger)
    ou.on_cycle(_ticks(_at(15, "09:20"), 22000, call=1.0), _at(15, "09:20"), CFG, ledger)   # a crash overnight
    trade = json.loads(ledger.read_text())["trades"][0]
    assert -trade["max_loss"] < trade["net_pnl"] < -10000


def test_no_trade_on_a_down_day_or_when_the_open_was_not_seen(tmp_path):
    ledger = tmp_path / "ledger.json"
    ou.on_cycle(_ticks(_at(14, "09:16"), 24000), _at(14, "09:16"), CFG, ledger)
    assert ou.on_cycle(_ticks(_at(14, "15:24"), 23950), _at(14, "15:24"), CFG, ledger) is None
    ledger2 = tmp_path / "ledger2.json"
    ou.on_cycle(_ticks(_at(14, "11:00"), 24000), _at(14, "11:00"), CFG, ledger2)              # engine started late
    assert ou.on_cycle(_ticks(_at(14, "15:24"), 24100), _at(14, "15:24"), CFG, ledger2) is None


def test_missed_next_session_is_flagged_not_guessed(tmp_path):
    ledger = tmp_path / "ledger.json"
    ou.on_cycle(_ticks(_at(14, "09:16"), 24000), _at(14, "09:16"), CFG, ledger)
    ou.on_cycle(_ticks(_at(14, "15:24"), 24100), _at(14, "15:24"), CFG, ledger)
    ou.on_cycle(_ticks(_at(22, "09:20"), 24100, expiries=("2026-07-28",)), _at(22, "09:20"), CFG, ledger)
    assert json.loads(ledger.read_text())["trades"][0]["status"] == "NEEDS_EXIT_PRICE"


def test_call_with_no_quote_next_morning_closes_at_intrinsic_value_less_a_haircut(tmp_path):
    ledger = tmp_path / "ledger.json"
    ou.on_cycle(_ticks(_at(14, "09:16"), 24000), _at(14, "09:16"), CFG, ledger)
    ou.on_cycle(_ticks(_at(14, "15:24"), 24100), _at(14, "15:24"), CFG, ledger)
    index_only = lambda now, spot: _ticks(now, spot, expiries=())
    assert ou.on_cycle(index_only(_at(15, "09:22"), 24400), _at(15, "09:22"), CFG, ledger) is None     # still waiting for a quote
    assert ou.on_cycle(index_only(_at(15, "09:30"), 24400), _at(15, "09:30"), CFG, ledger) == "closed"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert trade["exit_price"] == 398.0 and trade["exit_basis"].startswith("intrinsic")                 # (24400 - 24000) less 0.5%


SPREAD = {**CFG, "sell_strikes_out": 2}


def test_spread_buys_one_call_sells_another_and_caps_the_loss_at_the_net_premium(tmp_path):
    ledger = tmp_path / "ledger.json"
    ou.on_cycle(_ticks(_at(14, "09:16"), 24000, short=60.0), _at(14, "09:16"), SPREAD, ledger)
    assert ou.on_cycle(_ticks(_at(14, "15:24"), 24100, short=60.0), _at(14, "15:24"), SPREAD, ledger) == "opened"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert [(leg["strike"], leg["sign"]) for leg in trade["legs"]] == [(24000, 1), (24200, -1)]
    assert 140 < trade["entry_price"] < 143                                         # about 200.7 paid less 59.4 received
    assert abs(trade["max_loss"] - (trade["entry_price"] * 65 + 2 * trade["entry_charges"] + 65)) < 0.05
    ou.on_cycle(_ticks(_at(15, "09:20"), 22000, call=1.0, short=0.6), _at(15, "09:20"), SPREAD, ledger)   # a crash overnight
    trade = json.loads(ledger.read_text())["trades"][0]
    assert -trade["max_loss"] < trade["net_pnl"] < -8500
    assert trade["net_pnl"] > -200.7 * 65                                            # less than the single call would have lost


def test_spread_gain_is_capped_by_the_width(tmp_path):
    ledger = tmp_path / "ledger.json"
    ou.on_cycle(_ticks(_at(14, "09:16"), 24000, short=60.0), _at(14, "09:16"), SPREAD, ledger)
    ou.on_cycle(_ticks(_at(14, "15:24"), 24100, short=60.0), _at(14, "15:24"), SPREAD, ledger)
    ou.on_cycle(_ticks(_at(15, "09:20"), 25000, call=1001.0, short=802.0), _at(15, "09:20"), SPREAD, ledger)
    trade = json.loads(ledger.read_text())["trades"][0]
    assert 0 < trade["net_pnl"] < (200 - 140) * 65                                   # width 200 less the premium paid


def test_overnight_expiry_buffer_skips_next_session_expiry_on_friday(tmp_path):
    """Friday 2026-11-20 must NOT buy Monday 2026-11-23 expiry; picks next buffered expiry 2026-12-01."""
    ledger = tmp_path / "ledger.json"
    fri_open = datetime(2026, 11, 20, 9, 16, 30)
    fri_close = datetime(2026, 11, 20, 15, 24, 30)
    expiries = ("2026-11-23", "2026-12-01")
    ou.on_cycle(_ticks(fri_open, 24000, expiries=expiries), fri_open, CFG, ledger)
    assert ou.on_cycle(_ticks(fri_close, 24100, expiries=expiries), fri_close, CFG, ledger) == "opened"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert trade["expiry"] == "2026-12-01"


def test_overnight_expiry_buffer_skips_trade_if_only_next_session_expiry_listed(tmp_path):
    ledger = tmp_path / "ledger.json"
    fri_open = datetime(2026, 11, 20, 9, 16, 30)
    fri_close = datetime(2026, 11, 20, 15, 24, 30)
    ou.on_cycle(_ticks(fri_open, 24000, expiries=("2026-11-23",)), fri_open, CFG, ledger)
    assert ou.on_cycle(_ticks(fri_close, 24100, expiries=("2026-11-23",)), fri_close, CFG, ledger) is None


def test_mandatory_morning_exit_closes_at_0930_even_when_spot_tick_is_older_than_3min(tmp_path):
    ledger = tmp_path / "ledger.json"
    ou.on_cycle(_ticks(_at(14, "09:16"), 24000), _at(14, "09:16"), CFG, ledger)
    ou.on_cycle(_ticks(_at(14, "15:24"), 24100), _at(14, "15:24"), CFG, ledger)
    # Morning spot tick arrived at 09:24 (> 180s before 09:30), option quote missing
    stale_morning_spot = _ticks(_at(15, "09:24"), 24350, expiries=())
    assert ou.on_cycle(stale_morning_spot, _at(15, "09:30"), CFG, ledger) == "closed"
    trade = json.loads(ledger.read_text())["trades"][0]
    assert trade["status"] == "CLOSED" and trade["spot_at_exit"] == 24350.0
