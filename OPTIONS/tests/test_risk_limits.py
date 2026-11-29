"""Shared loss limits: sizing by the largest possible loss, and the monthly stop."""
import json
from datetime import datetime

from strategies import risk

LIMITS = {"enabled": True, "capital": 600000, "max_loss_per_trade_pct": 3, "max_loss_per_month_pct": 6, "max_lots": 50}
NOW = datetime(2026, 7, 20, 15, 24)


def _ledger(tmp_path, trades):
    p = tmp_path / "ledger.json"
    p.write_text(json.dumps({"trades": trades}))
    return [p]


def test_trade_is_sized_inside_the_per_trade_limit(tmp_path):
    assert risk.lots_allowed(6100, NOW, LIMITS, _ledger(tmp_path, []))[0] == 2      # 2 x 6,100 <= 18,000 < 3 x 6,100
    assert risk.lots_allowed(17000, NOW, LIMITS, _ledger(tmp_path, []))[0] == 1
    lots, reason = risk.lots_allowed(19000, NOW, LIMITS, _ledger(tmp_path, []))
    assert lots == 0 and "more than" in reason                                       # one lot would break the limit


def test_month_limit_stops_new_trades_and_resets_next_month(tmp_path):
    lost = [{"status": "CLOSED", "closed_at": "2026-07-10 09:20:00", "net_pnl": -20000.0},
            {"status": "CLOSED", "closed_at": "2026-07-15 09:20:00", "net_pnl": -17000.0},
            {"status": "CLOSED", "closed_at": "2026-06-30 09:20:00", "net_pnl": -50000.0},   # last month: not counted
            {"status": "OPEN", "day": "2026-07-17"}]
    ledgers = _ledger(tmp_path, lost)
    assert risk.month_pnl("2026-07", ledgers) == -37000.0
    assert risk.lots_allowed(6000, NOW, LIMITS, ledgers) == (0, "month's loss Rs 37000 has reached the limit of Rs 36000")
    assert risk.lots_allowed(6000, datetime(2026, 8, 3, 10, 30), LIMITS, ledgers)[0] == 3


def test_a_trade_never_risks_past_what_is_left_of_the_month(tmp_path):
    ledgers = _ledger(tmp_path, [{"status": "CLOSED", "closed_at": "2026-07-10 09:20:00", "net_pnl": -28000.0}])
    assert risk.lots_allowed(6000, NOW, LIMITS, ledgers)[0] == 1                     # 8,000 left of 36,000
    assert risk.lots_allowed(9000, NOW, LIMITS, ledgers)[0] == 0


def test_limits_off_leaves_one_lot(tmp_path):
    assert risk.lots_allowed(999999, NOW, {"enabled": False}, _ledger(tmp_path, []))[0] == 1


def test_a_strategy_can_set_a_lower_per_trade_limit(tmp_path):
    wide = {**LIMITS, "max_loss_per_trade_pct": 16, "max_loss_per_month_pct": 15}
    assert risk.lots_allowed(17000, NOW, wide, _ledger(tmp_path, []))[0] == 5                     # 96,000 allowed
    assert risk.lots_allowed(17000, NOW, wide, _ledger(tmp_path, []), per_trade_pct=3)[0] == 1    # 18,000 allowed
    assert risk.lots_allowed(17000, NOW, LIMITS, _ledger(tmp_path, []), per_trade_pct=16)[0] == 1 # cannot raise the shared limit
