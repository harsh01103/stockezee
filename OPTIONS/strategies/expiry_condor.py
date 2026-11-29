"""Expiry-day iron condor: paper forward test.

On the weekly expiry day of the configured index, at the entry time, it sells one call and one
put a set number of strikes from the money and buys wings further out. The position is held to
the close and cash-settled at intrinsic value. Fills use the paper auto-trader's rules (sell at
bid, buy at ask, slippage, charges). Nothing is sent to a broker.

Optional stop: with `stop_buffer_points` set, all four legs are closed at bid/ask as soon as the
index comes within that many points of a short strike (negative: that far beyond it). The config may list several `variants`
(each with its own name and settings); each opens at most one trade a day.

The engine calls `on_cycle` every loop. Trades live in their own ledger file, separate from the
Node paper ledger, so the auto-trader's stops and 15:20 square-off never touch them.

Settlement uses the last index price seen from 15:29. The exchange uses a weighted average of
the last 30 minutes, so real settlement can differ slightly.
"""
import json
from pathlib import Path

import polars as pl
import yaml

from backtest import execution

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config" / "expiry_condor.yaml"
LEDGER_PATH = ROOT / "reports" / "expiry_condor_ledger.json"
LOT = {"NIFTY": 65, "BANKNIFTY": 30}
STEP = {"NIFTY": 50, "BANKNIFTY": 100}
SETTLE_FROM = 15 * 60 + 29
MAX_QUOTE_AGE_MS = 180_000
STT_ON_EXERCISE = 0.00125


def load_config(path=CONFIG_PATH):
    return yaml.safe_load(Path(path).read_text(encoding="utf-8")) if Path(path).exists() else {"enabled": False}


def _load(path):
    p = Path(path)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"trades": [], "last_spot": {}}


def _save(path, ledger):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(ledger, indent=1), encoding="utf-8")
    tmp.replace(p)


def _spot(df, underlying):
    idx = df.filter(pl.col("strike") == 0)
    # Some feeds label both indices NIFTY; the price level tells them apart.
    idx = idx.filter((pl.col("ltp") > 40000) if underlying == "BANKNIFTY" else (pl.col("ltp") <= 40000))
    return None if idx.is_empty() else idx.sort("timestamp").row(-1, named=True)


def _quote(df, underlying, expiry, strike, kind, now_ms):
    q = df.filter((pl.col("underlying") == underlying) & (pl.col("expiry") == expiry)
                  & (pl.col("strike") == float(strike)) & (pl.col("option_type") == kind))
    if q.is_empty():
        return None
    row = q.sort("timestamp").row(-1, named=True)
    return row if 0 <= now_ms - row["timestamp"] <= MAX_QUOTE_AGE_MS else None


def settle(trade, settle_price):
    lot = LOT[trade["underlying"]] * trade["lots"]
    value, stt = 0.0, 0.0
    for leg in trade["legs"]:
        intrinsic = max(0.0, settle_price - leg["strike"]) if leg["type"] == "CE" else max(0.0, leg["strike"] - settle_price)
        value += -leg["sign"] * intrinsic
        if leg["sign"] > 0:
            stt += intrinsic * lot * STT_ON_EXERCISE
    trade.update(status="CLOSED", exit_reason="SETTLED", settle_price=settle_price, exit_charges=round(stt, 2),
                 net_pnl=round((trade["credit"] - value) * lot - trade["entry_charges"] - stt, 2))
    return trade


def variants(cfg):
    """One settings dict per variant; top-level keys are the defaults."""
    base = {k: v for k, v in cfg.items() if k != "variants"}
    return [{**base, **v} for v in cfg["variants"]] if cfg.get("variants") else [{"name": "default", **base}]


def stop_touched(trade, spot):
    buf = trade.get("stop_buffer_points")
    if buf is None:
        return False
    short_ce = next(leg["strike"] for leg in trade["legs"] if leg["sign"] < 0 and leg["type"] == "CE")
    short_pe = next(leg["strike"] for leg in trade["legs"] if leg["sign"] < 0 and leg["type"] == "PE")
    return spot >= short_ce - buf or spot <= short_pe + buf


def close_at_market(trade, df_raw, now, now_ms, spot):
    """Buy back the shorts and sell the wings at current quotes. False if a quote is missing."""
    lot = LOT[trade["underlying"]] * trade["lots"]
    close, costs = 0.0, 0.0
    for leg in trade["legs"]:
        q = _quote(df_raw, trade["underlying"], trade["expiry"], leg["strike"], leg["type"], now_ms)
        price = execution.exit_fill("SELL" if leg["sign"] < 0 else "BUY", q["ltp"], q["bid"], q["ask"]) if q else None
        if price is None and q and leg["sign"] > 0:
            continue  # no bid for a wing: leave it to expire, counted as worth nothing
        if price is None:
            return False
        close += -leg["sign"] * price
        costs += execution.charges(price, lot, is_buy=leg["sign"] < 0)
    trade.update(status="CLOSED", exit_reason="STOP", closed_at=now.strftime("%Y-%m-%d %H:%M:%S"), spot_at_exit=spot,
                 exit_debit=round(close, 2), exit_charges=round(costs, 2),
                 net_pnl=round((trade["credit"] - close) * lot - trade["entry_charges"] - costs, 2))
    return True


def _try_open(df_raw, cfg, now, now_ms, spot_row):
    u = cfg["underlying"]
    today = now.strftime("%Y-%m-%d")
    opts = df_raw.filter((pl.col("underlying") == u) & (pl.col("strike") > 0) & (pl.col("expiry") >= today))
    if opts.is_empty() or opts["expiry"].min() != today:
        return None  # not this index's expiry day
    lots = int(cfg.get("lots", 1))
    step, lot = STEP[u], LOT[u] * lots
    atm = round(spot_row["ltp"] / step) * step
    so, w = int(cfg["short_strikes_from_atm"]), int(cfg["wing_width_strikes"])
    plan = [(atm + so * step, "CE", -1), (atm - so * step, "PE", -1),
            (atm + (so + w) * step, "CE", 1), (atm - (so + w) * step, "PE", 1)]
    legs, credit, costs = [], 0.0, 0.0
    for strike, kind, sign in plan:
        q = _quote(df_raw, u, today, strike, kind, now_ms)
        if not q:
            return None
        price = execution.sell_price(q["bid"], q["ask"]) if sign < 0 else execution.buy_price(q["bid"], q["ask"])
        if price is None:
            return None
        legs.append({"strike": strike, "type": kind, "sign": sign, "price": price})
        credit += -sign * price
        costs += execution.charges(price, lot, is_buy=sign > 0)
    if credit <= 0:
        return None
    return {
        "id": f"EC-{today}-{u}-{cfg.get('name', 'default')}", "variant": cfg.get("name", "default"),
        "stop_buffer_points": cfg.get("stop_buffer_points"), "day": today, "underlying": u, "expiry": today,
        "opened_at": now.strftime("%Y-%m-%d %H:%M:%S"), "spot_at_entry": spot_row["ltp"], "lots": lots,
        "legs": legs, "credit": round(credit, 2), "entry_charges": round(costs, 2),
        "max_loss": round((w * step - credit) * lot + costs, 2), "status": "OPEN", "paper": True,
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
    """Run one engine cycle. Returns "opened", "stopped", "settled" or None."""
    cfg = config or load_config()
    if not cfg.get("enabled") or df_raw is None or df_raw.is_empty():
        return None
    u = cfg["underlying"]
    today = now.strftime("%Y-%m-%d")
    minute = now.hour * 60 + now.minute
    now_ms = now.timestamp() * 1000
    ledger = _load(ledger_path)
    spot_row = _spot(df_raw, u)
    fresh_spot = spot_row is not None and now_ms - spot_row["timestamp"] <= MAX_QUOTE_AGE_MS
    result, dirty = None, False

    if fresh_spot:
        prev = ledger["last_spot"].get(u, {})
        if prev.get("minute") != minute or prev.get("day") != today:
            ledger["last_spot"][u] = {"day": today, "minute": minute, "price": spot_row["ltp"]}
            dirty = True

    for t in ledger["trades"]:
        if t["status"] != "OPEN":
            continue
        last = ledger["last_spot"].get(t["underlying"], {})
        if t["day"] == today:
            if last.get("day") == today:
                t["last_seen"] = {"minute": last["minute"], "price": last["price"]}
            if minute < SETTLE_FROM:
                if fresh_spot and t["underlying"] == u:
                    if not t.get("stop_triggered") and stop_touched(t, spot_row["ltp"]):
                        t["stop_triggered"], dirty = True, True
                    if t.get("stop_triggered") and close_at_market(t, df_raw, now, now_ms, spot_row["ltp"]):
                        result, dirty = "stopped", True
                        if notify:
                            notify(f"Expiry condor (paper) {t.get('variant', '')} STOPPED with index at "
                                   f"{spot_row['ltp']}: net Rs {t['net_pnl']:.0f}")
                continue
            if last.get("day") != today:
                continue
            settle(t, last["price"])
        elif t.get("last_seen", {}).get("minute", 0) >= SETTLE_FROM - 5:
            settle(t, t["last_seen"]["price"])  # engine stopped just before that day's close
        else:
            t["status"] = "NEEDS_SETTLE_PRICE"  # engine was not running at that day's close
        result, dirty = "settled", True
        if notify and t["status"] == "CLOSED":
            notify(f"Expiry condor (paper) {t.get('variant', '')} settled at {t['settle_price']}: net Rs {t['net_pnl']:.0f}")

    for v in variants(cfg):
        h, m = map(int, str(v["entry_time_ist"]).split(":"))
        start = h * 60 + m
        in_window = start <= minute < start + int(v.get("entry_window_minutes", 15))
        taken = any(t["day"] == today and t["underlying"] == u and t.get("variant", "default") == v.get("name", "default")
                    for t in ledger["trades"])
        if not (in_window and fresh_spot) or taken:
            continue
        trade = _sized(lambda c: _try_open(df_raw, c, now, now_ms, spot_row), v, "max_loss", now, notify, "Expiry condor")
        if trade and "skip" in trade:
            ledger["trades"].append({"id": f"EC-{today}-{u}-{v.get('name', 'default')}-SKIP", "day": today, "underlying": u,
                                     "variant": v.get("name", "default"), "status": "SKIPPED", "reason": trade["skip"]})
            dirty = True
        elif trade:
            ledger["trades"].append(trade)
            result, dirty = "opened", True
            if notify:
                ks = sorted(leg["strike"] for leg in trade["legs"])
                notify(f"Expiry condor (paper) {trade['variant']} opened on {u}: short {ks[1]} PE / {ks[2]} CE, "
                       f"wings {ks[0]} / {ks[3]}, credit {trade['credit']:.2f}, max loss Rs {trade['max_loss']:.0f}")
    if dirty:
        _save(ledger_path, ledger)
    return result
