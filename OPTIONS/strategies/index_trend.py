"""Index trend model: paper forward test.

Every evening the money sits in one of two places:
  - a NIFTY 50 ETF (such as NIFTYBEES) when the index is above its average close of the last
    100 sessions;
  - a liquid ETF (such as LIQUIDBEES) otherwise.

No leverage, no options, no short selling: the most it can lose is what the index loses while
it is held, and it steps aside into the liquid fund when the index falls below its average.

The decision is taken at about 15:25 using the live index as that day's close. A switch is
charged a fixed share of the amount switched (brokerage, STT, stamp duty, exchange charges,
DP charge and half the bid-ask spreads). The index ETF earns the index move plus dividends less
its expense ratio; the liquid ETF earns a fixed yield less its costs. Tax is not deducted.
Nothing is sent to a broker.

Source: research/etf_model.py (rules ranked on 2008-2017, checked on 2018-2026). See
docs/MODEL_CARD.md.
"""
import json
from datetime import date, datetime
from tempfile import NamedTemporaryFile
from pathlib import Path

import polars as pl
import yaml

from strategies.expiry_condor import MAX_QUOTE_AGE_MS, _spot
from strategies.gap_follow import _minutes, _save

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config" / "index_trend.yaml"
LEDGER_PATH = ROOT / "reports" / "index_trend_ledger.json"
HISTORY_PATH = ROOT / "data" / "public" / "nifty_1d.parquet"
CLOSE_FROM = 15 * 60 + 25
INDEX, LIQUID = "INDEX", "LIQUID"
NAMES = {INDEX: "NIFTY 50 ETF", LIQUID: "Liquid ETF"}


def load_config(path=CONFIG_PATH):
    return yaml.safe_load(Path(path).read_text(encoding="utf-8")) if Path(path).exists() else {"enabled": False}


def _load(path):
    p = Path(path)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"account": None, "closes": {}, "decisions": {}, "trades": []}


def load_history(path=HISTORY_PATH):
    """{date: close} from the public daily file written by research/public_data.py."""
    p = Path(path)
    if not p.exists():
        return {}
    return dict(pl.read_parquet(p).select("date", "close").iter_rows())


def refresh_history():
    """Download the latest daily closes. Returns True when the file was updated."""
    try:
        from research import public_data
        df = public_data.fetch(public_data.SYMBOLS["nifty"], "1d", "max").unique(subset="date", keep="last").sort("date")
        HISTORY_PATH.parent.mkdir(parents=True, exist_ok=True)
        if df.is_empty():
            return False
        with NamedTemporaryFile(dir=HISTORY_PATH.parent, suffix=".parquet", delete=False) as output:
            tmp = Path(output.name)
        try:
            df.write_parquet(tmp)
            tmp.replace(HISTORY_PATH)
        finally:
            tmp.unlink(missing_ok=True)
        return True
    except Exception:
        return False


def period_value(period, level, day, cfg):
    """Value now of the money placed in `period` (after its entry cost)."""
    years = max(0, (date.fromisoformat(day) - date.fromisoformat(period["start_day"])).days) / 365
    start = period["amount_after_cost"]
    if period["holding"] == INDEX:
        carry = (float(cfg["dividend_yield_pct"]) - float(cfg["expense_pct"])) / 100
        return start * level / period["entry_level"] * (1 + carry * years)
    return start * (1 + (float(cfg["liquid_yield_pct"]) - float(cfg["liquid_cost_pct"])) / 100 * years)


def _open_period(holding, amount, level, now, cfg):
    cost = amount * float(cfg["switch_cost_pct"]) / 100
    day = now.strftime("%Y-%m-%d")
    return {"id": f"IT-{day}-{holding}", "day": day, "start_day": day, "holding": holding, "status": "OPEN",
            "description": NAMES[holding], "underlying": "NIFTY", "opened_at": now.strftime("%Y-%m-%d %H:%M:%S"),
            "amount": round(amount, 2), "switch_cost": round(cost, 2), "amount_after_cost": round(amount - cost, 2),
            "entry_level": level, "entry_price": level if holding == INDEX else None, "paper": True}


def _close_period(period, level, now, cfg):
    day = now.strftime("%Y-%m-%d")
    value = period_value(period, level, day, cfg)
    period.update(status="CLOSED", closed_at=now.strftime("%Y-%m-%d %H:%M:%S"), exit_level=level,
                  exit_price=level if period["holding"] == INDEX else None, value_at_close=round(value, 2),
                  net_pnl=round(value - period["amount"], 2), return_pct=round((value / period["amount"] - 1) * 100, 2))
    return value


def decide(closes, today, spot, ma_days):
    """(hold the index?, average, number of closes used) or None when there is not enough history."""
    past = [closes[d] for d in sorted(closes) if d < today]
    if len(past) < ma_days - 1:
        return None
    if ma_days < 1:
        raise ValueError("ma_days must be positive")
    window = (past[-(ma_days - 1):] if ma_days > 1 else []) + [spot]
    avg = sum(window) / len(window)
    return spot > avg, avg, len(window)


def on_cycle(df_raw, now, config=None, ledger_path=LEDGER_PATH, notify=None, history=None):
    """Run one engine cycle. Returns "switched", "started", "held" (decision taken, no change) or None."""
    cfg = config or load_config()
    if not cfg.get("enabled") or df_raw is None or df_raw.is_empty():
        return None
    u = cfg.get("underlying", "NIFTY")
    today = now.strftime("%Y-%m-%d")
    minute = now.hour * 60 + now.minute
    spot_row = _spot(df_raw, u)
    if spot_row is None or not 0 <= now.timestamp() * 1000 - spot_row["timestamp"] <= MAX_QUOTE_AGE_MS:
        return None
    spot = float(spot_row["ltp"])
    start = _minutes(cfg.get("decision_time_ist", "15:25"))
    if minute < start:
        return None

    ledger = _load(ledger_path)
    ledger["closes"][today] = spot          # the engine's own record of the close, kept up to date
    dirty = True
    result = None

    in_window = minute < start + int(cfg.get("decision_window_minutes", 4))
    if in_window and today not in ledger["decisions"]:
        if history is None:
            history = load_history()
            newest = max(history) if history else "1900-01-01"
            stale = (date.fromisoformat(today) - date.fromisoformat(newest)).days > int(cfg.get("history_max_age_days", 5))
            if stale and ledger.get("history_refreshed") != today:
                ledger["history_refreshed"] = today
                if refresh_history():
                    history = load_history()
        closes = {**ledger["closes"], **history}  # prefer completed daily bars over intraday marks
        newest = max([d for d in closes if d < today], default="1900-01-01")
        if (date.fromisoformat(today) - date.fromisoformat(newest)).days > int(cfg.get("history_max_age_days", 5)):
            ledger["decisions"][today] = {"skipped": f"daily history ends {newest}; no decision"}
        else:
            got = decide(closes, today, spot, int(cfg.get("ma_days", 100)))
            if got is None:
                ledger["decisions"][today] = {"skipped": "not enough daily history"}
            else:
                above, avg, used = got
                want = INDEX if above else LIQUID
                acct = ledger["account"]
                ledger["decisions"][today] = {"index": spot, "average": round(avg, 2), "closes_used": used, "hold": want}
                if acct is None:
                    period = _open_period(want, float(cfg["capital"]), spot, now, cfg)
                    ledger["trades"].append(period)
                    ledger["account"] = {"capital": float(cfg["capital"]), "start_day": today, "holding": want, "period_id": period["id"]}
                    result = "started"
                    if notify:
                        notify(f"Index trend (paper) started in the {NAMES[want]}: NIFTY {spot:.0f} vs {cfg.get('ma_days', 100)}-day average {avg:.0f}")
                elif acct["holding"] != want:
                    current = next(t for t in ledger["trades"] if t["id"] == acct["period_id"])
                    value = _close_period(current, spot, now, cfg)
                    period = _open_period(want, value, spot, now, cfg)
                    ledger["trades"].append(period)
                    acct.update(holding=want, period_id=period["id"])
                    result = "switched"
                    if notify:
                        notify(f"Index trend (paper) switched to the {NAMES[want]}: NIFTY {spot:.0f} vs average {avg:.0f}; "
                               f"last period net Rs {current['net_pnl']:.0f}")
                else:
                    result = "held"

    acct = ledger["account"]
    if acct is not None:
        current = next(t for t in ledger["trades"] if t["id"] == acct["period_id"])
        value = period_value(current, spot, today, cfg)
        acct.update(value=round(value, 2), marked_at=now.strftime("%Y-%m-%d %H:%M:%S"), index=spot,
                    return_pct=round((value / acct["capital"] - 1) * 100, 3))
        current["mark_pnl"] = round(value - current["amount"], 2)
    if dirty:
        _save(ledger_path, ledger)
    return result
