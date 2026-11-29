# Backtest: replaying the real engine on recorded days

This folder replays `runner.py` (the live engine) over every recorded market day. The replay uses the market clock, the real selection code and the same execution rules as the paper auto-trader, so results describe what the live system would have done.

> `exits.py`, `fills.py`, `latency.py`, `replay.py` and `metrics.py` are older modules that decide outcomes with **random numbers**. Do not quote results from them. Use `engine.py` and `evaluate.py`.

## Pipeline

| Step | Command | Output |
|---|---|---|
| 1. Minute cache: last tick per contract per minute, 09:15–15:30 IST | `python -m backtest.data` | `cache/<day>.parquet` |
| 2. Stage 1: run the engine's pipeline every minute on the market clock (about 2 min per day, run in parallel) | `python -m backtest.engine signals [days] [--force]` | `signals/<day>.parquet`, `signals/<day>.regimes.json` |
| 3. Stage 2: select, fill, manage and exit trades with the live code and auto-trader rules | `python -m backtest.engine run [days]` | printed trades |
| 4. Full study: walk-forward tuning, holdout, calibration, stress tests, Monte Carlo | `python -m backtest.evaluate` | `results/<run_id>/report.json` and CSVs |

Run commands from `OPTIONS/`. Steps 1–2 must be re-run (`--force`) after changing anything the pipeline computes, such as features, regime logic, engines or scoring. Settings in `config/strategy.yaml` only affect stage 2, so they can be swept quickly.

## What is the same as live

- **Signals:** `runner.run_pipeline` produces them, with features, regime hysteresis, engines and confidence.
- **Selection:** `runner.select_and_publish`, `runner.is_executable` and `runner.build_trade_idea`.
- **Engine exits:** `runner.update_signal_lifecycle` handles breakeven, trailing and time exits, plus signal decay.
- **Auto-trader rules** (as `web/server/services/autoTrader.js`):
  - limit entry at ask plus slippage, which must be at or below the limit
  - lot count from `size_multiplier`
  - fixed stop and second target
  - 15:20 square-off and the daily loss breaker including open positions
- **Fills and charges:** `execution.py`, kept in step with `fillModel.js` and `ledgerService.js` by `tests/test_backtest_execution.py`.

## Approximations (shown in every report)

- **Decision frequency:** one decision per minute; live makes them about once per second.
- **Fills:** an order fills only if the next minute's last quote is within the limit.
- **Stops and targets:** checked on minute-end prices, so moves inside a minute are missed.
- **Macro data:** none is recorded historically, so macro gates are off.

## Rules for changing settings

1. Never tune on the holdout. The last 5 recorded days are scored once, at the end of a study.
2. A change is adopted only if it beats the current settings **out of sample**, both overall and in most walk-forward folds.
3. Check the stress-test section before trusting a result. If it only works with zero extra slippage, it does not work.
4. Record the run id from `results/` next to any setting you change in `config/strategy.yaml`.
