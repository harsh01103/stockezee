"""Overnight hold after an up day: paper forward test.

If the index is above its opening price near the close, buy one in-the-money call just before
the close and sell it a few minutes after the next session opens. With `sell_strikes_out` set,
a call that many strikes out of the money is sold against it (a bull call spread), which makes
the position cheaper and caps both the gain and the loss.

There is no stop overnight (the market is shut), so the loss is limited by construction: it
cannot exceed the net premium paid. Fills use the paper auto-trader's rules (buy at ask, sell
at bid, slippage, charges). Nothing is sent to a broker.

The engine must have seen the day's opening price (running by 09:20) and be running at the
entry time and at the next session's exit time.

Source: research/overnight.py, research/overnight_calls.py and research/capital_fit.py
(13 Nov 2026): index history since 2008. See docs/MODEL_CARD.md.
"""
import json
from datetime import date, timedelta
from pathlib import Path

import polars as pl
import yaml

from backtest import execution
from strategies.expiry_condor import LOT, MAX_QUOTE_AGE_MS, STEP, _quote, _spot
from strategies.gap_follow import _minutes, _save

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config" / "overnight_up.yaml"
LEDGER_PATH = ROOT / "reports" / "overnight_up_ledger.json"
OPEN_BY = 9 * 60 + 20
MAX_GAP_DAYS = 4
INTRINSIC_HAIRCUT = 0.005


def load_config(path=CONFIG_PATH):
    return yaml.safe_load(Path(path).read_text(encoding="utf-8")) if Path(path).exists() else {"enabled": False}


def _load(path):
    p = Path(path)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"trades": [], "open": {}}


def _min_overnight_expiry(today_str: str, buffer_days: int = 2) -> str:
    """Earliest allowed option expiry for an overnight trade: strictly past the next weekday and buffer."""
    d = date.fromisoformat(today_str)
    next_weekday = d + timedelta(days=1)
    while next_weekday.weekday() >= 5:
        next_weekday += timedelta(days=1)
    buffered = d + timedelta(days=max(1, int(buffer_days)))
    return max(next_weekday, buffered).isoformat()


def _try_open(df_raw, cfg, now, now_ms, spot, day_open):
    u = cfg["underlying"]
    today = now.strftime("%Y-%m-%d")
    gain = spot / day_open - 1
    if gain * 100 <= float(cfg.get("min_day_gain_pct", 0.0)):
        return None
    min_exp = _min_overnight_expiry(today, int(cfg.get("min_expiry_buffer_days", 2)))
    opts = df_raw.filter((pl.col("underlying") == u) & (pl.col("strike") > 0) & (pl.col("expiry") > min_exp))
    if opts.is_empty():
        return None
    expiry = opts["expiry"].min()            # strictly beyond next session so overnight never enters 0-DTE/1-DTE expiry day
    step = STEP[u]
    atm = round(spot / step) * step
    plan = [(atm - int(cfg.get("itm_strikes", 2)) * step, 1)]
    if cfg.get("sell_strikes_out") is not None:
        plan.append((atm + int(cfg["sell_strikes_out"]) * step, -1))
    lots = int(cfg.get("lots", 1))
    qty = LOT[u] * lots
    legs, debit, costs = [], 0.0, 0.0
    for strike, sign in plan:
        q = _quote(df_raw, u, expiry, strike, "CE", now_ms)
        if not q or not q["bid"] or not q["ask"] or q["bid"] <= 0 or q["ask"] <= 0:
            return None
        price = execution.buy_price(q["bid"], q["ask"]) if sign > 0 else execution.sell_price(q["bid"], q["ask"])
        if price is None:
            return None
        legs.append({"strike": strike, "type": "CE", "sign": sign, "entry_price": price})
        debit += sign * price
        costs += execution.charges(price, qty, is_buy=sign > 0)
    # At expiry a vertical can pay at most its width. Reject a locked-in loss at the quoted debit.
    if len(legs) == 2 and (legs[1]["strike"] - legs[0]["strike"] - debit) * qty <= costs:
        return None
    if debit <= 0:
        return None
    shorts = sum(1 for leg in legs if leg["sign"] < 0)   # most that can be lost: net premium, charges both ways, a point to buy back each sold call
    return {"id": f"ON-{today}-{u}", "day": today, "underlying": u, "expiry": expiry, "strike": legs[0]["strike"], "type": "CE",
            "legs": legs, "opened_at": now.strftime("%Y-%m-%d %H:%M:%S"), "day_open": day_open, "spot_at_entry": spot,
            "day_gain_pct": round(gain * 100, 3), "lots": lots, "qty": qty, "entry_price": round(debit, 2),
            "entry_charges": round(costs, 2), "max_loss": round(debit * qty + 2 * costs + shorts * qty * 1.0, 2),
            "status": "OPEN", "paper": True}


def _exit_value(t, df_raw, now_ms, spot, allow_intrinsic):
    """(net value per unit, exit charges, basis) or None while a leg still has no price."""
    value, costs, basis = 0.0, 0.0, "quote"
    legs = t.get("legs") or [{"strike": t["strike"], "type": t["type"], "sign": 1}]
    for leg in legs:
        q = _quote(df_raw, t["underlying"], t["expiry"], leg["strike"], leg["type"], now_ms)
        price = execution.exit_fill("BUY" if leg["sign"] > 0 else "SELL", q["ltp"], q["bid"], q["ask"]) if q else None
        if price is None and allow_intrinsic and spot is not None:
            # A strike can fall outside the strikes being followed after a big move. A call is worth
            # at least its intrinsic value: sell there less a haircut, buy back there plus one.
            intrinsic = max(0.0, spot - leg["strike"])
            price = (max(execution.TICK_SIZE, execution.round_down(intrinsic * (1 - INTRINSIC_HAIRCUT))) if leg["sign"] > 0
                     else execution.round_up(intrinsic * (1 + INTRINSIC_HAIRCUT)) + execution.TICK_SIZE)
            basis = "intrinsic value with haircut (no quote)"
        if price is None:
            return None
        value += leg["sign"] * price
        costs += execution.charges(price, t["qty"], is_buy=leg["sign"] < 0)
    return value, costs, basis


def _sized(open_fn, cfg, loss_key, now, notify, label):
    """Open with the lot count the loss limits allow; None when they allow none."""
    if not cfg.get("use_risk_limits"):
        return open_fn(cfg)
    from strategies import risk
    probe = open_fn({**cfg, "lots": 1})
    if not probe:
        return None
    calls_path = cfg.get("month_stop_ledger")
    if calls_path and Path(calls_path).exists():
        stopped = json.loads(Path(calls_path).read_text(encoding="utf-8")).get("stopped_months", [])
        if now.strftime("%Y-%m") in stopped:
            return {"skip": "high-reward monthly stop is active"}
    lots, reason = risk.lots_allowed(probe[loss_key], now, limits=cfg.get("limits"), ledgers=cfg.get("limit_ledgers", risk.LEDGERS),
                                     per_trade_pct=cfg.get("max_loss_per_trade_pct"))
    lots = min(lots, int(cfg.get("max_lots", lots))) if lots else lots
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
    fresh = spot_row is not None and 0 <= now_ms - spot_row["timestamp"] <= MAX_QUOTE_AGE_MS
    result, dirty = None, False

    opening = ledger["open"].get(u, {})
    regular_open = 9 * 60 + 15
    if (fresh and regular_open <= minute <= OPEN_BY
            and spot_row["timestamp"] >= now.replace(hour=9, minute=15, second=0, microsecond=0).timestamp() * 1000
            and (opening.get("day") != today or opening.get("minute", 0) < regular_open)):
        ledger["open"][u] = {"day": today, "minute": minute, "price": spot_row["ltp"]}   # first price seen today
        dirty = True

    exit_from = _minutes(cfg.get("exit_time_ist", "09:20"))
    today_open_ms = now.replace(hour=9, minute=15, second=0, microsecond=0).timestamp() * 1000
    today_spot = (
        float(spot_row["ltp"])
        if spot_row is not None and spot_row["timestamp"] >= today_open_ms and spot_row["ltp"] > 0
        else None
    )
    for t in ledger["trades"]:
        if t["status"] != "OPEN" or t["day"] == today:
            continue
        if (date.fromisoformat(today) - date.fromisoformat(t["day"])).days > MAX_GAP_DAYS or today > t["expiry"]:
            t["status"], dirty = "NEEDS_EXIT_PRICE", True   # engine was not running the next session
            continue
        if minute < exit_from:
            continue
        waited = minute >= exit_from + int(cfg.get("no_quote_wait_minutes", 10))
        # Mandatory morning exit: after wait window (e.g. 09:30 IST), allow intrinsic settlement using
        # any spot observed since today's 09:15 open so transient feed lag never drifts an exit into afternoon.
        spot_for_exit = (
            spot_row["ltp"]
            if fresh and t["underlying"] == u
            else (today_spot if waited and t["underlying"] == u else None)
        )
        got = _exit_value(t, df_raw, now_ms, spot_for_exit, waited)
        if got is None:
            continue
        value, cost, basis = got
        t.update(status="CLOSED", closed_at=now.strftime("%Y-%m-%d %H:%M:%S"), exit_price=round(value, 2), exit_charges=round(cost, 2),
                 exit_basis=basis, spot_at_exit=spot_for_exit,
                 net_pnl=round((value - t["entry_price"]) * t["qty"] - t["entry_charges"] - cost, 2))
        t["return_on_premium_pct"] = round(t["net_pnl"] / (t["entry_price"] * t["qty"]) * 100, 2)
        result, dirty = "closed", True
        if notify:
            notify(f"{cfg.get('label', 'Overnight')} (paper) closed at {t['exit_price']}: net Rs {t['net_pnl']:.0f}")

    start = _minutes(cfg["entry_time_ist"])
    in_window = start <= minute < start + int(cfg.get("entry_window_minutes", 4))
    day_open = ledger["open"].get(u, {})
    if (in_window and fresh and day_open.get("day") == today and day_open.get("minute", 0) >= regular_open
            and not any(t["day"] == today and t["underlying"] == u for t in ledger["trades"])):
        trade = _sized(lambda c: _try_open(df_raw, c, now, now_ms, spot_row["ltp"], day_open["price"]), cfg, "max_loss", now, notify, cfg.get("label", "Overnight"))
        if trade and "skip" in trade:
            ledger["trades"].append({"id": f"ON-{today}-{u}-SKIP", "day": today, "underlying": u, "status": "SKIPPED", "reason": trade["skip"]})
            dirty = True
        elif trade:
            ledger["trades"].append(trade)
            result, dirty = "opened", True
            if notify:
                what = " / ".join(f"{'buy' if leg['sign'] > 0 else 'sell'} {leg['strike']} CE" for leg in trade["legs"])
                notify(f"{cfg.get('label', 'Overnight')} (paper) {u}: {what}, {trade['lots']} lot(s), net {trade['entry_price']} after a "
                       f"{trade['day_gain_pct']:+.2f}% day: most that can be lost Rs {trade['max_loss']:.0f}")
    if dirty:
        _save(ledger_path, ledger)
    return result
