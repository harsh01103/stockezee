"""Paper execution rules shared with the live auto-trader.

Python copy of `web/server/services/fillModel.js` (fills) and `calculateCharges` in
`web/server/services/ledgerService.js` (costs). `tests/test_backtest_execution.py` checks
this file against the same test values as `web/server/tests/fillModel.test.js`, so a change
on one side must be made on the other.
"""
import math

SLIPPAGE_PCT = 0.001
TICK_SIZE = 0.05
NO_QUOTE_HAIRCUT_PCT = 0.01
_TOL = 1e-9


def _ticks(ticks):
    return round(ticks * TICK_SIZE, 2)


def round_up(price):
    return _ticks(math.ceil(price / TICK_SIZE - _TOL))


def round_down(price):
    return _ticks(math.floor(price / TICK_SIZE + _TOL))


def _slip(price):
    return max(TICK_SIZE, price * SLIPPAGE_PCT)


def buy_price(bid, ask):
    return round_up(ask + _slip(ask)) if ask and ask > 0 else None


def sell_price(bid, ask):
    return max(TICK_SIZE, round_down(bid - _slip(bid))) if bid and bid > 0 else None


def entry_fill(action, ltp, bid, ask):
    """Price a new position would get; None when the book cannot support an entry."""
    return sell_price(bid, ask) if action == "SELL" else buy_price(bid, ask)


def exit_fill(action, ltp, bid, ask):
    """Price to close; falls back to a marked-down last price when one side is empty."""
    if action == "SELL":
        p = buy_price(bid, ask)
        return p if p is not None else (round_up(ltp * (1 + NO_QUOTE_HAIRCUT_PCT)) if ltp and ltp > 0 else None)
    p = sell_price(bid, ask)
    return p if p is not None else (round_down(ltp * (1 - NO_QUOTE_HAIRCUT_PCT)) if ltp and ltp > 0 else None)


def charges(premium, qty, is_buy):
    """Indian F&O option charges for one order, as in ledgerService.calculateCharges."""
    turnover = premium * qty
    brokerage = 20.0
    exchange = turnover * 0.0003503
    stt = 0.0 if is_buy else turnover * 0.00125
    sebi = turnover * 0.000001
    stamp = turnover * 0.00003 if is_buy else 0.0
    gst = (brokerage + exchange + sebi) * 0.18
    return brokerage + exchange + stt + sebi + stamp + gst
