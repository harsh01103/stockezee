"""Deterministic replay of the real trading engine over recorded market days.

Stage 1 (`generate_signals`) feeds each minute of a recorded day through `runner.run_pipeline`
(features, regime detection, strategy engines, confidence) on the market clock, and caches the
scored candidates. It is slow, so it runs once per engine version and in parallel across days.

Stage 2 (`simulate`) replays the day minute by minute through the same selection code the live
loop uses (`runner.select_and_publish`, `runner.is_executable`, `runner.build_trade_idea`, and
`runner.update_signal_lifecycle` for exits), with an in-memory ledger standing in for the Node
server and a copy of the auto-trader's rules: next-minute limit fills at ask plus slippage, fixed
stop and second target, the 15:20 square-off and the daily loss breaker. It is fast, so settings
can be swept.

Known approximations, stated in every report:
  * decisions are made once per minute, live makes them about once per second;
  * an order fills only if the next minute's last quote allows it;
  * stops and targets are checked on minute-end prices, so intrabar moves are missed;
  * there is no historical macro data, so macro gates are off.
"""
import hashlib
import json
import os
import socket
import sys
import time
import types
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import polars as pl

BT_DIR = Path(__file__).resolve().parent
ROOT = BT_DIR.parent
SIGNAL_DIR = BT_DIR / "signals"
WORK_DIR = BT_DIR / "work"
RESULTS_DIR = BT_DIR / "results"
WINDOW_MIN = 15  # runner.ROLLING_CONTEXT_MINUTES
IST_MS = 19_800_000
FLATTEN_MIN = 15 * 60 + 20
IB_START, IB_END = 9 * 60 + 15, 10 * 60 + 15
APPROXIMATIONS = [
    "One decision per minute (live: about one per second).",
    "Orders fill only if the next minute's last quote is within the limit.",
    "Stops and targets are checked on minute-end prices, so moves inside a minute are missed.",
    "No historical macro data, so macro gates are off.",
]


def ist_minute(epoch_ms):
    return int(((epoch_ms + IST_MS) // 60_000) % 1440)


def _isolate():
    """No network and no writes inside the project while the engine is replayed."""
    def blocked(*_a, **_k):
        raise OSError("network disabled in backtest")

    socket.create_connection = blocked
    socket.socket.connect = blocked
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    os.chdir(WORK_DIR)
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))


def load_engine():
    _isolate()
    import logging

    import runner

    logging.disable(logging.CRITICAL)
    try:
        from loguru import logger as _loguru
        _loguru.remove()
    except Exception:
        pass
    runner.export_telemetry = lambda *a, **k: None
    runner.fetch_upstox_intraday_ib = lambda u: (0.0, 0.0)
    runner.macro_cached_data = {}
    return runner


def reset_day_state(runner):
    runner.current_regimes = {}
    runner.latest_spot_directions = {}
    runner.cached_ib_high = {}
    runner.cached_ib_low = {}
    runner.regime_state = {"whipsaw_penalty": 0, "whipsaw_decay_until": 0}
    runner.all_signals = []
    runner.published_contracts = set()
    runner._last_idea_logged_time = {}
    runner.cooldown_until = None
    runner.direction_cooldown_until = None
    runner.last_directions = []
    runner.consecutive_losses = 0


def initial_balance(df):
    """Initial Balance (09:15-10:15 IST) high and low per index, from real index ticks."""
    idx = df.filter(pl.col("strike") == 0).with_columns(
        (((pl.col("timestamp") + IST_MS) // 60_000) % 1440).alias("_ist")
    )
    ib = {}
    for u in ("NIFTY", "BANKNIFTY"):
        part = idx.filter((pl.col("underlying") == u) & pl.col("_ist").is_between(IB_START, IB_END))
        if part.height:
            ib[u] = (float(part["ltp"].max()), float(part["ltp"].min()))
    return ib


# ───────────────────────────── stage 1: candidates ─────────────────────────────

def generate_day(day, force=False):
    out = SIGNAL_DIR / f"{day}.parquet"
    reg_out = SIGNAL_DIR / f"{day}.regimes.json"
    if out.exists() and reg_out.exists() and not force:
        return day, "cached"
    runner = load_engine()
    from backtest import data
    from core import clock

    started = time.time()
    df = data.load_day(day)
    reset_day_state(runner)
    ib = initial_balance(df)
    frames, regimes, errors = [], {}, 0
    minutes = df["minute"].unique().sort().to_list()
    for m in minutes:
        clock.set_ms((m + 1) * 60_000 - 1)
        if ist_minute(m * 60_000) > IB_END:
            for u, (hi, lo) in ib.items():
                runner.cached_ib_high[u], runner.cached_ib_low[u] = hi, lo
        win = df.filter((pl.col("minute") > m - WINDOW_MIN) & (pl.col("minute") <= m)).drop("minute")
        try:
            conf, _elapsed, _regime = runner.run_pipeline(win, date_str=day, dry_run=True)
        except Exception:
            errors += 1
            continue
        regimes[str(m)] = {"regimes": dict(runner.current_regimes), "spot_dir": dict(runner.latest_spot_directions)}
        if conf is not None and not conf.is_empty() and "confidence" in conf.columns:
            keep = [c for c in conf.columns if conf[c].dtype != pl.Object]
            frames.append(conf.select(keep).with_columns(pl.lit(m, dtype=pl.Int64).alias("_minute")))
    clock.clear()
    SIGNAL_DIR.mkdir(parents=True, exist_ok=True)
    cands = pl.concat(frames, how="diagonal_relaxed") if frames else pl.DataFrame({"_minute": pl.Series([], dtype=pl.Int64)})
    cands.write_parquet(out)
    reg_out.write_text(json.dumps(regimes))
    return day, f"{len(minutes)} min, {cands.height} candidates, {errors} errors, {time.time() - started:.0f}s"


def generate_signals(days, workers=None, force=False):
    workers = workers or max(1, min(8, (os.cpu_count() or 2) - 1))
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for day, status in pool.map(generate_day, days, [force] * len(days)):
            print(f"{day} {status}", flush=True)


# ───────────────────────────── stage 2: simulation ─────────────────────────────

class _Resp:
    status_code = 200
    text = ""

    def __init__(self, payload):
        self._payload = payload

    def json(self):
        return self._payload


class DaySimulator:
    """One trading day: the live engine's selection code plus the auto-trader's rules."""

    def __init__(self, runner, day, df, cands, regimes, lot_sizes, max_loss, stress=None):
        stress = stress or {}
        self.fill_delay = int(stress.get("fill_delay_min", 1))
        self.charge_mult = float(stress.get("charge_mult", 1.0))
        self.drop_ticks = float(stress.get("drop_ticks", 0.0))
        if self.drop_ticks > 0:  # seeded, so a stress run is repeatable
            df = df.with_row_index("_r").filter(
                (pl.col("strike") == 0) | (((pl.col("_r") * 2654435761 + int(day.replace("-", ""))) % 1000) >= self.drop_ticks * 1000)
            ).drop("_r")
        self.r, self.day, self.df, self.cands, self.regimes = runner, day, df, cands, regimes
        self.lot_sizes, self.max_loss = lot_sizes, max_loss
        self.trades, self.pending, self.missed = [], [], []
        self.quotes, self.halted, self.minute, self._n = {}, False, None, 0

    # Node server stand-ins ---------------------------------------------------
    def _stamp(self):
        from core import clock
        return clock.now().strftime("%Y-%m-%dT%H:%M:%S") + ".000+05:30"

    def ledger_view(self):
        view = []
        for t in self.trades:
            row = dict(t)
            if t["status"] == "OPEN":
                q = self.quotes.get(t["_key"])
                row["currentLtp"] = q["ltp"] if q else t["entryPrice"]
            view.append({k: v for k, v in row.items() if not k.startswith("_")})
        return {"trades": view}

    def http_get(self, url, *a, **k):
        return _Resp(self.ledger_view() if "/api/ledger" in url else {})

    def http_post(self, url, *a, json=None, **k):
        if url.endswith("/api/ledger/trade") and json and json.get("action") == "CLOSE":
            t = next((x for x in self.trades if x["id"] == json.get("tradeId") and x["status"] == "OPEN"), None)
            if t:
                self.close(t, json.get("exitReason") or "Engine Exit")
        return _Resp({})

    def on_publish(self, idea):
        self.pending.append({"idea": idea, "minute": self.minute})

    def next_id(self):
        self._n += 1
        return f"{self.day}-{self._n:04d}"

    # Execution ---------------------------------------------------------------
    def close(self, t, reason):
        from backtest.execution import charges, exit_fill
        q = self.quotes.get(t["_key"])
        if not q:
            return False
        price = exit_fill(t["action"], q["ltp"], q["bid"], q["ask"])
        if price is None:
            return False
        exit_ch = charges(price, t["qty"], is_buy=False) * self.charge_mult
        gross = (price - t["entryPrice"]) * t["qty"]
        t.update(status="CLOSED", exitPrice=price, exitReason=reason, exitTimestamp=self._stamp(),
                 grossPnl=gross, netPnl=gross - t["_entry_charges"] - exit_ch, _exit_charges=exit_ch,
                 _exit_minute=self.minute)
        return True

    def try_fills(self):
        from backtest.execution import charges, entry_fill
        still = []
        for p in self.pending:
            idea = p["idea"]
            key = (idea["underlying"], str(idea["expiry"]), float(idea["strike"]), idea["option_type"])
            if ist_minute(self.minute * 60_000) >= FLATTEN_MIN:
                self.missed.append({"idea": idea, "reason": "session_end"})
                continue
            if self.minute < p["minute"] + self.fill_delay:
                still.append(p)
                continue
            q = self.quotes.get(key)
            fill = (entry_fill("BUY", q["ltp"], q["bid"], q["ask"])
                    if q and q["minute"] == self.minute == p["minute"] + self.fill_delay else None)
            if fill is not None and fill <= idea["max_entry"] and not self.halted:
                lot = self.lot_sizes.get(idea["underlying"], 65)
                qty = max(1, int(idea.get("size_multiplier") or 1)) * lot
                ech = charges(fill, qty, is_buy=True) * self.charge_mult
                self.trades.append({
                    "id": self.next_id(), "contractSymbol": f'{idea["underlying"]} {idea["expiry"]} {idea["strike"]} {idea["option_type"]}',
                    "underlying": idea["underlying"], "expiry": str(idea["expiry"]), "strike": idea["strike"],
                    "side": idea["option_type"], "action": "BUY", "qty": qty, "entryPrice": fill,
                    "capitalDeployed": fill * qty, "status": "OPEN", "timestamp": self._stamp(),
                    "exitTimestamp": None, "netPnl": None, "notes": "[AUTO-TRADE]",
                    "_key": key, "_idea": idea, "_entry_charges": ech, "_entry_minute": self.minute,
                    "_publish_minute": p["minute"],
                })
            else:
                self.missed.append({"idea": idea, "reason": "halted" if self.halted else ("no_quote" if fill is None else "limit_not_reached")})
        self.pending = still

    def auto_trader_exits(self):
        """Fixed stop, second target and the 15:20 square-off, as web/server/services/autoTrader.js."""
        flatten = ist_minute(self.minute * 60_000) >= FLATTEN_MIN
        if flatten:
            self.pending = []
        for t in self.trades:
            if t["status"] != "OPEN":
                continue
            q = self.quotes.get(t["_key"])
            if not q or not q["ltp"] > 0:
                continue
            idea = t["_idea"]
            if flatten:
                self.close(t, "SESSION_END_FLATTEN (15:20 IST)")
            elif q["ltp"] <= idea["stop"]:
                self.close(t, "Hit Trailing Stop")
            elif idea.get("target2") and q["ltp"] >= idea["target2"]:
                self.close(t, "Hit Target 2")

    def daily_breaker(self):
        realized = sum(t["netPnl"] for t in self.trades if t["status"] == "CLOSED")
        unrealized = 0.0
        for t in self.trades:
            if t["status"] == "OPEN":
                q = self.quotes.get(t["_key"])
                if q:
                    unrealized += (q["ltp"] - t["entryPrice"]) * t["qty"] - t["_entry_charges"]
        if realized + unrealized <= self.max_loss and not self.halted:
            self.halted = True
            self.pending = []
            for t in self.trades:
                if t["status"] == "OPEN":
                    self.close(t, "Daily Max Loss Breaker")

    # Day loop ----------------------------------------------------------------
    def run(self):
        r = self.r
        from core import clock
        by_minute = {m: g for (m,), g in self.cands.partition_by("_minute", as_dict=True).items()} if self.cands.height else {}
        rows_by_minute = {m: g for (m,), g in self.df.partition_by("minute", as_dict=True).items()}
        minutes = sorted(rows_by_minute)
        for m in minutes:
            self.minute = m
            clock.set_ms((m + 1) * 60_000 - 1)
            for row in rows_by_minute[m].iter_rows(named=True):
                if row["strike"] > 0:
                    self.quotes[(row["underlying"], row["expiry"], float(row["strike"]), row["option_type"])] = row
            snap = self.regimes.get(str(m))
            if snap:
                r.current_regimes = dict(snap["regimes"])
                r.latest_spot_directions = dict(snap["spot_dir"])
            self.try_fills()
            self.auto_trader_exits()
            self.daily_breaker()
            if self.halted:
                continue
            win = self.df.filter((pl.col("minute") > m - WINDOW_MIN) & (pl.col("minute") <= m)).drop("minute")
            r._live_df_raw = win
            df_conf = by_minute.get(m)
            if r.all_signals:
                r.update_signal_lifecycle(win, df_conf if df_conf is not None else pl.DataFrame())
            if df_conf is None or df_conf.is_empty() or ist_minute(m * 60_000) >= FLATTEN_MIN:
                continue
            df_pub = df_conf.filter(
                pl.col("confidence").is_not_nan() & pl.col("confidence").is_not_null()
                & (pl.col("confidence") >= r.PUBLISH_THRESHOLD)
            )
            if not df_pub.is_empty():
                r.select_and_publish(df_pub.drop("_minute"), win)
        clock.clear()
        return self


def apply_settings(runner, overrides):
    for key, value in (overrides or {}).items():
        name = key.upper()
        if not hasattr(runner, name):
            raise KeyError(f"Unknown setting: {key}")
        setattr(runner, name, set(value) if isinstance(getattr(runner, name), set) else value)


def _install_hooks(runner, sim_ref):
    noop = lambda *a, **k: None
    runner.httpx = types.SimpleNamespace(get=lambda *a, **k: sim_ref[0].http_get(*a, **k),
                                         post=lambda *a, **k: sim_ref[0].http_post(*a, **k))
    runner.publish_signal = lambda idea: sim_ref[0].on_publish(idea)
    for name in ("print_trade_banner", "save_published_contracts", "rewrite_live_csv", "print_status_dashboard",
                 "archive_signal", "send_telegram_alert", "send_telegram_message"):
        setattr(runner, name, noop)

    def det_uuid():
        sim = sim_ref[0]
        sim._uid = getattr(sim, "_uid", 0) + 1
        return f"{sim.day}-sig-{sim._uid:04d}"

    runner.uuid = types.SimpleNamespace(uuid4=det_uuid)


_WORKER = {}


def _worker_engine():
    """Load the engine once per process; Numba compilation and imports are the slow part."""
    if "runner" not in _WORKER:
        runner = load_engine()
        _WORKER["defaults"] = {k: getattr(runner, k.upper()) for k in (runner.STRATEGY_CONFIG or {})}
        _WORKER["sim_ref"] = [None]
        _install_hooks(runner, _WORKER["sim_ref"])
        _WORKER["runner"] = runner
    return _WORKER["runner"]


STRESS_KEYS = {"fill_delay_min", "charge_mult", "drop_ticks", "slippage_pct"}


def simulate_day(day, overrides=None):
    """Replay one day with the given setting overrides. Returns (trade rows, missed rows).

    Keys in STRESS_KEYS change execution assumptions instead of engine settings."""
    runner = _worker_engine()
    from backtest import data, execution
    overrides = dict(overrides or {})
    stress = {k: overrides.pop(k) for k in list(overrides) if k in STRESS_KEYS}
    execution.SLIPPAGE_PCT = float(stress.get("slippage_pct", 0.001))
    apply_settings(runner, _WORKER["defaults"])
    apply_settings(runner, overrides)
    sig_path = SIGNAL_DIR / f"{day}.parquet"
    if not sig_path.exists():
        raise FileNotFoundError(f"No stage-1 signals for {day}; run: python -m backtest.engine signals {day}")
    reset_day_state(runner)
    sim = DaySimulator(runner, day, data.load_day(day), pl.read_parquet(sig_path),
                       json.loads((SIGNAL_DIR / f"{day}.regimes.json").read_text()),
                       runner.LOT_SIZE, runner.get_dynamic_max_loss(), stress)
    _WORKER["sim_ref"][0] = sim
    sim.run()
    trades, missed = [], []
    for t in sim.trades:
        if t["status"] == "OPEN":  # data ended before 15:20
            sim.close(t, "End of data")
        idea = t["_idea"]
        trades.append({
            "day": day, "id": t["id"], "signal_id": idea["signal_id"], "underlying": t["underlying"],
            "expiry": t["expiry"], "strike": float(t["strike"]), "option_type": t["side"],
            "strategy": idea.get("strategy", ""), "regime": idea.get("regime", ""),
            "confidence": float(idea.get("confidence", 0)), "lots": t["qty"] // runner.LOT_SIZE.get(t["underlying"], 65),
            "qty": t["qty"], "publish_minute": t["_publish_minute"], "entry_minute": t["_entry_minute"],
            "exit_minute": t.get("_exit_minute"), "entry_ist": ist_minute(t["_entry_minute"] * 60_000),
            "entry_price": t["entryPrice"], "exit_price": t.get("exitPrice"), "stop": float(idea["stop"]),
            "target2": float(idea.get("target2") or 0), "exit_reason": t.get("exitReason"),
            "gross_pnl": t.get("grossPnl"), "charges": t["_entry_charges"] + t.get("_exit_charges", 0.0),
            "net_pnl": t.get("netPnl"), "features": json.dumps(idea.get("_features", {}), sort_keys=True),
        })
    for mrow in sim.missed:
        idea = mrow["idea"]
        missed.append({"day": day, "signal_id": idea["signal_id"], "underlying": idea["underlying"],
                       "strike": float(idea["strike"]), "option_type": idea["option_type"],
                       "strategy": idea.get("strategy", ""), "confidence": float(idea.get("confidence", 0)),
                       "reason": mrow["reason"]})
    return trades, missed


def _task(args):
    tag, day, overrides = args
    trades, missed = simulate_day(day, overrides)
    return tag, day, trades, missed


def simulate_many(configs, days, workers=None):
    """Run every (config, day) pair across worker processes.

    `configs` maps a tag to an overrides dict. Returns {tag: (trades DataFrame, missed DataFrame)},
    with days in order, so results are identical however the work is split."""
    workers = workers or max(1, min(8, (os.cpu_count() or 2) - 1))
    jobs = [(tag, day, ov) for tag, ov in configs.items() for day in days]
    out = {tag: {} for tag in configs}
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for tag, day, trades, missed in pool.map(_task, jobs, chunksize=1):
            out[tag][day] = (trades, missed)
    result = {}
    for tag, per_day in out.items():
        trades = [t for d in days for t in per_day[d][0]]
        missed = [m for d in days for m in per_day[d][1]]
        result[tag] = (pl.DataFrame(trades, infer_schema_length=None), pl.DataFrame(missed, infer_schema_length=None))
    return result


def simulate(days, overrides=None, workers=None):
    """Replay `days` with one set of overrides. Returns (trades, missed) DataFrames."""
    return simulate_many({"run": overrides or {}}, days, workers)["run"]


def config_hash(overrides):
    runner = load_engine()
    settings = {k: getattr(runner, k.upper()) for k in (runner.STRATEGY_CONFIG or {})}
    settings.update({k: v for k, v in (overrides or {}).items()})
    blob = json.dumps({k: sorted(v) if isinstance(v, set) else v for k, v in settings.items()}, sort_keys=True, default=str)
    return hashlib.sha256(blob.encode()).hexdigest()[:12], settings


if __name__ == "__main__":
    from backtest import data as _data
    cmd, *rest = sys.argv[1:] or ["help"]
    days = [a for a in rest if a[:2] == "20"] or _data.recorded_days()
    if cmd == "signals":
        generate_signals(days, force="--force" in rest)
    elif cmd == "run":
        tr, ms = simulate(days)
        print(tr.select(["day", "underlying", "strike", "option_type", "strategy", "entry_price", "exit_price", "exit_reason", "net_pnl"]) if tr.height else "no trades")
    else:
        print(__doc__)
