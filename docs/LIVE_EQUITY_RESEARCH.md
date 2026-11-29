# Using the NSE and BSE research dashboard

Engineering and research note · 26 November 2026

## Opening a stock

Open Research and choose Current market. Select an exchange, enter a company name, trading symbol, ISIN or exchange code, and click a listing. For example, BSE code 500325 opens Reliance Industries on BSE. Selecting RELIANCE on NSE opens its NSE order book and price history. A dual-listed company can have the same accounts and different trade times, volumes and breakout levels on the two exchanges.

The October patterns came from the last completed saved scan. A November scan was interrupted. Current market now requests market data independently. Saved scans preserves the original watchlist and the dates on which those decisions were made.

## What was actually available

On 26 November a public-feed sweep checked 3,213 NSE ordinary-share listings and returned 2,928 timestamped quotes. It checked 4,832 BSE listings and returned 4,746 quotes. That is 7,674 quotes across 8,045 exchange listings. A returned quote can be from an older session. The 371 listings without a usable quote are still searchable. The directory covers ordinary shares in the provider’s instrument masters. The totals count each venue separately and exclude funds, bonds and derivatives. [Upstox instrument files](https://upstox.com/developer/api-documentation/instruments/)

The visible board and selected stock refresh about every 30 seconds while the page is open. A background sweep progresses through the selected exchange in batches. Pattern-filter counts can change during a sweep. The directory refreshes after four hours. The timestamp beside each price belongs to the trade. The sweep time and browser refresh time describe when the application checked the feed.

With a valid market-data token, the server requests Upstox snapshots. It falls back to the public feed when the broker quote is missing. During normal session hours it labels an authenticated trade less than two minutes old as a live snapshot. Public snapshots carry their provider and reported delay. After hours the board shows the last reported trade, and each older-session quote retains its date. The implementation uses normal weekday session hours for its labels. Special sessions can fall outside this window. The public Reliance feed reported a 15-minute delay during verification. [Upstox full market quote](https://upstox.com/developer/api-documentation/get-full-market-quote/)

## Reading the current session

The selected stock also requests exchange-specific five-minute candles. Its pattern calculation uses whichever is newer, the last trade or the latest completed candle. The panel names the basis, value, source of the candles and time. This allows analysis from candles even when a trade quote is missing. A candle records activity over an interval and can arrive with its own provider latency.

**Range position and opening gap.** Upper range means the last price is above the open and in the top fifth of the day’s high–low range. Lower range uses the bottom fifth and a price below the open. These filters locate buying or selling pressure. A stock can spend the day in its upper range and still close below yesterday’s close after a gap down. The gap and daily percentage change make that distinction visible.

**Opening range and resistance.** The first three completed five-minute bars establish the 09:15–09:30 IST range. The dashboard compares the latest trade with those boundaries and with the highest high and lowest low of the preceding 20 completed sessions. A move above either upper boundary means a trade crossed a known level. A move back inside means the breakout has lost that confirmation. The latest trade can cross the level before a daily close confirms it. [Upstox intraday candles](https://upstox.com/developer/api-documentation/v3/get-intra-day-candle-data/)

**Volume and liquidity.** The intraday volume-weighted price estimate uses each completed five-minute bar’s typical price, (high + low + close) / 3, weighted by its volume. A gap in the series suppresses the estimate. The panel shows completed versus expected bars, the last eligible bar time, bid and ask when supplied, and current volume relative to the preceding 20-session average full-day volume. Early in the day, a low volume ratio can reflect elapsed time. Displayed bid and ask alone do not establish how many shares could fill at those prices.

## Trend, confidence and risk

The daily brief also checks Upstox when the public price series is short or stale. For BSE Reliance, Yahoo supplied nine sessions through 26 November and Upstox supplied 496 through 25 November. Both feeds reported the same BSE close of ₹1,372.60 on the overlap date. Combining the histories supplied 497 sessions through 26 November. The application checks the overlap before appending newer observations and displays the source switch.

The daily trend follows Murphy’s trend-and-confirmation approach. An uptrend requires three observations to agree. The close must be above its 20-session moving average, the 20-session average above the 50-session average, and the 50-session average higher than five sessions earlier. Reversing all three checks gives a downtrend. Disagreement produces Mixed. The panel also shows average true range, the largest recent opening gap, and relative price performance against NIFTY 50 over 66 matched sessions when the history supports it. [John J. Murphy, Technical Analysis of the Financial Markets](https://www.penguinrandomhouse.com/books/350647/technical-analysis-of-the-financial-markets-by-john-j-murphy/)

**What the confidence percentage measures.** Within the stock’s available daily history, the dashboard finds earlier occurrences of the same trend with non-overlapping five-session outcome windows. It measures the move from the next open to the fifth close. With at least 12 examples it shows the fraction that moved in the indicated direction, a 95% Wilson interval, and a baseline directional frequency. A 48% result from 27 observations means 13 moved the indicated way. It leaves the size of gains, losses, spread, slippage and fees unmeasured. Read the interval and baseline alongside the headline rate.

A conditional long scenario can appear when the daily trend and liquidity checks qualify. It shows an entry reference, invalidation level, a target at twice the planned risk, and cash-equity position sizing using the entered loss budget and estimated round-trip cost. A gap through the stop can produce a larger loss. Daily information and confidence have their own as-of date. A brief with too little daily history can still display a current quote, company accounts and filings.

## Earnings power and margin of safety

Graham and Dodd’s emphasis on earnings power and balance-sheet strength informs the fundamental panel. It shows diluted EPS from three fiscal year-ends, book value per share, margins, growth, leverage and liquidity where disclosed. For non-financial companies the panel can show operating income divided by interest expense and operating cash flow divided by positive net income for the same fiscal year. One year of weak cash conversion calls for a closer look at working capital and the cash-flow statement. Each fiscal date stays visible as prices change. [Benjamin Graham and David Dodd, Security Analysis](https://www.mheducation.com/highered/mhp/product/security-analysis-seventh-edition-principles-techniques.html)

The dashboard implements a Graham-style value screen. The reference is the square root of 15 × 1.5 × three-year average diluted EPS × book value per share. Its signed margin of safety equals 100 × (1 − market price / reference). The calculation requires three consecutive annual EPS observations, positive average EPS, positive book value, verified INR reporting and recent dated accounts. Missing evidence produces an explanation. The multiples are modeling choices. Book values have different economic meanings for a lender, a factory and a software company. Sector, cash conversion, recent exchange announcements and earnings dates give context for that judgment. [Benjamin Graham, The Intelligent Investor](https://www.harpercollins.com/products/the-intelligent-investor-third-edition-benjamin-grahamjason-zweig)

## Worked example from the running application

On 26 November the NSE Reliance snapshot showed ₹1,396.20 at 15:28:36 IST in the upper fifth of its session range and above both measured resistance levels. The daily brief through 26 November classified the trend as Uptrend. Only 13 of the 27 comparable five-session windows moved higher from the following open. The pattern described price strength, while the historical sample offered limited directional conviction.

Reliance’s three annual EPS observations averaged about ₹54.20. Using the reported book value, the screen produced ₹922.58 per share and a margin of approximately −51.3% at the displayed price. The September 2026 fiscal quarter was the latest reported quarter. Annual operating cash flow was approximately 2.38 times reported net income. A trader looking at the same stock therefore sees evidence of price strength, a mixed historical outcome, and a market price above this particular fundamental reference.

The NSE candle feed supplied all 75 five-minute bars through 15:30 IST. The last candle closed at ₹1,396.20 against a session volume-weighted estimate of ₹1,382.42. The historical five-session hit rate of 48.1% had a 95% interval of 30.7–66.0%, against a baseline of 47.7%. The observed difference was small relative to this uncertainty.

## Changes delivered

The research page opens on the exchange directory and keeps historical plans in Saved scans. New server routes return the searchable market board and a venue-specific snapshot. The detailed brief resolves identifiers, reads dated financial accounts, and keeps partial coverage visible. Regression checks cover timestamp labeling, numeric-leading tickers, missing history, incomplete candles, fiscal-year continuity, statement currency and sector-specific ratios. The dashboard’s historical outcomes measure equity direction. The four trading models’ return studies are documented separately in the trading research changes report.
