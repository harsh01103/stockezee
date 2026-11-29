"""High-reward model, trend calls: entry above the average, exits, roll, monthly stop and sizing."""
import json
from datetime import datetime

import polars as pl

from strategies import trend_calls as tc

CFG = {"enabled": True, "underlying": "NIFTY", "capital": 500000, "ma_days": 5, "decision_time_ist": "15:20", "decision_window_minutes": 8,
       "itm_strikes": 10, "min_days_to_expiry": 30, "risk_per_position_pct": 15, "roll_after_sessions": 3, "month_stop_pct": 10,
       "max_lots": 10, "history_max_age_days": 5}
HISTORY = {f"2026-07-0{d}": 24000.0 for d in range(1, 10)}


def _ticks(now, spot, call=560.0, expiry="2026-08-25"):
    ts = now.timestamp() * 1000
    strike = round(spot / 50) * 50 - 500
    rows = [{"timestamp": ts, "underlying": "NIFTY", "expiry": "", "strike": 0.0, "option_type": "", "ltp": spot, "bid": 0.0, "ask": 0.0},
            {"timestamp": ts, "underlying": "NIFTY", "expiry": "2026-07-14", "strike": float(strike), "option_type": "CE", "ltp": 510.0, "bid": 509.0, "ask": 511.0}]
    for k in (23700.0, 23800.0, float(strike)):
        rows.append({"timestamp": ts, "underlying": "NIFTY", "expiry": expiry, "strike": k, "option_type": "CE", "ltp": call, "bid": call - 1, "ask": call + 1})
    return pl.DataFrame(rows)


def _at(day, hhmm="15:20"):
    h, m = map(int, hhmm.split(":"))
    return datetime(2026, 7, day, h, m, 30)


def _run(tmp, day, spot, call=560.0, hhmm="15:20"):
    return tc.on_cycle(_ticks(_at(day, hhmm), spot, call), _at(day, hhmm), CFG, tmp / "c.json", tmp / "o.json", history=HISTORY)


def test_buys_monthly_calls_sized_to_the_risk_budget_above_the_average(tmp_path):
    assert _run(tmp_path, 10, 24300) == "opened"
    t = json.loads((tmp_path / "c.json").read_text())["trades"][0]
    assert (t["strike"], t["expiry"]) == (23800, "2026-08-25")            # ten strikes in, first expiry 30+ days out
    assert t["lots"] == 2                                               # 15% of 5,00,000 = 75,000; one lot costs about 36,500
    assert t["max_loss"] > t["entry_price"] * t["qty"]                 # premium plus charges both ways


def test_sells_when_the_index_closes_below_its_average(tmp_path):
    _run(tmp_path, 10, 24300)
    assert _run(tmp_path, 13, 23500, call=200.0) == "closed"
    t = json.loads((tmp_path / "c.json").read_text())["trades"][0]
    assert t["exit_reason"] == "BELOW_AVERAGE" and t["net_pnl"] < 0
    assert t["net_pnl"] > -t["max_loss"]


def test_rolls_after_the_set_number_of_sessions(tmp_path):
    _run(tmp_path, 10, 24300)
    assert _run(tmp_path, 13, 24400) == "held"
    assert _run(tmp_path, 14, 24500) == "held"
    assert _run(tmp_path, 15, 24600, call=700.0) == "rolled"
    trades = json.loads((tmp_path / "c.json").read_text())["trades"]
    assert [t["status"] for t in trades] == ["CLOSED", "OPEN"] and trades[0]["exit_reason"] == "ROLL"


def test_month_stop_closes_and_blocks_new_positions(tmp_path):
    (tmp_path / "o.json").write_text(json.dumps({"trades": [{"status": "CLOSED", "closed_at": "2026-07-06 09:20:00", "net_pnl": -52000.0}]}))
    assert _run(tmp_path, 10, 24300) is None                             # 10% of 5,00,000 already lost this month
    data = json.loads((tmp_path / "c.json").read_text())
    assert data["trades"] == [] and data["stopped_months"] == ["2026-07"]


def test_overnight_part_uses_the_models_own_account(tmp_path):
    o = tc.overnight_config({"enabled": True, "capital": 500000, "month_stop_pct": 10, "overnight": {"enabled": True, "max_loss_per_trade_pct": 2.5, "max_lots": 1}})
    assert o["enabled"] and o["label"] == "High-reward overnight"
    assert o["limits"]["capital"] == 500000 and o["limits"]["max_loss_per_month_pct"] == 10
    assert [p.name for p in o["limit_ledgers"]] == ["high_reward_calls_ledger.json", "high_reward_overnight_ledger.json"]


def test_overlay_observes_latched_month_stop_even_after_mark_recovers(tmp_path):
    from strategies import overnight_up
    path = tmp_path / "calls.json"
    path.write_text(json.dumps({"stopped_months": ["2026-07"], "trades": []}))
    cfg = {"use_risk_limits": True, "month_stop_ledger": path}
    result = overnight_up._sized(lambda _: {"max_loss": 100}, cfg, "max_loss", _at(10), None, "test")
    assert "monthly stop" in result["skip"]
