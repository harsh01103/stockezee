# Model card: Stockezee options engine

*Backtest run `20261113_031405`, 13 Nov 2026. Reproduce it with the commands in `OPTIONS/backtest/README.md`.*

## Summary

| | |
|---|---|
| **What it is** | Rule-based intraday engine for NIFTY and BANKNIFTY weekly options. It buys calls or puts on momentum breakouts and, on expiry afternoons, on short-covering squeezes. |
| **Status** | Paper trading only. **Not fit for real money**: on recorded data it loses money after costs. |
| **Data** | 38 recorded trading days (23 Jun–18 Aug 2026, 12–13 Oct 2026): real index ticks and the option chain (ATM ±7 strikes) from the Upstox feed. |
| **Evaluation** | The real engine code replayed minute by minute on the market clock, with the live auto-trader's fill, stop, square-off and charge rules. Settings were chosen by walk-forward, and the last 5 days were held out and scored once. |
| **Change adopted** | Mean Reversion switched off (`OPTIONS/config/strategy.yaml`). |

## Results

All figures are in rupees after brokerage, exchange fees, STT, SEBI fee, stamp duty and GST.

### Research period (33 days)

| Settings | Trades | Net P&L | Win rate | Profit factor | Avg per trade | 95% range of avg daily P&L |
|---|---|---|---|---|---|---|
| Before (all strategies) | 82 | **−21,469** | 26% | 0.40 | −262 | −1,084 to −115 |
| Now (Mean Reversion off) | 41 | **−6,597** | 27% | 0.62 | −161 | −594 to +290 |

- **Before:** the 95% range is entirely below zero, so the loss is not bad luck.
- **Now:** the range includes zero. The result is still negative, and an edge has not been shown.

### Walk-forward out of sample (15 test days)

Settings were chosen on 15 earlier days and scored only on the next 5 unseen days.

| Test window | Before | Mean Reversion off |
|---|---|---|
| 15–21 Jul | +3,135 | +3,217 |
| 22–28 Jul | −3,193 | −875 |
| 29 Jul–4 Aug | −6,879 | −2,701 |

The full 72-combination search (threshold, strategies, index, stop width) also beat "Before" out of sample (−4,692 against −6,937). However, it picked different index and stop settings in different windows, so only the switch it picked every time, Mean Reversion off, was adopted.

### Holdout (last 5 recorded days, scored once)

| Settings | Trades | Net P&L |
|---|---|---|
| Before | 7 | −731 |
| Mean Reversion off | 2 | +1,485 |

**Two trades prove nothing.** They are reported only because the holdout must be reported.

### Stress tests

These use the fully tuned settings on the research days. They are loss-making in every case.

| Test | Net P&L |
|---|---|
| Normal | −1,679 |
| Costs +50% | −2,863 |
| Slippage doubled | −2,507 |
| Fills one minute later | −5,190 |
| 10% of ticks missing | −2,373 |

**Monte Carlo:** reshuffling the trade order 5,000 times gives a median maximum drawdown of −5,508 and a 1-in-20 worst case of −7,760.

## What the backtest found

1. **Confidence is inverted.** On unseen days, higher confidence meant *worse* trades: the AUC was 0.38, where 0.5 would be no better than chance.

   | Confidence | Trades | Average net P&L |
   |---|---|---|
   | 0.70–0.75 | 6 | +880 |
   | 0.80–0.85 | 42 | −366 |
   | ≥ 0.85 | 12 | −479 |

   A likely cause is that the highest scores come from moves that are already stretched, so the engine chases them. This is the most important thing to fix.
2. **The fixed stop does the damage.** Exits at the auto-trader's fixed stop (labelled "Hit Trailing Stop") lost 20,939 over 22 trades, an average of −952. The engine's own breakeven and trailing exits made +5,757 over 30 trades.
3. **Many signals never fill.** 133 signals never filled, because the limit price (bid plus 25% of the spread) was not reached within the next minute.
4. **Losses cluster early.** Most losses came between 09:00 and 12:00. The 14:00 hour was roughly flat.
5. **The ML filter result is promising but unproven.** A gradient-boosting filter trained only on earlier days cut out-of-sample losses from −13,714 to −8,367 (2 of 3 windows). But it learned from just 40–68 trades, most of them Mean Reversion, which is now off. **It is not used live.** Re-test it with several hundred trades (`python -m backtest.ml_filter <run_dir> <trades.csv>`).

## Learned score training (13 Nov 2026, `python -m backtest.learn`)

A gradient-boosting model was trained on all 9,085 engine candidates (8,711 with outcomes). Each was labelled with its real net return: buy at the next minute's ask, exit at the bid after 20 minutes or at a 6% stop, with all charges. Every score came from a model trained only on earlier days.

| Measure (unseen days) | Old confidence | Learned score |
|---|---|---|
| Rank correlation with net return | 0.09 | 0.20 |
| Best 20% of candidates, average net per lot | −₹116 | −₹119 |
| Best 10% of candidates, average net per lot | n/a | −₹88 (holdout: −₹261) |

The learned score ranks candidates better, but **no score bucket is profitable**, so it is **not adopted** as a live gate. The model file is kept at `OPTIONS/backtest/ml/model.joblib` for research only.

**Why:** the signals carry no directional information, before any costs.

| Horizon | Index moved in the signal's direction | Option mid-price change per lot |
|---|---|---|
| 5 min | 50.1% of the time | −₹2 |
| 20 min | 48.9% | −₹76 |
| 60 min | 50.6% | −₹303 (t = −5.0 across days) |

Direction is a coin flip, so a bought option loses its time value plus about ₹78 of spread and ₹60–100 of charges per lot. No filter, threshold or stop setting can fix this; the entry signals themselves have to change.

## Premium-selling study (13 Nov 2026, `python -m backtest.premium`)

Intraday iron flies and iron condors on the nearest expiry, exited by 15:15, with bid/ask fills and charges on all four legs. 576 settings were tested on 33 research days.

| Measure | Result |
|---|---|
| Settings profitable on research days | 24% |
| Median setting, average per trade | −₹208 per lot |
| NIFTY, all settings pooled | +₹39 per trade (t = 1.7, not significant) |
| BANKNIFTY, all settings pooled | −₹462 per trade (t = −25.7) |
| Walk-forward on unseen days | 14 trades, +₹961 in total (t = 0.28) |
| Holdout | 1 trade, +₹79 |

**Not adopted.** The unseen-day result is too small to tell from zero, and BANKNIFTY loses heavily to four-leg spreads and charges. The best-looking settings (NIFTY expiry days, 10:30 entry) rest on 5 trades.

## Longer-holding study (13 Nov 2026, `python -m backtest.swing`)

**Engine signals held longer:** no better. The index moved the signal's way 44.1% of the time by the close and 48.8% by the next day's close.

**NIFTY iron condors held to expiry** (opened 10:30, settled at intrinsic value, entry at bid/ask with charges): 23 of 28 settings were profitable on the recorded period.

| Setting | Trades | Winning trades | Average per lot | Worst trade |
|---|---|---|---|---|
| Opened 1–3 days before expiry, short strikes 200 points out, 50-point wings | 5 | 5 | +₹609 | +₹332 |
| Same, 100-point wings | 5 | 5 | +₹1,076 | +₹589 |
| Same, 150-point wings | 5 | 5 | +₹1,377 | +₹741 |
| Opened 4–7 days before expiry (any strikes) | 16 | 8 | −₹198 to +₹159 | −₹4,293 |

**Not proven.** The best setting has 5 trades, one per expiry. With 50-point wings a losing trade costs about ₹2,640 against a ₹609 average win, so the strategy must win about 81% of the time to break even; 5 wins out of 5 happens 35% of the time even at exactly break-even. It is the only candidate found so far worth a forward paper test.

## High-win-rate search (13 Nov 2026, `python -m backtest.highwin` and the expiry-week grid)

Target: at least 70% winning trades after costs. All figures are per lot after bid/ask fills and charges.

| Family (NIFTY iron condors) | Settings tested | With ≥ 70% wins | Of those, profitable | Trades per setting |
|---|---|---|---|---|
| Intraday, closed by 15:15 | 576 | 0 (best 50%) | 0 | 10–29 |
| Opened the day before expiry, settled at expiry | 77 | 75 | 74 | up to 6 |
| Opened on expiry day, settled at expiry | 77 | 45 | 37 | up to 8 |

Candidates (the first is in `OPTIONS/config/expiry_condor.yaml`):

| Candidate | Trades | Winners | Average | Worst | Loss if the index finishes beyond a wing |
|---|---|---|---|---|---|
| Expiry day, 10:30, short strikes 150 points out, 100-point wings | 7 | 7 | +₹383 | +₹136 | about −₹6,100 |
| Same, 150-point wings | 7 | 7 | +₹464 | +₹181 | about −₹9,300 |
| Day before expiry, 13:00, short strikes 100 points out, 100-point wings | 6 | 5 | +₹1,316 | −₹3,692 | about −₹5,200 |

**Paper forward test (built 13 Nov 2026).** The first candidate now runs inside the engine as `OPTIONS/strategies/expiry_condor.py`, with settings in `OPTIONS/config/expiry_condor.yaml`. On NIFTY expiry days it opens at 10:30 and settles from 15:29, writing to its own ledger, `OPTIONS/reports/expiry_condor_ledger.json`. No broker orders are placed. Replaying the recorded expiry days through this module reproduced the backtest exactly (7 trades, 7 winners, +₹2,683).

**Risk and profit changes (13 Nov 2026, `OPTIONS/backtest/condor_risk.py`, results in `backtest/results/condor_risk_20261113_122636/`).** 250 expiry-day settings were tested on the same 7 NIFTY expiry days (entry time, short-strike distance, wing width, index stop). Two changes were kept:

- **Index stop.** All four legs are closed at bid/ask once the index is 25 points beyond a short strike. It did not trigger on the 7 days, so the recorded results are unchanged. When the same stop triggered on closer strikes, the loss was ₹1,900 to ₹2,850, against ₹6,100 to ₹9,300 if the wing is breached with no stop. A gap through the strikes or missing quotes can still produce the larger loss.
- **Second variant, `wide_plus`.** Same short strikes, wings 150 points out instead of 100.

| Variant (10:30 entry, shorts 150 points out) | Wings | Wins | Avg net per lot | Worst day | Loss if wing breached, no stop |
|---|---|---|---|---|---|
| `wide` | 100 points | 7 of 7 | +₹383 | +₹136 | ₹6,117 |
| `wide_plus` | 150 points | 7 of 7 | +₹464 | +₹181 | ₹9,286 |

Rejected: a stop at the short strike itself (cut `wide` to +₹163 a day by closing 4 Aug at −₹1,261, a day that settled at +₹285); short strikes 100 points out (+₹490 a day on 7 days, but +₹74 over 8 days once 13 Oct is included, stopped on 3 of 8); entries after 11:00 (almost no setting profitable). Seven days cannot separate these settings reliably; both variants run in the paper forward test.


**What this does and does not show.** The win-rate target is met on the recorded data, and across most neighbouring settings, not just one. But every setting shares the same 7–8 expiry days, and no recorded day had a move large enough to hit a wing on the first two candidates. One such day costs 13 to 20 average wins, so the win rate needed to break even is about 94–95%. Seven trades cannot show that.

## Strategy lab (13 Nov 2026, `python -m backtest.lab`)

Results in `OPTIONS/backtest/results/lab_20261113_134406/`. 16,464 settings were run on 35 recorded days (3 days had too little index data), on NIFTY and BANKNIFTY, with fills at bid/ask plus slippage and all charges. Every trade had a stop. Results are in R: net profit divided by the planned stop loss.

- **Signals:** momentum, fading momentum, opening-range breakout and its fade, open-interest flow, quote pressure (trades printing near the ask in calls versus puts), call-versus-put volume, combinations of these, fixed-time entries, opening gap and its fade.
- **Structures:** long option (at, in and out of the money), debit spread, credit spread, long straddle, long strangle, iron fly, iron condor.
- **Exits:** stop at 25% or 50% of the amount at risk; target at 1, 2 or 3 times the stop, or none; time limit of 30, 90 or 360 minutes; always out by 15:15.
- **Order book:** the recordings hold best bid and ask prices only, with no sizes or depth. Depth-based factors could not be tested.

| Measure | Result |
|---|---|
| Median setting, earlier 23 days | −0.13 R per trade |
| Median setting, later 15 days | −0.11 R per trade |
| Settings positive in both periods | 5.6% |
| Best 50 settings on the earlier days | +0.62 R there, **−0.12 R** on the later days |
| Signal families negative on average | 15 of 16 |

The only family that was not negative was following the opening gap (+0.08 R across all its settings, day-level t = 0.8, not significant). One setting of it stood out on NIFTY and is in the paper forward test:

**Opening-gap follow (`OPTIONS/strategies/gap_follow.py`, settings in `OPTIONS/config/gap_follow.yaml`).** When NIFTY opens at least 0.2% from the previous close, buy the option two strikes in the money in the gap's direction at 09:20; stop at −25% of the option price, target at +25%, out by 15:15. Replaying the recorded days through the live module:

| Trades closed | Winners | Avg net per lot | Worst | Best | Avg R |
|---|---|---|---|---|---|
| 15 | 13 | +₹1,810 | −₹5,201 | +₹4,716 | +0.72 |

- The result held when entry was delayed to 09:21–09:25 and when only quotes printed in the entry minute were used. It faded for entries after 09:30.
- The same rule on BANKNIFTY won 7 of 10 at about +0.3 R, which is not distinguishable from chance.
- This setting was picked after looking at thousands. With 15 trades, most of the measured edge should be expected to shrink or vanish in the forward test.
- The stop is checked on recorded quotes each engine cycle. On 15 Jul the option gapped through the stop and the loss was 1.6 times the planned amount.
- The engine must be running at the previous close and from 09:15, or there is no trade that day.

No setting tested supports a claim of 10–15% a month. The forward-test ledger is `OPTIONS/reports/gap_follow_ledger.json`.

### Second batch (13 Nov 2026, results in `OPTIONS/backtest/results/lab_20261113_140146/`)

The lab was widened to 32,448 settings across 30 signal families. Added: previous-session direction, put-call open-interest ratio, max pain on expiry days, NIFTY against BANKNIFTY since the open, change in the futures premium implied by calls and puts, the last hour, the index crossing its session average, more gap sizes, a gap confirmed by the first five minutes, and a butterfly structure.

| Measure | Result |
|---|---|
| Median setting, earlier days | −0.15 R per trade |
| Median setting, later days | −0.15 R per trade |
| Settings positive in both periods | 5.3% |
| Best 50 settings on the earlier days | +0.62 R there, −0.12 R on the later days |
| Families negative on average (butterfly excluded) | 28 of 30 |

- Nothing new survived. The two families not negative were both the opening gap (+0.07 R and +0.04 R, neither significant).
- Butterflies lost 2.5 R per trade: four orders' costs against a small debit.
- Max pain never produced a trade: on recorded expiry days the index was within 0.2% of that strike at the test times.
- More searching on these 35 days adds chance winners, not evidence. The next evidence comes from the forward-test ledgers and from days recorded with the full order book.

## Order-book recording (from the next recorder start after 13 Nov 2026)

The Upstox full feed was already delivering five levels of depth; the decoder kept only the best bid, best ask and one imbalance number. The recorder now stores, on every option tick:

| Field | Columns |
|---|---|
| Five levels of the book, price and quantity each side | `bid_p1..5`, `bid_q1..5`, `ask_p1..5`, `ask_q1..5`, `depth_levels` |
| Whole-book totals | `tbq`, `tsq` |
| Trade detail | `ltq` (last traded quantity), `atp` (day's average traded price) |
| Exchange implied volatility and greeks | `iv`, `delta`, `gamma`, `theta`, `vega` |

- Code: `OPTIONS/market/schema.py`, `OPTIONS/market/decoder.py`; test `OPTIONS/tests/test_decoder_depth.py`. Checked against 13 Nov's archived feed messages: 3,344 option ticks, every field filled, no decode failures.
- The engine's live stream is unchanged; the new fields go to the Parquet files only. `backtest/data.py` carries them into the minute cache (empty for earlier days).
- Raw feed messages in `OPTIONS/data/events/` are now kept for 365 days instead of 7 (about 40 MB a day; `RAW_EVENT_RETENTION_DAYS` changes it), so any day can be re-decoded later.
- Thirty levels of depth need the Upstox Plus feed: set `UPSTOX_FEED_MODE=full_d30` if the account has it. Not enabled, not tested.
- Depth-based factors (book imbalance by level, queue size at the touch, trade-size flow) can be tested once about 20 sessions are recorded with these fields.

## Long-history checks on public data (13 Nov 2026)

Data: NIFTY 50, NIFTY Bank and India VIX daily bars from 2007-08 to 13 Nov 2026 (about 4,700 sessions) and 5-minute bars for the last 60 sessions, from Yahoo Finance (`python -m research.public_data`, saved in `OPTIONS/data/public/`). Studies: `python -m research.longrun` and `python -m research.overnight`; results in `OPTIONS/backtest/results/longrun_20261113_145709/` and `overnight_20261113_145944/`. Index trades carry 0.03-0.04% cost per round trip; overnight holds also carry 6.5% a year.

**The two paper strategies did not pass.**

| Check | Result |
|---|---|
| Gap follow, 33 fresh gap days (20 Aug - 11 Nov 2026, 5-minute bars, index move standing in for the option) | target first 17, stop first 15, neither 1 |
| Same index stand-in on our recorded days | target 13, stop 2 (matches the option replay, so the stand-in is sound) |
| Gap of 0.2% or more, 2,519 days since 2008: index ends the day the gap's way | 49-50% |
| Condor: Tuesdays in the last 60 sessions, index 150+ points from its 10:30 level at the close | 4 of 11 (0 of 7 on our recorded days) |
| Condor: open-to-close move beyond the short strikes, 1,227 days with VIX like the recorded period | 27%; beyond the wings 9% |

The gap result on the recorded days was a lucky stretch. The condor's 7 wins in 7 came from an unusually quiet set of expiry days. Both stay in the paper test; neither should be expected to make money.

**Other families (ideas from Natenberg, Sinclair, Hull, Chan and the machine-learning literature).**

| Family | Result |
|---|---|
| Volatility premium | VIX was above the volatility that followed on 79% of days, by 2.9 points on average |
| Weekly iron condor priced at VIX, shorts 1 standard deviation out, stop at the short strike | 2008-2017: -1.1% of risk capital per trade; 2018-2026: +4.6%. Drawdowns of 4-10 times the capital at risk on one trade. Model prices with no skew; not consistent across periods |
| Trend following, 20 to 250 days, and moving-average crosses | None beat holding the index in both halves |
| Short-term reversal (2, 3, 5 days), RSI(2) | Lost in both halves |
| Day of week, turn of month | Turn of month +7 to +11% a year unlevered; weekdays inconsistent |
| Gradient-boosting direction model, 2014-2026, each year predicted from earlier years only | 52.9% correct against 53.8% of days being up; -2% a year after costs |
| Intraday only (open to close) | -18% to -20% a year |
| Overnight only (close to next open) | +7.3% a year net since 2008 (t = 3.4), but +0.4% a year in 2023-2026 |

**Overnight after an up day** is the one effect that was positive in every period:

| Period (NIFTY) | Nights | Net per night | Nights up | t |
|---|---|---|---|---|
| 2011-2017 | 774 | +0.10% | 63% | 4.9 |
| 2018-2022 | 595 | +0.12% | 67% | 3.7 |
| 2023-2024 | 230 | +0.07% | 61% | 3.4 |
| 2025-2026 | 222 | +0.06% | 54% | 1.4 |

- About 118 nights a year, so roughly 7-13% a year on the index value held, before leverage: 0.6-1% a month.
- Worst single night: -9.2% (March 2020). No stop is possible while the market is shut.
- The filter was chosen from eight after looking, and the effect has weakened in each period.
- NIFTY Bank: similar until 2024, zero in 2025-2026.

**Third paper strategy: `OPTIONS/strategies/overnight_up.py`** (settings in `OPTIONS/config/overnight_up.yaml`, ledger `OPTIONS/reports/overnight_up_ledger.json`). If NIFTY is above its opening price at 15:24, buy the call two strikes in the money on the next expiry after today; sell from 09:20 the next session. The loss cannot exceed the premium paid (about Rs 12,000 a lot). Replay on our recorded days: 6 trades, 4 winners, +Rs 1,424 average, worst -Rs 4,803. Six trades say nothing about whether the option version keeps the index edge after spreads and time decay.

**On 10-15% a month.** The best-supported effect found earns under 1% a month on the index value held. Reaching 10-15% would take 12 to 15 times leverage, at which one night like March 2020 loses more than the whole account. Nothing tested, on our recordings or on 18 years of public data, supports that target, and no model can guarantee a return.

## Overnight call with a capped loss, and arbitrage (13 Nov 2026)

Studies: `python -m research.overnight_calls` (results in `OPTIONS/backtest/results/overnight_calls_20261113_151721/`) and `python -m research.arbitrage` (`arbitrage_20261113_152937/`).

**Method.** On every NIFTY up day since 2011 (1,811 nights) a call on the next weekly expiry is bought at the close and sold at the next open. The call is priced with Black-Scholes at that day's India VIX, with costs of 0.6% of the premium plus 0.004% of the index per round trip. The premium paid each night is a fixed share of capital; that share is the most one night can lose.

| Call | Nights won | Months in profit | Avg return on premium per night | Nights losing over half the premium |
|---|---|---|---|---|
| At the money | 45% | 40% | -1.7% | 13% |
| 2 strikes in the money | 51% | 54% | +2.5% | 8% |
| 4 strikes in the money | 55% | 68% | +4.6% | 5% |
| 10 strikes in the money | 63% | 77% | +5.0% | 2% |

Monthly results by the share of capital put at risk each night (all of 2011-2026; last column 2025-2026 only):

| Call | At risk per night | Avg month | Months of 3% or more | Worst month | Largest drawdown | Avg month 2025-26 |
|---|---|---|---|---|---|---|
| 4 strikes in | 3% | 1.3% | 25% | -8.5% | -14% | 1.2% |
| 4 strikes in | 5% | 2.2% | 41% | -13.9% | -23% | 2.0% |
| 4 strikes in | 7% | 3.0% | 48% | -19.2% | -31% | 2.8% |
| 10 strikes in | 3% | 1.4% | 18% | -7.7% | -10% | 1.2% |
| 10 strikes in | 5% | 2.4% | 42% | -12.6% | -16% | 2.0% |
| 10 strikes in | 7% | 3.3% | 50% | -17.4% | -21% | 2.8% |
| 10 strikes in | 10% | 4.8% | 64% | -24.2% | -29% | 3.9% |

- An average of 3% a month came with a worst month near -17 to -19% and a drawdown of 21-31%. An average of 1.3-1.4% came with a worst month near -8%.
- Longest run of losing nights: 6 to 7.
- These are model prices, not recorded ones: no volatility skew, the same volatility at exit, and one cost allowance for all 15 years.

**Check against our recorded quotes (15 nights, all nights, not only up days).** Model and real returns on premium moved together (correlation 0.97). The model was the more pessimistic: by 2.2% of premium a night for the call 4 strikes in the money, 5.5% for 2 strikes. The real bid-ask spread at entry was 0.22% of the premium. The call 10 strikes in the money could not be checked: the recorder followed only 7 strikes either side of the money. It now follows 12 (`STRIKES_EACH_SIDE` in `OPTIONS/market/strike_selector.py`), from the next recorder start; the engine will see those extra strikes too.

**Paper strategy.** `OPTIONS/config/overnight_up.yaml` now uses the call 4 strikes in the money and records the return on premium for each trade.

**Box arbitrage on recorded quotes** (buy the cheap synthetic future at one strike, sell the dear one at another; all four quotes within 5 seconds):

| Index | Minutes checked | Minutes with a locked-in profit after costs | Average profit per lot | Typical best box |
|---|---|---|---|---|
| NIFTY | 12,118 | 168 (1.4%) | Rs 103 | -Rs 160 |
| BANKNIFTY | 12,060 | 138 (1.1%) | Rs 85 | -Rs 205 |

The largest cases all involve one strike in one minute, which is a stale quote and not a tradable price. Arbitrage at these sizes needs four simultaneous fills within seconds and exchange-level costs; it is not available to this system.

## Loss limits (13 Nov 2026)

`OPTIONS/strategies/risk.py`, settings in `OPTIONS/config/risk_limits.yaml`, tests in `OPTIONS/tests/test_risk_limits.py`. All three paper strategies apply them (`use_risk_limits: true` in each strategy's config).

| Limit | Setting | What it does |
|---|---|---|
| Per trade | 3% of capital | The trade is sized so the most it can lose stays inside the limit. If one lot would exceed it, the trade is skipped and logged as `SKIPPED` with the reason. |
| Per month | 6% of capital | Once the month's closed trades have lost this much across all strategies, no new trade opens until the next month. A trade is also never sized past what is left of the month's limit. |

- "The most it can lose" is the premium paid for the overnight call and the gap-follow option (not the stop, because a stop can be jumped), and the wing width less the credit for the condor.
- `capital` is set to Rs 6,00,000 as a placeholder. With less than about Rs 5,70,000 the overnight call (about Rs 17,000 a lot) no longer fits inside 3% and would be skipped.
- Trades already open are not closed by the monthly limit; it only blocks new ones.

Effect of a monthly stop on the modelled overnight strategy (2011-2026):

| Call | At risk per night | Monthly stop | Avg month | Months in profit | Worst month | Largest drawdown |
|---|---|---|---|---|---|---|
| 4 strikes in | 3% | none | 1.29% | 68% | -8.7% | -14.4% |
| 4 strikes in | 3% | 6% | 1.26% | 68% | -6.0% | -15.6% |
| 4 strikes in | 5% | 8% | 1.97% | 65% | -8.0% | -22.4% |
| 4 strikes in | 7% | 10% | 2.66% | 64% | -10.1% | -27.6% |
| 10 strikes in | 3% | 6% | 1.41% | 77% | -6.0% | -7.4% |
| 10 strikes in | 5% | 8% | 2.30% | 76% | -8.0% | -12.2% |
| 10 strikes in | 7% | 10% | 3.19% | 76% | -10.0% | -16.3% |

The monthly stop fixes the worst month at the limit and costs little of the average. It does not limit a run of losing months: the drawdown figures are across several months.

## Low-risk setting for 12-13% a year (13 Nov 2026, current)

Target: about 1% a month with the smallest loss. Overnight call after an up day, modelled on 2011-2026 with the monthly stop applied (`research/overnight_calls.py`).

| Call | At risk per night | Monthly stop | Per year | Months in profit | Worst month | Largest drawdown | Worst year | Per year 2025-26 |
|---|---|---|---|---|---|---|---|---|
| 4 strikes in | 2.5% | 5% | 12.9% | 68% | -5.0% | -13.2% | -1.4% | 12.0% |
| 8 strikes in | 2.0% | 4% | 12.2% | 77% | -4.0% | -6.5% | +2.5% | 10.6% |
| 10 strikes in | 2.0% | 4% | 11.8% | 77% | -4.0% | -5.0% | +5.7% | 9.7% |
| **10 strikes in** | **2.5%** | **5%** | **14.9%** | **77%** | **-5.0%** | **-6.2%** | **+7.0%** | **12.2%** |
| 15 strikes in | 2.5% | 5% | 12.2% | 80% | -4.9% | -6.0% | +7.3% | 9.3% |
| 20 strikes in | 3.0% | 5% | 11.5% | 81% | -4.9% | -6.0% | +6.6% | 8.5% |

The row in bold is what the project now uses: it gives the target in the most recent period (12.2% a year in 2025-2026) as well as over the whole history, with no losing year in the model. Deeper calls win more often but earn less; shallower calls have twice the drawdown.

Settings applied:

- `OPTIONS/config/risk_limits.yaml`: 2.5% of capital per trade, 5% per month. Capital placeholder Rs 15,00,000, because one lot of this call costs about Rs 34,000 and needs about Rs 13,60,000 to fit inside 2.5%.
- `OPTIONS/config/overnight_up.yaml`: call 10 strikes in the money.
- Gap follow and condor: 1% of capital per trade (both failed their checks).
- If the call has no quote ten minutes after the exit time (a big move can push a deep strike outside the strikes being followed), it is closed at its intrinsic value less 0.5% and the ledger says so.

Not established: the call 10 strikes in the money has one recorded night of real quotes. Its real spread, and whether it can be bought at 15:24 at the modelled cost, will first be seen in the paper ledger. The figures above are model prices and the effect has weakened over time.

## Rs 5,00,000 with whole lots (13 Nov 2026, current setting)

Study: `python -m research.capital_fit` (results in `OPTIONS/backtest/results/capital_fit_20261113_201146/`). Everything in rupees at today's scale (NIFTY 25,000, lot 65), one lot, capital fixed at Rs 5,00,000, 2011-2026. Model prices (Black-Scholes at India VIX), with Rs 140 of costs per leg per round trip.

**Holding period.** Entered at the close after an up day, one lot of a call spread (buy 4 strikes in, sell 4 out), 3% monthly stop:

| Held until | Per year | Months in profit | Largest drawdown | Losing years of 16 |
|---|---|---|---|---|
| Next open | 22.3% | 80% | -9.5% | 1 |
| Next close | 7.2% | 51% | -24.1% | 6 |
| 3 sessions later | 8.6% | 55% | -30.9% | 4 |
| 5 sessions later | 4.2% | 55% | -32.2% | 7 |

Only the close-to-open hold carries the effect. The same held for every structure tested.

**Other approaches.**

| Approach | Per year | Largest drawdown | Note |
|---|---|---|---|
| Hold an index fund, 2008-2026 | 12.0% | -38.3% | no leverage |
| Index fund above its 50-day average, liquid fund otherwise | 10.9% | -14.4% | 9.2% with high costs |
| Index fund above its 200-day average, liquid fund otherwise | 7.9% | -18.3% | |
| Index fund around the turn of the month, liquid fund otherwise | 12.1% | -16.1% | 9.4% with high costs |
| Weekly put credit spread in an uptrend, one lot, stop at the short strike | 2.2% | -16.5% | 85% of trades won, 5 losing years |
| Single call 10 strikes in the money, one lot, overnight | fits only at 6.8% of capital a night | | too large for this capital |

**Chosen: overnight call spread, hard monthly limit.** A trade opens only if its largest possible loss fits in what is left of the month's limit, so the month's loss from these trades cannot exceed the limit.

| Spread (buy in / sell out) | Monthly limit | Per year from the trades | With idle cash in a liquid fund at 6% | Worst month | Largest drawdown | Losing years | Per year 2025-26 (with liquid fund) |
|---|---|---|---|---|---|---|---|
| 2 / 2 | 3% | 9.5% | 15.5% | -2.5% | -5.8% | 0 | 3.1% (9.1%) |
| **3 / 3** | **3%** | **15.5%** | **21.5%** | **-2.9%** | **-5.6%** | **0** | **6.5% (12.5%)** |
| 3 / 3, costs doubled | 3% | 9.4% | 15.4% | -2.2% | -5.9% | 0 | 2.0% (8.0%) |
| 4 / 4 | 4% | 21.0% | 27.0% | -3.8% | -7.3% | 0 | 9.1% (15.1%) |

- The 3 / 3 spread costs about Rs 10,000 a night (2% of capital); that is the most one night can lose. About 100 nights a year, 64% of them won.
- By year, 3 / 3 from the trades alone: lowest +3.7% (2011), highest +29.7% (2020); +12.7% in 2025 and +5.2% in 2026 to November.
- The effect has weakened, so the 2025-26 column is the one to plan on: about 6.5% a year from the trades, 12.5% with the idle cash in a liquid fund.
- Check on our recorded quotes (15 nights, all nights): model and real results moved together (correlation 0.97); real costs were about Rs 175 a night (charges Rs 133, half the bid-ask spreads Rs 42) against Rs 280 assumed.
- Replay through the paper strategy on recorded days: 6 trades, 4 won, +Rs 1,159 average, worst -Rs 2,711.

**Applied.**

- `OPTIONS/config/risk_limits.yaml`: capital Rs 5,00,000; 2.5% per trade; 3% per month, hard.
- `OPTIONS/config/overnight_up.yaml`: buy the call 3 strikes in, sell the call 3 strikes out, one lot. `OPTIONS/strategies/overnight_up.py` now handles the two legs. The stated largest loss includes charges both ways and a point to buy back the sold call.
- Gap follow and condor are limited to 1% of capital (Rs 5,000) a trade. Neither fits in that, so both are skipped and logged; both had failed their checks.
- The liquid-fund return is not something the project does; it is what cash outside the trading account can earn.

**Not negligible.** A month can lose up to 3% and the model's drawdown was 5.6%. A year below the liquid-fund rate is possible if the effect keeps fading. Nothing here has run live.

## Index trend model (14 Nov 2026, third paper model)

Study: `python -m research.etf_model` (results in `OPTIONS/backtest/results/etf_model_20261114_020143/`). Money is in a NIFTY 50 ETF while NIFTY closes above a rule's threshold, otherwise in a liquid ETF. No leverage. Each switch costs 0.08% of the amount (stress case 0.25%); the index ETF earns the index plus 1.2% dividends less 0.05% expense; the liquid ETF earns each year's approximate liquid-fund return less 0.25%. Tax not deducted.

Thirteen rules were ranked on 2008-2017 and the best checked unchanged on 2018-2026:

| Rule | 2008-17 per year | 2018-26 per year | 2023-26 per year | Largest drawdown 2008-26 | Losing years of 19 |
|---|---|---|---|---|---|
| Hold the index throughout | 6.9% | 11.9% | 10.5% | -59.5% | 4 |
| **Above 100-day average (chosen)** | **13.3%** | **10.5%** | **8.3%** | **-14.5%** | **4** |
| Above 50-day average | 9.3% | 10.8% | 9.1% | -29.3% | 5 |
| Above 200-day average | 10.8% | 7.6% | 7.2% | -19.0% | 7 |
| Turn of the month or above 50-day | 11.4% | 13.3% | 12.5% | -37.5% | 4 |
| Above 50-day with a 1% band, volatility-scaled to 12% | 9.0% | 9.2% | 7.0% | -15.2% | 5 |

Chosen rule over 2008-2026: 12.0% a year, average month 0.99%, 66% of months in profit, worst month -7.2%, about 5 switches a year. With 0.25% costs per switch, 2018-2026 gives 8.5% a year.

Built as `OPTIONS/strategies/index_trend.py` (settings `OPTIONS/config/index_trend.yaml`, ledger `OPTIONS/reports/index_trend_ledger.json`, tests `OPTIONS/tests/test_index_trend.py`). Its own paper account of Rs 5,00,000. On 13 Nov 2026's live index (25,139 against a 100-day average of 23,771) it would hold the NIFTY ETF.

The expiry condor and gap follow were turned off the same day: under the 1% per-trade limit one lot never fitted, so they only logged skips.

The dashboard ledger now has three sections (signal engine, overnight model, index trend model), each showing its net return after charges on its own capital.

## High-reward model (14 Nov 2026, fourth paper model)

Study: `python -m research.high_reward` (results in `OPTIONS/backtest/results/high_reward_20261114_022204/`). Rs 5,00,000, whole NIFTY lots, gains compounded. While NIFTY is above its 100-day average, exposure comes from futures, a bought monthly call, or a bought monthly call spread; options bought about 45 days out and rolled after 21 sessions. Black-Scholes at India VIX, all order charges and STT, half spreads of 2 points (options) and 1 point (futures).

| Variant (2008-2026) | Per year | Worst month | Largest drawdown | Losing years |
|---|---|---|---|---|
| Futures, 20% of account at risk to a 10% fall | 19.8% | -23.7% | -26.8% | 4 of 19 |
| Call 10 strikes in, 15% of account, 10% month stop | 16.9% | -14.7% | -24.1% | 3 of 19 |
| Call spread 4 in / 6 out, 15% of account | 14.5% | -13.8% | -32.2% | 3 of 19 |
| Call 4 strikes in, 20% of account | 16.6% | -18.9% | -44.7% | 3 of 19 |

No single variant reached 25-30% a year with a capped loss. Adding the overnight call spread (1 lot per Rs 5,00,000) to the call-10-in variant on the same account:

| Period | Per year | Average month | Worst month | Largest drawdown | Worst year |
|---|---|---|---|---|---|
| 2008-2026 | 33.4% | 2.63% | -14.8% | -16.6% | -8.6% (1 losing year of 19) |
| 2018-2026 | 39.7% | | | | |
| 2023-2026 | 29.9% | | | | |
| 2025-2026 | 16.1% | 1.32% | -3.9% | | |

Built as `OPTIONS/strategies/trend_calls.py` plus the overnight strategy on the model's own ledger (`OPTIONS/config/high_reward.yaml`, ledgers `OPTIONS/reports/high_reward_calls_ledger.json` and `high_reward_overnight_ledger.json`, tests `OPTIONS/tests/test_trend_calls.py`). The recorder now also follows the first monthly expiry at least 30 days away.

Income tax: the dashboard ledger now deducts estimated income tax per financial year on each model's net gain (`OPTIONS/config/tax.yaml`: F&O 31.2%, equity ETF 20.8% / 13%, liquid ETF 31.2%), and has four sections.

## Known approximations

- **Decision frequency:** one decision per minute; live makes them about once per second.
- **Fills:** an order fills only if the next minute's last quote is within the limit.
- **Stops and targets:** checked on minute-end prices, so moves inside a minute are missed.
- **VWAP:** the engine uses a 15-minute rolling VWAP and option volume, because the index has no volume. The backtest mirrors this.
- **Macro data:** no historical macro data exists, so macro gates are off in the backtest.
- **Sample size:** 38 days is a small sample. Proving a ₹100-per-trade edge needs about 700 trades.

## Fixes made during this work

- **Market clock:** every trading decision uses one clock, so replays use each tick's time.
- **Scrambled indicators:** EMA, VWAP and ADX were computed on shuffled rows. They are now in time order, and replays are identical.
- **Chart score:** the momentum "chart" component was a constant 50. It is now computed.
- **Premium floor:** BANKNIFTY's minimum premium had been ₹50 because of a name-matching bug. It is now ₹80.
- **Shared selection code:** the live loop's selection code is one function, `select_and_publish`, so the backtest and live code cannot drift apart.
- **Settings file:** tunable settings moved to `config/strategy.yaml`, and unknown keys stop the engine.

## Before any real-money use

0. **Find signals that predict direction.** Today's are right 50% of the time. Test each new idea first with `backtest/learn.py` (rank correlation and bucket table on unseen days) before any trade simulation.
1. **Fix the inverted confidence.** Redesign or recalibrate the score, then re-run stage 1 (`python -m backtest.engine signals --force`) and the study.
2. **Fix the fixed stop.** Make it smarter, or let the engine's trailing logic manage all exits, and re-test.
3. **Collect more data.** Record every session; the study gets more reliable with every day.
4. **Re-test the ML filter** once it has several hundred trades.
5. **Pass a frozen forward test.** Live paper results with frozen settings must meet a pass mark written in advance.
6. **Build broker order handling.** That means exchange-held stop orders, rejected and partial fills, reconciliation, and a SEBI algo-trading compliance check.
