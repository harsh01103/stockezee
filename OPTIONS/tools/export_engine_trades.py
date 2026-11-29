"""Publish backtest trades to the Demo Lab's read-only Engine account.

Writes web/app/public/demo-data/engine/trades.json in the schema documented in
web/app/src/features/demo/lib/engine.ts.

Usage: python tools/export_engine_trades.py <trades.csv> <run_id> [label]
"""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import polars as pl

OUT = Path(__file__).resolve().parents[2] / "web" / "app" / "public" / "demo-data" / "engine" / "trades.json"


def main(csv_path, run_id, label=None):
    tr = pl.read_csv(csv_path).sort(["day", "entry_minute"])
    trades = []
    for i, t in enumerate(tr.iter_rows(named=True), 1):
        exit_minute = t["exit_minute"] if t["exit_minute"] is not None else t["entry_minute"]
        trades.append({
            "id": f"E{i:04d}", "underlying": t["underlying"], "expiry": str(t["expiry"]),
            "strike": float(t["strike"]), "option_type": t["option_type"], "side": "BUY", "qty": int(t["qty"]),
            # Fills and exits use each minute's last quote, so stamp them at the end of that minute.
            "entry_ts": int(t["entry_minute"]) * 60_000 + 59_000, "entry_price": float(t["entry_price"]),
            "exit_ts": int(exit_minute) * 60_000 + 59_000, "exit_price": float(t["exit_price"]),
            "exit_reason": t["exit_reason"], "net_pnl": round(float(t["net_pnl"]), 2),
            "strategy": t["strategy"], "confidence": round(float(t["confidence"]), 4),
        })
    doc = {
        "schema": 1, "sample": False,
        "label": label or f"Engine backtest {run_id}: simulated by the engine on recorded data",
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "startingCapital": 500000, "source": {"run_id": run_id, "csv": Path(csv_path).name},
        "trades": trades,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, separators=(",", ":")))
    print(f"wrote {len(trades)} trades, net {sum(x['net_pnl'] for x in trades):.2f}, to {OUT}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
