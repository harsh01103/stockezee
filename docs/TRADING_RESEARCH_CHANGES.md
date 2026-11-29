# Four trading models and research system

26 November 2026 · Engineering changes and paper-performance review

The NSE and BSE dashboard, feed coverage, valuation method and a worked Reliance example are described in the [live equity research guide](LIVE_EQUITY_RESEARCH.md). The PDF edition includes the guide as an appendix.

**Decision for client capital.** None of the four models demonstrated a 2% monthly floor or a 10% return in every complete year tested. Two daily-price studies exceeded 10% annualized over the full period, but both had losing months. The intraday strategy lost money after costs across the longer recorded sample. These findings do not support a minimum-return commitment. A consistent 2–3% monthly return would compound to 26.82–42.58% annually.

## What the four models earned in testing

The daily studies cover January 2018 through October 2026, with 106 full months and eight full calendar years. CAGR is the compound annual growth rate. The option studies use modelled prices. Returns include each study's cost assumptions and exclude client fees and income taxes.

| Paper model | Evidence | CAGR | Months ≥2% | Months ≥3% | Worst month | Full years ≥10% |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1. Intraday options | Recorded quotes, 38 discontinuous sessions, 125 fills | Insufficient coverage | — | — | — | — |
| 2. Overnight NIFTY call debit spread | Daily-price spread simulation, up to three lots | 16.79% | 29/106 | 15/106 | −3.90% | 6/8 |
| 3. NIFTY index trend | Daily index-price simulation, 100-day moving average | 9.56% | 31/106 | 19/106 | −6.97% | 3/8 |
| 4. High-reward calls and overnight spread | Monthly calls component only, with modelled prices and interest on idle cash | 19.00% | 37/106 | 33/106 | −11.15% | 5/8 |

**Intraday replay.** On ₹1,00,000 starting paper capital, the one-lot cap reduced the 38-session loss from ₹31,918 to ₹20,257. It also reduced profits in the middle ten sessions, as the table shows. Across the revised model's 125 fills, the engine classified 31 as choppy (+₹2,397) and 94 as trending (−₹22,654). There were no panic-regime fills in this sample. Doubling costs and slippage produced a ₹31,601 loss. These comparisons use stored historical candidates and recorded executable quotes.

| Chronological slice, 23 June–13 October 2026 | Fills | Earlier sizing | One-lot cap |
| --- | ---: | ---: | ---: |
| First 23 recorded sessions | 84 | −₹32,978 | −₹18,841 |
| Next 10 | 30 | +₹8,581 | +₹1,241 |
| Last 5 | 11 | −₹7,522 | −₹2,656 |

In a separate rebuild from 1,656 raw recording files for 25 November, 374 replayed minutes produced 432 candidates, five simulated fills and **+₹2,130.61 after costs**. This checks the repaired path from ticks to fills. It is one session.

**Other recorded-quote checks.** The overnight spread closed six positions for +₹6,414.75 in the earlier 38-session replay. Five exits used quotes and one used the engine's intrinsic-value estimate. In a separate replay of 19, 20, 23, 24 and 25 November, the spread closed one position for −₹17,888.98 and ended with another position open. The index account marked ₹5,00,347.27 from ₹5,00,000 in that November sample. The old recordings lacked eligible long-dated calls. The fourth model's overnight overlay can overlap Model 2, so adding their separate P&Ls would double count exposure. A quote-backed full-account return for Model 4 remains unmeasured.

## Why recent launches could show no trades

| Finding | Evidence and repair |
| --- | --- |
| Market data could disappear before signal generation | The V3 decoder discarded last-price frames and handled some quotes through the wrong message type. Corrected index, option, top-of-book and Greeks decoding and added V3 frame tests. |
| The monthly strategy lacked eligible contracts | Its paper ledger recorded missing monthly expiries on 20, 23 and 25 November. The recorder now starts from the two broker index instruments, resolves listed strikes and expiries from the instrument master, adds NIFTY monthly calls at least 30 days out, and retains open legs as spot moves. New recordings are needed to verify fills. |
| The intraday strategy rejected some usable rows | The expiry-afternoon signal was screened for fields used only by the momentum strategy. It now checks its own inputs. Fixed session clocks, the 15:20 entry cutoff, and expiry-specific volatility and ATR handling. Logs also show legitimate price and cooldown rejections. |
| A running strategy can already have a position | The stored overnight ledger shows a 20 November entry and 23 November exit for **−₹9,037.63**. The index strategy held its existing position on later sessions. These are original paper-ledger observations and differ from fresh replays with different starting positions and sizing. |

## Model and execution changes

- **Intraday options.** Capped each new position at one lot and removed a fallback that let a one-lot trade exceed its risk allocation. Preserved the legacy score scale for historical inputs. Replays now require a fresh quote for the expected fill minute and observe the square-off boundary.
- **Overnight spread.** The opening reference now uses the regular session's first eligible tick and can replace a previously stored pre-open mark. Entries reject spreads whose maximum payoff cannot cover the debit and entry costs. The three-lot ceiling produced 16.79% modelled CAGR versus 11.51% at one lot. The configured 4% per-trade and 8% monthly budgets still constrain sizing.
- **Index trend.** Official daily closes take precedence over intraday snapshots in history, and history refreshes use an atomic file replacement. Retained the 100-day rule after comparing 50, 150 and 200 days. The 50-day variant produced 9.63% CAGR and cleared 10% in two of eight full years.
- **High-reward model.** Reduced the calls position budget from 20% to 15% and the monthly stop from 15% to 10%. Sizing includes charges, a roll carries realized P&L into the next sizing decision, and a triggered calls stop also blocks new overnight overlay entries for that month. The prior calls-only simulation had 18.31% CAGR and a −16.37% worst month. The revised worst month was −11.15%. A position can move beyond the stop before the strategy exits.

## Research and project repairs

- The configured research queue was unavailable. The latest stored scan was still marked running at the universe stage from 13 November. The API now runs the same seven stages in its own process when Redis is unavailable at startup, surfaces interrupted or failed runs, and allows a fresh scan. Queue jobs carry per-run IDs, batches can retry, and restarting a scan no longer clears other runs' work.
- Fixed research data selection and display. The scorer reads the latest 500 bars, the detail chart shows the latest 250 in chronological order, and stock details use the completed scan selected on the watchlist. The screen distinguishes a failed scan, an initial scan, and a completed scan with no qualifying stocks. Also corrected benchmark and exchange-symbol handling and protected the active universe after transient fetch errors.
- The rolling intraday feature calculation no longer overwrites a full-session feature file with its recent window. Research dry runs use the actual rows and avoid writing output. Removed a hard-coded zero-leakage statistic, corrected exit-month P&L attribution, and removed an overnight study filter that used the future opening price to discard unchanged observations.
- Bounded memory while building minute data, corrected recorder buffer accounting and repaired obsolete test fixtures. Moved the embedded Telegram credential to environment configuration and preserved local paper execution when notifications are disabled. The previously embedded token should be rotated by its owner.

## Verification and reproduction

The root Python suite passed 101 tests. The options suite passed 88 tests plus three packaging checks run in an isolated copy. The web server passed 18 tests and the frontend passed 192 unit tests. The web application built successfully and both TypeScript checks passed. Frontend lint reported 96 warnings and zero errors.

The research integration test started the actual HTTP routes, completed all seven stages with Redis offline, produced a qualifying fixture trade plan and served its latest prices. It substitutes the external storage and market providers. Separate read-only checks reached the configured research tables, both exchange instrument lists and the benchmark feed. A full production scan, an authenticated live market session, and broker fills remain unverified. No live orders were placed.

Run these from `OPTIONS` with the project's existing Python environment and locally recorded data.

```powershell
python -m research.target_history
python -m backtest.engine signals 2026-11-25 --force
python -m backtest.engine run 2026-11-25
python -m research.paper_replay 2026-11-19 2026-11-20 2026-11-23 2026-11-24 2026-11-25
python build_research.py --date 2026-11-25 --dry-run
```

The research dry run processed 2,122 stored feature rows for 25 November and produced 48 columns. To regenerate a full session's stored features from a complete raw recording, run `python build_features.py --date YYYY-MM-DD` before building research. In the running application, open **Research** and start a scan to build a fresh watchlist. The status panel shows the current stage and the last completed watchlist time.

## Research evidence and live-data verification

**Using the page.** Open Research to see the NIFTY 50 price brief. Enter an NSE ticker such as RELIANCE, or a BSE ticker ending in .BO, and choose Analyze. The brief explains the close against the 20-session average, the prior high, typical daily movement, volume participation and performance against NIFTY over 66 matched sessions. Each lookup identifies the latest usable close and data source. Company financials and exchange disclosures appear when available. This lookup works independently of a nightly scan.

**Source corrections.** Removed hard-coded company filings and invented publication dates. The filing lookup reads NSE announcements and the BSE announcements feed, matches the issuer, and links the attachment with its publication date. PDF extraction distinguishes mentions of guidance or capex from reported figures and preserves the matching passage. Unavailable financials are omitted from ranking. The market panel computes trend and volatility from index history and no longer displays assumed breadth. The screener no longer presents an opportunity score as a probability of success.

**What a completed scan shows.** The watchlist reports how many equities had usable prices, passed the momentum checks, passed the pattern checks, and qualified for a plan. Selecting a plan shows the dated close, benchmark comparison, volume ratio, pivot, invalidation level and available document sources. The chart ends at the assessment date. Older completed runs can lack these details. New runs save the stage counts with the run, including on the older database schema.

**Browser check on 26 November 2026.** Headless Chrome opened the actual Research page, displayed a NIFTY 50 brief and analyzed Reliance. The stock lookup returned 245 completed sessions through 23 November, reported financial metrics, and three NSE attachments dated 19, 17 and 16 November. The newest attachment opened as a one-page PDF. It described an investor meeting and produced zero extracted financial metrics. The check used the project's local browser sign-in mode and read-only market and database requests.

**Nightly worker check.** A scan of 16 NSE equities using public market data and isolated storage processed 8,397 equity and benchmark bars. ICICI Bank, HDFC Bank and Axis Bank passed the momentum checks. None passed the chart-pattern checks. A separate deterministic integration test exercised the qualifying-plan path, including missing financial statements, linked evidence and chart dates. Twenty server tests and 192 frontend unit tests passed. The frontend production build passed. The live sample covered 16 equities. A full production-universe run remains unverified.

**Repeat the checks.** From `web/app`, run `node e2e/research.live.ts` with Chrome installed. From `web/server`, run `node --experimental-test-module-mocks --test tests/researchRun.test.js`. On PowerShell, set `$env:RESEARCH_LIVE_SCAN='1'` before the server test to use public data with isolated storage. Clear that variable to restore the deterministic test.

**PDF service and exchange coverage.** The desktop launcher starts the PDF reader on loopback. Docker Compose includes it as an internal service. An HTTP extraction test downloaded the 19 November Reliance filing and read 1,487 characters. A separate BSE check retrieved an announcement by numeric scrip code and resolved a company ticker through the instrument master. The Docker Compose configuration validated. The running container stack was not tested.

## Trend calls, confidence and trade decisions

**What changed.** On-demand research and newly generated watchlist plans now include a trend call, the measurements behind it and five-session directional confidence. The opportunity score continues to rank qualifying setups. Older plans retain their original assessment date and can lack a trend score.

**How to read a call.** An uptrend requires the close above its 20-session average, that average above the 50-session average, and the 50-session average above its value five sessions earlier. All three comparisons reverse for a downtrend. Disagreement produces a mixed reading. The first complete reading requires 55 sessions.

**What confidence measures.** The engine looks back within the instrument’s available history, up to roughly two years. For each earlier matching direction, it compares the next open with the fifth close. Flat outcomes count as misses. The outcome windows do not overlap. With at least 12 completed examples, the page gives the observed rate, the count, an approximate 95% Wilson interval and the same-direction frequency across regularly spaced five-session windows. The interval describes sampling uncertainty. Related market conditions can affect successive examples. These outcomes measure direction before costs and do not test the profitability of a specific entry and stop.

**What a trader sees.** The page shows support, resistance, the largest recent opening gap, average traded value, and the next earnings date or range when the provider supplies it. An eligible bullish setup includes a reference entry, stop, target and risk per share. The position-size calculator uses available cash, a loss budget and optional round-trip costs. It shows whole shares and the estimated result at the stop and target. Daily-bar research does not measure the current executable spread or market depth.

**Observed example.** In a read-only Chrome check on 26 November 2026, Reliance met all three uptrend conditions using 495 completed sessions through 25 November. Only 13 of 27 comparable windows rose from next open to fifth close, giving 48% directional confidence and an approximate 95% interval of 31–66%. The unconditional comparison was 42 of 88 windows, also 48% when rounded. The recent upward trend had shown little advantage over the stock’s usual five-session direction in this sample.

**Verification.** The server tests exercised trend direction, sample eligibility, zero-percent results, execution from the next open, missing volume, archived-data boundaries and persistence through the watchlist API. A live browser check displayed the direction, confidence and underlying moving-average comparisons. No orders were submitted.
