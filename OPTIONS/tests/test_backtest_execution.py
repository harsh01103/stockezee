"""The backtester must execute exactly like the live paper auto-trader.

Expected values are shared with web/server/tests/fillModel.test.js; change both together.
"""
from datetime import datetime

import pytest

from backtest import execution as ex
from core import clock


def test_buy_pays_ask_plus_slippage_rounded_up():
    assert ex.entry_fill("BUY", 100, 99.5, 100.5) == 100.65


def test_entry_needs_a_live_book():
    assert ex.entry_fill("BUY", 100, 99.5, 0) is None


def test_closing_a_buy_receives_bid_less_slippage():
    assert ex.exit_fill("BUY", 90, 89, 91) == 88.9


def test_exit_with_empty_book_marks_down_last_price():
    assert ex.exit_fill("BUY", 100, 0, 0) == 99.0
    assert ex.exit_fill("BUY", 0, 0, 0) is None


def test_charges_match_ledger_service():
    # premium 100 x 65: brokerage 20, exchange 2.27695, SEBI 0.0065, stamp 0.195, GST 4.011021
    assert ex.charges(100, 65, is_buy=True) == pytest.approx(26.489471, abs=1e-5)
    # sell side adds STT 0.125% and drops stamp duty
    assert ex.charges(100, 65, is_buy=False) == pytest.approx(26.489471 - 0.195 + 8.125, abs=1e-5)


def test_clock_follows_the_replay_and_returns_to_wall_time():
    ts = 1_783_582_200_000  # a recorded market minute
    clock.set_ms(ts)
    try:
        assert clock.is_simulated()
        assert clock.now_ms() == ts
        assert clock.now() == datetime.fromtimestamp(ts / 1000)
    finally:
        clock.clear()
    assert not clock.is_simulated()
    assert abs(clock.now_s() - datetime.now().timestamp()) < 5
