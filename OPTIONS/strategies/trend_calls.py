"""High-reward model, part 1: trend calls. Paper forward test.

While NIFTY is above its average close of the last 100 sessions, hold bought NIFTY calls, ten
strikes in the money, on the first monthly expiry at least 30 days away. The premium paid is
sized to `risk_per_position_pct` of the model's account, and is the most the position can lose.
The calls are sold when NIFTY closes below its average, rolled after 21 sessions, and sold when
the month's losses across the whole model reach `month_stop_pct` (no new position that month).

Part 2 of the model is the overnight call spread, run on this model's own account
(see runner.py and config/high_reward.yaml). Fills use the paper auto-trader's rules (buy at ask,
sell at bid, slippage, charges). Nothing is sent to a broker.

Source: research/high_reward.py (14 Nov 2026). See docs/MODEL_CARD.md.
"""
import json
from datetime import date
from pathlib import Path

import polars as pl
import yaml

from backtest import execution
from strategies import index_trend, risk
from strategies.expiry_condor import LOT, MAX_QUOTE_AGE_MS, STEP, _quote, _spot
from strategies.gap_follow import _minutes, _save

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config" / "high_reward.yaml"
LEDGER_PATH = ROOT / "reports" / "high_reward_calls_ledger.json"
OVERNIGHT_LEDGER_PATH = ROOT / "reports" / "high_reward_overnight_ledger.json"
INTRINSIC_HAIRCUT = 0.005


def load_config(path=CONFIG_PATH):
    return yaml.safe_load(Path(path).read_text(encoding="utf-8")) if Path(path).exists() else {"enabled": False}


def _load(path):
    p = Path(path)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"trades": [], "decisions": {}, "closes": {}, "stopped_months": []}


def model_ledgers(ledger_path=LEDGER_PATH, overnight_path=OVERNIGHT_LEDGER_PATH):
    return [Path(ledger_path), Path(overnight_path)]


def open_contracts():
    """Contracts whose exit quotes are needed even outside the current subscription band."""
    paths = (*model_ledgers(), ROOT / "reports" / "overnight_up_ledger.json")
    for path in paths:
        if path.exists():
            for trade in json.loads(path.read_text(encoding="utf-8")).get("trades", []):
                if trade["status"] == "OPEN":
                    for leg in trade.get("legs") or [trade]:
                        yield trade["underlying"], trade["expiry"], leg["strike"], leg.get("type", "CE")


def overnight_config(cfg):
    """Settings for part 2: the overnight spread, sized and stopped on this model's own account."""
    o = dict(cfg.get("overnight") or {})
    o["enabled"] = bool(cfg.get("enabled")) and bool(o.get("enabled"))
    o["label"] = "High-reward overnight"
    o["limits"] = {"enabled": True, "capital": float(cfg["capital"]), "max_loss_per_trade_pct": float(o.get("max_loss_per_trade_pct", 2.5)),
                   "max_loss_per_month_pct": float(cfg["month_stop_pct"]), "max_lots": int(o.get("max_lots", 1))}
    o["limit_ledgers"] = model_ledgers()
    o["month_stop_ledger"] = LEDGER_PATH
    return o


def account_value(cfg, ledgers, open_mark=0.0):
    """Capital plus every closed result of the model (both parts), plus the open calls' mark."""
    closed = 0.0
    for p in ledgers:
        if Path(p).exists():
            for t in json.loads(Path(p).read_text(encoding="utf-8")).get("trades", []):
                if t.get("status") == "CLOSED":
                    closed += float(t.get("net_pnl") or 0.0)
    return float(cfg["capital"]) + closed + open_mark


def _sell_value(trade, df_raw, now_ms, spot, allow_intrinsic):
    q = _quote(df_raw, trade["underlying"], trade["expiry"], trade["strike"], "CE", now_ms)
    price = execution.exit_fill("BUY", q["ltp"], q["bid"], q["ask"]) if q else None
    if price is None and allow_intrinsic and spot is not None:
        return max(execution.TICK_SIZE, execution.round_down(max(0.0, spot - trade["strike"]) * (1 - INTRINSIC_HAIRCUT))), "intrinsic value with haircut (no quote)"
    return (price, "quote") if price is not None else None


def _mark(trade, df_raw, now_ms):
    q = _quote(df_raw, trade["underlying"], trade["expiry"], trade["strike"], "CE", now_ms)
    if not q:
        return None
    mid = (q["bid"] + q["ask"]) / 2 if q["bid"] and q["ask"] and q["bid"] > 0 and q["ask"] > 0 else q["ltp"]
    return (mid - trade["entry_price"]) * trade["qty"] - trade["entry_charges"]


def _close(trade, price, basis, reason, now):
    cost = execution.charges(price, trade["qty"], is_buy=False)
    trade.update(status="CLOSED", closed_at=now.strftime("%Y-%m-%d %H:%M:%S"), exit_price=price, exit_charges=round(cost, 2),
                 exit_basis=basis, exit_reason=reason,
                 net_pnl=round((price - trade["entry_price"]) * trade["qty"] - trade["entry_charges"] - cost, 2))
    trade["return_on_premium_pct"] = round(trade["net_pnl"] / (trade["entry_price"] * trade["qty"]) * 100, 2)
    trade.pop("mark_pnl", None)


def _open(df_raw, cfg, now, now_ms, spot, account):
    u = cfg["underlying"]
    today = now.date()
    opts = df_raw.filter((pl.col("underlying") == u) & (pl.col("strike") > 0) & (pl.col("option_type") == "CE"))
    far = sorted(e for e in opts["expiry"].unique().to_list() if e and (date.fromisoformat(e) - today).days >= int(cfg["min_days_to_expiry"]))
    if not far:
        return None, "no monthly expiry at least %s days away in the feed" % cfg["min_days_to_expiry"]
    expiry = far[0]
    step = STEP[u]
    strike = round(spot / step) * step - int(cfg["itm_strikes"]) * step
    q = _quote(df_raw, u, expiry, strike, "CE", now_ms)
    if not q or not q["bid"] or not q["ask"] or q["bid"] <= 0 or q["ask"] <= 0:
        return None, f"no quote for the {strike} call of {expiry}"
    price = execution.buy_price(q["bid"], q["ask"])
    budget = account * float(cfg["risk_per_position_pct"]) / 100
    lots = min(int(budget // (price * LOT[u])), int(cfg.get("max_lots", 10)))
    while lots > 0:
        qty = lots * LOT[u]
        if price * qty + 2 * execution.charges(price, qty, is_buy=True) <= budget:
            break
        lots -= 1
    if lots < 1:
        return None, f"one lot costs Rs {price * LOT[u]:.0f}, more than the Rs {budget:.0f} allowed"
    qty = LOT[u] * lots
    charges = execution.charges(price, qty, is_buy=True)
    return {"id": f"TC-{now.strftime('%Y-%m-%d')}-{u}", "day": now.strftime("%Y-%m-%d"), "underlying": u, "expiry": expiry,
            "strike": strike, "type": "CE", "legs": [{"strike": strike, "type": "CE", "sign": 1, "entry_price": price}],
            "lots": lots, "qty": qty, "entry_price": price, "entry_charges": round(charges, 2),
            "max_loss": round(price * qty + 2 * charges, 2), "spot_at_entry": spot, "sessions_held": 0,
            "opened_at": now.strftime("%Y-%m-%d %H:%M:%S"), "status": "OPEN", "paper": True}, "ok"


def on_cycle(df_raw, now, config=None, ledger_path=LEDGER_PATH, overnight_path=OVERNIGHT_LEDGER_PATH, notify=None, history=None):
    """Run one engine cycle. Returns "opened", "closed", "rolled", "held" or None."""
    cfg = config or load_config()
    if not cfg.get("enabled") or df_raw is None or df_raw.is_empty():
        return None
    u = cfg["underlying"]
    today = now.strftime("%Y-%m-%d")
    minute = now.hour * 60 + now.minute
    now_ms = now.timestamp() * 1000
    spot_row = _spot(df_raw, u)
    if spot_row is None or not 0 <= now_ms - spot_row["timestamp"] <= MAX_QUOTE_AGE_MS:
        return None
    spot = float(spot_row["ltp"])
    start = _minutes(cfg.get("decision_time_ist", "15:20"))
    window = int(cfg.get("decision_window_minutes", 8))
    ledger = _load(ledger_path)
    ledgers = model_ledgers(ledger_path, overnight_path)
    open_trade = next((t for t in ledger["trades"] if t["status"] == "OPEN"), None)
    result = None

    if open_trade is not None:
        mark = _mark(open_trade, df_raw, now_ms)
        if mark is not None:
            open_trade["mark_pnl"] = round(mark, 2)

    if start <= minute < start + window and today not in ledger["decisions"]:
        last_try = minute >= start + window - 1
        ledger["closes"][today] = spot
        if history is None:
            history = index_trend.load_history()
            newest = max(history) if history else "1900-01-01"
            if (date.fromisoformat(today) - date.fromisoformat(newest)).days > int(cfg.get("history_max_age_days", 5)) and ledger.get("history_refreshed") != today:
                ledger["history_refreshed"] = today
                if index_trend.refresh_history():
                    history = index_trend.load_history()
        closes = {**ledger["closes"], **history}
        newest = max([d for d in closes if d < today], default="1900-01-01")
        got = None
        if (date.fromisoformat(today) - date.fromisoformat(newest)).days <= int(cfg.get("history_max_age_days", 5)):
            got = index_trend.decide(closes, today, spot, int(cfg.get("ma_days", 100)))
        if got is None:
            ledger["decisions"][today] = {"skipped": f"daily history ends {newest}; no decision"}
        else:
            above, avg, _ = got
            month = today[:7]
            open_mark = (open_trade or {}).get("mark_pnl", 0.0) if open_trade else 0.0
            month_result = risk.month_pnl(month, ledgers) + (open_mark or 0.0)
            stop_now = month_result <= -float(cfg["capital"]) * float(cfg["month_stop_pct"]) / 100
            if stop_now and month not in ledger["stopped_months"]:
                ledger["stopped_months"].append(month)
            stopped = month in ledger["stopped_months"]
            done = True
            realized_this_cycle = 0.0
            if open_trade is not None:
                open_trade["sessions_held"] = open_trade.get("sessions_held", 0) + 1
                reason = "MONTH_STOP" if stopped else "BELOW_AVERAGE" if not above else "ROLL" if open_trade["sessions_held"] >= int(cfg["roll_after_sessions"]) else None
                if reason:
                    sold = _sell_value(open_trade, df_raw, now_ms, spot, last_try)
                    if sold is None:
                        open_trade["sessions_held"] -= 1      # try again next cycle
                        done = False
                    else:
                        _close(open_trade, sold[0], sold[1], reason, now)
                        realized_this_cycle = open_trade["net_pnl"]
                        result = "rolled" if reason == "ROLL" else "closed"
                        if notify:
                            notify(f"High-reward (paper) sold {open_trade['lots']} lot(s) {open_trade['strike']} CE ({reason}) at {sold[0]}: net Rs {open_trade['net_pnl']:.0f}")
                        open_trade = None
                else:
                    result = "held"
            if done and open_trade is None and above and not stopped:
                account = account_value(cfg, ledgers) + realized_this_cycle
                trade, why = _open(df_raw, cfg, now, now_ms, spot, account)
                if trade:
                    ledger["trades"].append(trade)
                    result = "opened" if result != "rolled" else "rolled"
                    if notify:
                        notify(f"High-reward (paper) bought {trade['lots']} lot(s) NIFTY {trade['strike']} CE {trade['expiry']} at {trade['entry_price']}: "
                               f"most it can lose Rs {trade['max_loss']:.0f}")
                elif last_try:
                    ledger["decisions"][today] = {"index": spot, "average": round(avg, 2), "skipped": why}
                else:
                    done = False
            if done and today not in ledger["decisions"]:
                ledger["decisions"][today] = {"index": spot, "average": round(avg, 2), "above": above, "month_stopped": stopped}
    _save(ledger_path, ledger)
    return result
