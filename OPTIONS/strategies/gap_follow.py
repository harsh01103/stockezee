"""Opening-gap follow: paper forward test.

When the index opens at least `min_gap_pct` away from the previous session's close, buy one
in-the-money option in the direction of the gap a few minutes after the open (a call after a
gap up, a put after a gap down). Exit at a fixed stop or target on the option's mid price,
or at the time limit. Fills use the paper auto-trader's rules (buy at ask, sell at bid,
slippage, charges). Nothing is sent to a broker.

The previous close comes from this module's own record of the index, so the engine must have
been running at the previous session's close; otherwise there is no trade that day.

Source: backtest/lab.py (13 Nov 2026). Evidence is about 14 recorded trades; see
docs/MODEL_CARD.md.
"""
import json
from datetime import date
from pathlib import Path

import polars as pl
import yaml

from backtest import execution
from strategies.expiry_condor import LOT, MAX_QUOTE_AGE_MS, STEP, _quote, _spot

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config" / "gap_follow.yaml"
LEDGER_PATH = ROOT / "reports" / "gap_follow_ledger.json"
CLOSE_FROM = 15 * 60 + 25


def load_config(path=CONFIG_PATH):
    return yaml.safe_load(Path(path).read_text(encoding="utf-8")) if Path(path).exists() else {"enabled": False}


def _load(path):
    p = Path(path)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"trades": [], "spot": {}, "prev": {}}


def _save(path, ledger):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(ledger, indent=1), encoding="utf-8")
    tmp.replace(p)


def _minutes(hhmm):
    h, m = map(int, str(hhmm).split(":"))
    return h * 60 + m


def previous_close(ledger, u, today):
    """Yesterday's closing index price, or None if the engine did not see that close."""
    p = ledger["prev"].get(u)
    if not p or p["minute"] < CLOSE_FROM or (date.fromisoformat(today) - date.fromisoformat(p["day"])).days > 4:
        return None
    return p["price"]


def _close(trade, q, now, reason):
    price = execution.exit_fill("BUY", q["ltp"], q["bid"], q["ask"])
    if price is None:
        return False
    qty = trade["qty"]
    cost = execution.charges(price, qty, is_buy=False)
    trade.update(status="CLOSED", exit_reason=reason, closed_at=now.strftime("%Y-%m-%d %H:%M:%S"), exit_price=price,
                 exit_charges=round(cost, 2),
                 net_pnl=round((price - trade["entry_price"]) * qty - trade["entry_charges"] - cost, 2))
    return True


def _try_open(df_raw, cfg, now, now_ms, spot, prev_close):
    u = cfg["underlying"]
    today = now.strftime("%Y-%m-%d")
    gap = spot / prev_close - 1
    if abs(gap) * 100 < float(cfg["min_gap_pct"]):
        return None
    opts = df_raw.filter((pl.col("underlying") == u) & (pl.col("strike") > 0) & (pl.col("expiry") >= today))
    if opts.is_empty():
        return None
    expiry = opts["expiry"].min()
    up = gap > 0
    step = STEP[u]
    atm = round(spot / step) * step
    itm = int(cfg.get("itm_strikes", 2)) * step
    strike, kind = (atm - itm, "CE") if up else (atm + itm, "PE")
    q = _quote(df_raw, u, expiry, strike, kind, now_ms)
    if not q or not q["bid"] or not q["ask"] or q["bid"] <= 0 or q["ask"] <= 0:
        return None
    price = execution.buy_price(q["bid"], q["ask"])
    if price is None:
        return None
    lots = int(cfg.get("lots", 1))
    qty = LOT[u] * lots
    mid = (q["bid"] + q["ask"]) / 2
    stop_pct, target_pct = float(cfg["stop_pct"]), float(cfg["target_pct"])
    return {
        "id": f"GF-{today}-{u}", "day": today, "underlying": u, "expiry": expiry, "strike": strike, "type": kind,
        "opened_at": now.strftime("%Y-%m-%d %H:%M:%S"), "gap_pct": round(gap * 100, 3), "prev_close": prev_close,
        "spot_at_entry": spot, "lots": lots, "qty": qty, "entry_price": price,
        "entry_charges": round(execution.charges(price, qty, is_buy=True), 2),
        "stop_price": round(mid * (1 - stop_pct / 100), 2), "target_price": round(mid * (1 + target_pct / 100), 2),
        "planned_loss": round(mid * stop_pct / 100 * qty, 2),
        "max_loss": round(price * qty + execution.charges(price, qty, is_buy=True), 2), "status": "OPEN", "paper": True,
    }


def _sized(open_fn, cfg, loss_key, now, notify, label):
    """Open with the lot count the loss limits allow; None when they allow none."""
    if not cfg.get("use_risk_limits"):
        return open_fn(cfg)
    from strategies import risk
    probe = open_fn({**cfg, "lots": 1})
    if not probe:
        return None
    lots, reason = risk.lots_allowed(probe[loss_key], now, per_trade_pct=cfg.get("max_loss_per_trade_pct"))
    if lots < 1:
        if notify:
            notify(f"{label} (paper): no trade, {reason}")
        return {"skip": reason}
    return open_fn({**cfg, "lots": lots})


def on_cycle(df_raw, now, config=None, ledger_path=LEDGER_PATH, notify=None):
    """Run one engine cycle. Returns "opened", "closed" or None."""
    cfg = config or load_config()
    if not cfg.get("enabled") or df_raw is None or df_raw.is_empty():
        return None
    u = cfg["underlying"]
    today = now.strftime("%Y-%m-%d")
    minute = now.hour * 60 + now.minute
    now_ms = now.timestamp() * 1000
    ledger = _load(ledger_path)
    spot_row = _spot(df_raw, u)
    fresh = spot_row is not None and now_ms - spot_row["timestamp"] <= MAX_QUOTE_AGE_MS
    result, dirty = None, False

    if fresh:
        last = ledger["spot"].get(u)
        if last and last["day"] != today:
            ledger["prev"][u] = last  # the last price seen on the previous session
        if not last or last["day"] != today or last["minute"] != minute:
            ledger["spot"][u] = {"day": today, "minute": minute, "price": spot_row["ltp"]}
            dirty = True

    for t in ledger["trades"]:
        if t["status"] != "OPEN":
            continue
        if t["day"] != today:
            t["status"], dirty = "NEEDS_EXIT_PRICE", True  # engine was not running at the time limit
            continue
        q = _quote(df_raw, t["underlying"], t["expiry"], t["strike"], t["type"], now_ms)
        if not q:
            continue
        mid = (q["bid"] + q["ask"]) / 2 if q["bid"] and q["ask"] and q["bid"] > 0 and q["ask"] > 0 else q["ltp"]
        reason = ("STOP" if mid <= t["stop_price"] else "TARGET" if mid >= t["target_price"]
                  else "TIME" if minute >= _minutes(cfg.get("exit_time_ist", "15:15")) else None)
        if reason and _close(t, q, now, reason):
            result, dirty = "closed", True
            if notify:
                notify(f"Gap follow (paper) {t['strike']} {t['type']} closed ({reason}) at {t['exit_price']}: net Rs {t['net_pnl']:.0f}")

    start = _minutes(cfg["entry_time_ist"])
    in_window = start <= minute < start + int(cfg.get("entry_window_minutes", 5))
    if in_window and fresh and not any(t["day"] == today and t["underlying"] == u for t in ledger["trades"]):
        prev_close = previous_close(ledger, u, today)
        trade = (_sized(lambda c: _try_open(df_raw, c, now, now_ms, spot_row["ltp"], prev_close), cfg, "max_loss", now, notify, "Gap follow")
                 if prev_close else None)
        if trade and "skip" in trade:
            ledger["trades"].append({"id": f"GF-{today}-{u}-SKIP", "day": today, "underlying": u, "status": "SKIPPED", "reason": trade["skip"]})
            dirty = True
        elif trade:
            ledger["trades"].append(trade)
            result, dirty = "opened", True
            if notify:
                notify(f"Gap follow (paper) bought {u} {trade['strike']} {trade['type']} at {trade['entry_price']} after a "
                       f"{trade['gap_pct']:+.2f}% gap: stop {trade['stop_price']}, target {trade['target_price']}, "
                       f"planned loss Rs {trade['planned_loss']:.0f}")
    if dirty:
        _save(ledger_path, ledger)
    return result
