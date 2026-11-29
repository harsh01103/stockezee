"""Loss limits shared by the paper strategies.

Two limits, both set in config/risk_limits.yaml as a share of capital:
  per trade - a trade is sized so the most it can lose stays inside the limit; if even one lot
              would exceed it, the trade is skipped;
  per month - once the closed trades of the calendar month have lost this much across all the
              strategies, no new trade is opened until the next month.

A strategy applies the limits when its own config has `use_risk_limits: true`.
"""
import json
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config" / "risk_limits.yaml"
LEDGERS = [ROOT / "reports" / name for name in ("expiry_condor_ledger.json", "gap_follow_ledger.json", "overnight_up_ledger.json")]


def load_limits(path=CONFIG_PATH):
    return yaml.safe_load(Path(path).read_text(encoding="utf-8")) if Path(path).exists() else {"enabled": False}


def month_pnl(month, ledgers=LEDGERS):
    """Net result of trades closed in `month` (YYYY-MM), over every strategy ledger."""
    total = 0.0
    for path in ledgers:
        p = Path(path)
        if not p.exists():
            continue
        for t in json.loads(p.read_text(encoding="utf-8")).get("trades", []):
            if t.get("status") == "CLOSED" and str(t.get("closed_at") or t.get("day", ""))[:7] == month:
                total += float(t.get("net_pnl") or 0.0)
    return total


def lots_allowed(loss_per_lot, now, limits=None, ledgers=LEDGERS, per_trade_pct=None):
    """How many lots may be opened now: 0 when a limit would be broken.

    Returns (lots, reason). `loss_per_lot` is the most one lot can lose, in rupees.
    `per_trade_pct` is a strategy's own, lower per-trade limit.
    """
    lim = limits if limits is not None else load_limits()
    if not lim.get("enabled"):
        return 1, "limits off"
    capital = float(lim["capital"])
    lost = -month_pnl(now.strftime("%Y-%m"), ledgers)
    month_cap = capital * float(lim["max_loss_per_month_pct"]) / 100
    if lost >= month_cap:
        return 0, f"month's loss Rs {lost:.0f} has reached the limit of Rs {month_cap:.0f}"
    pct = min(float(lim["max_loss_per_trade_pct"]), float(per_trade_pct)) if per_trade_pct is not None else float(lim["max_loss_per_trade_pct"])
    per_trade = min(capital * pct / 100, month_cap - lost)   # never risk past the month's limit
    lots = int(per_trade // loss_per_lot) if loss_per_lot > 0 else 0
    lots = min(lots, int(lim.get("max_lots", 50)))
    if lots < 1:
        return 0, f"one lot can lose Rs {loss_per_lot:.0f}, more than the Rs {per_trade:.0f} allowed"
    return lots, "ok"
