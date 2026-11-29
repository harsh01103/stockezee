"""Builds docs/Trading_Model_Guide.pdf: how the project gets its data and how the model trades.

Usage: python tools/build_model_document.py
"""
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

OUT = Path(__file__).resolve().parent.parent.parent / "docs" / "Trading_Model_Guide.pdf"
INK, MUTED, RULE, BAND = colors.HexColor("#1b2430"), colors.HexColor("#5b6675"), colors.HexColor("#c9d1dc"), colors.HexColor("#eef2f7")

base = getSampleStyleSheet()
BODY = ParagraphStyle("body", parent=base["BodyText"], fontName="Helvetica", fontSize=10, leading=14.5, textColor=INK, spaceAfter=6)
H1 = ParagraphStyle("h1", parent=BODY, fontName="Helvetica-Bold", fontSize=16, leading=20, spaceBefore=10, spaceAfter=8)
H2 = ParagraphStyle("h2", parent=BODY, fontName="Helvetica-Bold", fontSize=11.5, leading=15, spaceBefore=8, spaceAfter=4)
TITLE = ParagraphStyle("title", parent=BODY, fontName="Helvetica-Bold", fontSize=24, leading=29, spaceAfter=6)
SUB = ParagraphStyle("sub", parent=BODY, fontSize=11, textColor=MUTED, spaceAfter=14)
CELL = ParagraphStyle("cell", parent=BODY, fontSize=8.8, leading=11.5, spaceAfter=0)
HEAD = ParagraphStyle("head", parent=CELL, fontName="Helvetica-Bold")
BUL = ParagraphStyle("bul", parent=BODY, leftIndent=12, bulletIndent=2, spaceAfter=3)

story = []


def h1(text):
    story.append(Paragraph(text, H1))


def h2(text):
    story.append(Paragraph(text, H2))


def p(text):
    story.append(Paragraph(text, BODY))


def bullets(items):
    for item in items:
        story.append(Paragraph(item, BUL, bulletText="•"))
    story.append(Spacer(1, 3))


def table(rows, widths):
    data = [[Paragraph(str(c), HEAD if i == 0 else CELL) for c in row] for i, row in enumerate(rows)]
    t = Table(data, colWidths=[w * mm for w in widths], repeatRows=1)
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), BAND), ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE),
                           ("VALIGN", (0, 0), (-1, -1), "TOP"), ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                           ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5)]))
    story.append(t)
    story.append(Spacer(1, 8))


# ------------------------------------------------------------------ cover and summary
story.append(Spacer(1, 30))
story.append(Paragraph("Trading Model Guide", TITLE))
story.append(Paragraph("How the project gets its data, what the three models trade, and why. Written 13 November 2026; "
                       "index trend and high-reward models added 14 November 2026.", SUB))

h1("1. Summary")
p("The project records live NIFTY and BANKNIFTY option prices from Upstox, feeds them to a decision engine, and "
  "trades on paper. <b>No real orders are placed anywhere in the project.</b> Every trade described here is a "
  "simulated trade written to a ledger file, priced from the live bid and ask with slippage and charges.")
p("From the next market session (Monday 16 November 2026) the project paper-trades <b>four models side by side</b>, "
  "each in its own section of the ledger so they can be compared:")
table([["Model", "What it does", "Modelled return after costs", "Largest modelled drawdown"],
       ["Signal engine (original)", "Momentum and power-hour option trades through the dashboard auto-trader.", "Lost Rs 5,112 over 43 analysed paper trades", "Not modelled"],
       ["Overnight model", "After an up day, one lot of a call spread bought at 15:24 and closed after the next open. Sections 4-6.", "15.5% a year 2011-2026; 6.5% a year 2025-2026", "-5.6%"],
       ["Index trend model", "NIFTY 50 ETF while NIFTY is above its 100-day average, liquid ETF otherwise. No leverage. Section 13.", "12.0% a year 2008-2026; 10.5% a year 2018-2026; 8.3% a year 2023-2026", "-14.5%"],
       ["High-reward model", "Bought NIFTY calls while NIFTY is above its 100-day average, plus the overnight spread, on its own account. Section 14.", "33.4% a year 2008-2026; 29.9% a year 2023-2026; 16.1% a year 2025-2026", "-16.6%"]],
      [32, 62, 46, 30])
p("Sections 4 to 11 describe the overnight model in detail; section 13 the index trend model; section 14 the "
  "high-reward model; section 15 how charges and income tax are deducted. All returns in this table are after charges "
  "and before income tax. None of them is guaranteed.")
table([["Item", "Value"],
       ["Capital the sizing assumes", "Rs 5,00,000"],
       ["Position", "One lot (65): buy the call 3 strikes in the money, sell the call 3 strikes out of the money"],
       ["Cost per night", "About Rs 10,000 (2% of capital). This is the most one night can lose."],
       ["Monthly loss limit", "3% of capital (Rs 15,000), hard: a trade opens only if its largest loss fits in what is left"],
       ["Modelled result, 2011-2026", "15.5% a year from the trades; no losing year; worst month -2.9%; largest drawdown -5.6%"],
       ["Modelled result, 2025-2026", "6.5% a year from the trades"],
       ["Trades", "About 100 nights a year; 64% of them won in the model"],
       ["Status", "Paper test. Never run in a live session before 16 November 2026."]], [48, 122])
p("These figures come from a model built on 15 years of index and volatility history. They are not a promise. "
  "Section 7 says what is and is not established.")

# ------------------------------------------------------------------ system
h1("2. How the system fits together")
table([["Step", "Part", "What it does", "File"],
       ["1", "Login", "You log in to Upstox each morning; the access token is saved for the day.", "web/server, OPTIONS/auth/"],
       ["2", "Strike selection", "Reads the NSE option chain, finds the at-the-money strike and follows 12 strikes either side. On expiry day it also follows the next expiry.", "OPTIONS/market/strike_selector.py"],
       ["3", "Recorder", "Holds a live connection to the Upstox market feed, decodes each message, checks it, saves it, and passes it to the engine.", "OPTIONS/recorder.py, OPTIONS/market/"],
       ["4", "Engine", "Keeps the last 15 minutes of ticks in memory and runs a decision cycle on them, over and over, during market hours.", "OPTIONS/runner.py"],
       ["5", "Strategies", "Each cycle, every strategy is shown the latest ticks and the time, and decides whether to open or close a paper trade.", "OPTIONS/strategies/"],
       ["6", "Loss limits", "Before a trade opens, its largest possible loss is checked against the per-trade and monthly limits.", "OPTIONS/strategies/risk.py"],
       ["7", "Ledgers and alerts", "Each trade is written to a ledger file, and a Telegram message is sent on entry and exit.", "OPTIONS/reports/"],
       ["8", "Dashboard", "The Positions & Ledger tab has four sections: 'Signal engine', 'Overnight model', 'Index trend model' and 'High-reward model'. Each tab shows that model's return on its own capital after charges and estimated income tax.", "web/app"]],
      [10, 27, 88, 45])

# ------------------------------------------------------------------ data
h1("3. Data: where it comes from and where it goes")
h2("Live market data")
p("The recorder subscribes to the Upstox market feed in full mode for the two indices and for every followed option "
  "contract. Messages arrive in a compact binary format; the decoder turns each one into a tick. A validator rejects "
  "ticks that are malformed. Each accepted tick goes two ways: to the engine over a local network socket "
  "(127.0.0.1, port 5005), and into a buffer that is written to disk every 15 seconds.")
table([["Recorded on every option tick", "Columns"],
       ["Contract", "underlying, expiry, strike, option_type"],
       ["Prices", "ltp (last traded price), bid, ask"],
       ["Activity", "volume, oi (open interest), ltq (last traded quantity), atp (day's average traded price)"],
       ["Order book, five levels each side", "bid_p1..5, bid_q1..5, ask_p1..5, ask_q1..5, depth_levels"],
       ["Whole-book totals", "tbq (total bid quantity), tsq (total ask quantity), obi (imbalance)"],
       ["Volatility and greeks from the exchange", "iv, delta, gamma, theta, vega"],
       ["Timing", "timestamp (when received), exchange_timestamp, latency_ms"]], [62, 108])
bullets(["<b>Tick files:</b> OPTIONS/data/raw/&lt;date&gt;/, one small Parquet file every 15 seconds.",
         "<b>Raw feed messages:</b> OPTIONS/data/events/&lt;date&gt;/, kept for 365 days, so any day can be decoded again later.",
         "<b>Order book, greeks and trade-size fields</b> are stored from the first recorder start after 13 November 2026. Earlier days hold best bid and ask only.",
         "<b>The engine's live stream is unchanged:</b> it receives the price fields; the extra order-book fields go to disk only."])
h2("Data for research")
bullets(["<b>Minute cache:</b> OPTIONS/backtest/data.py reduces each recorded day to the last tick of every minute for every contract (OPTIONS/backtest/cache/). The backtests read this. 38 days were recorded between 23 June and 13 October 2026.",
         "<b>Public history:</b> OPTIONS/research/public_data.py downloads NIFTY 50, NIFTY Bank and India VIX daily bars from 2007-08, and 5-minute bars for the last 60 sessions, from Yahoo Finance into OPTIONS/data/public/. The long-run studies read this."])

story.append(PageBreak())
# ------------------------------------------------------------------ the model
h1("4. The model the project trades: overnight call spread")
h2("The rule, step by step")
table([["When", "What the strategy does"],
       ["By 09:20", "Notes the first NIFTY price it sees. This is the day's opening price. If the engine starts later than 09:20 there is no trade that day."],
       ["15:24 to 15:28", "Checks whether NIFTY is above the day's opening price. If not, no trade."],
       ["Same moment", "Picks the nearest expiry after today. Finds the at-the-money strike. Plans to buy the call 3 strikes below it and sell the call 3 strikes above it."],
       ["Same moment", "Prices both legs from the live quotes: buys at the ask, sells at the bid, each with slippage, plus charges. Works out the most the trade can lose."],
       ["Same moment", "Asks the loss limits how many lots are allowed. With Rs 5,00,000 the answer is one lot, or none if the month's limit is nearly used. A refused trade is written to the ledger as SKIPPED with the reason."],
       ["Overnight", "Nothing. The market is shut. The position cannot lose more than the net premium paid."],
       ["Next session, from 09:20", "Closes both legs at the live quotes: sells the bought call at the bid, buys back the sold call at the ask."],
       ["If a leg has no quote by 09:30", "Closes that leg at its intrinsic value with a 0.5% haircut against the trade, and says so in the ledger."],
       ["If the engine was off the next session", "The trade is marked NEEDS_EXIT_PRICE. No result is guessed."]], [42, 128])
h2("A real example from 13 November 2026")
p("The strategy was run against that afternoon's recorded live ticks as a check. NIFTY was at 25,139 at 15:24.")
table([["Leg", "Contract", "Price", "Rupees for one lot"],
       ["Buy", "NIFTY 17 Nov 25000 call", "226.25", "14,706 paid"],
       ["Sell", "NIFTY 17 Nov 25300 call", "76.00", "4,940 received"],
       ["Net", "", "150.25", "9,766 paid"]], [22, 62, 30, 56])
bullets(["<b>Most it can lose:</b> Rs 9,955 (the net premium, charges both ways, and a point to buy back the sold call). This happens only if NIFTY opens below 25,000, about 0.55% lower.",
         "<b>Most it can make:</b> about Rs 9,500 (the 300-point width less the 150.25 paid, times 65, less charges), if NIFTY opens above 25,300.",
         "<b>A typical night:</b> the spread moves by roughly half the index move. A 50-point rise is worth about Rs 1,600 before costs of about Rs 200."])
h2("Why a spread and not a single call")
p("A single call 10 strikes in the money behaves best in the model but costs about Rs 34,000 a lot, 6.8% of this "
  "capital in one night. Selling a call against a nearer one cuts the cost to about Rs 10,000 and puts a fixed "
  "ceiling on the loss, at the price of a ceiling on the gain.")

# ------------------------------------------------------------------ evidence
h1("5. The evidence behind the rule")
h2("The index gains overnight after an up day")
p("NIFTY daily history, holding from the close to the next open only after days that closed above their open, after "
  "0.04% costs and 6.5% a year of carry:")
table([["Period", "Nights", "Net per night", "Nights up"],
       ["2011-2017", "774", "+0.10%", "63%"], ["2018-2022", "595", "+0.12%", "67%"],
       ["2023-2024", "230", "+0.07%", "61%"], ["2025-2026", "222", "+0.06%", "54%"]], [45, 35, 45, 45])
p("It was positive in every period and has weakened in each. Holding the index only during the day lost 18-20% a year "
  "over the same history.")
h2("Only the overnight hold carries it")
table([["Spread held until", "Per year", "Months in profit", "Largest drawdown"],
       ["Next open", "22.3%", "80%", "-9.5%"], ["Next close", "7.2%", "51%", "-24.1%"],
       ["3 sessions later", "8.6%", "55%", "-30.9%"], ["5 sessions later", "4.2%", "55%", "-32.2%"]], [50, 35, 42, 43])
h2("The chosen setting against its neighbours")
p("One lot on Rs 5,00,000, hard monthly limit, modelled 2011-2026 with Black-Scholes prices at India VIX and Rs 140 of "
  "costs per leg per round trip:")
table([["Spread (buy in / sell out)", "Monthly limit", "Per year", "Worst month", "Largest drawdown", "Per year 2025-26"],
       ["2 / 2", "3%", "9.5%", "-2.5%", "-5.8%", "3.1%"],
       ["3 / 3 (in use)", "3%", "15.5%", "-2.9%", "-5.6%", "6.5%"],
       ["3 / 3, costs doubled", "3%", "9.4%", "-2.2%", "-5.9%", "2.0%"],
       ["4 / 4", "4%", "21.0%", "-3.8%", "-7.3%", "9.1%"]], [45, 24, 22, 26, 30, 23])
h2("Check against real recorded quotes")
bullets(["On 15 recorded nights the model's result and the real result from recorded bid and ask moved together (correlation 0.97).",
         "Real costs were about Rs 175 a night (charges Rs 133, half the bid-ask spreads Rs 42) against Rs 280 assumed.",
         "Replaying the recorded days through the strategy itself: 6 trades, 4 won, +Rs 1,159 average, worst -Rs 2,711."])

story.append(PageBreak())
# ------------------------------------------------------------------ limits
h1("6. Loss limits")
table([["Limit", "Setting", "How it works"],
       ["Per trade", "2.5% of capital (Rs 12,500)", "A trade is sized so the most it can lose stays inside this. If one lot would exceed it, the trade is skipped."],
       ["Per month", "3% of capital (Rs 15,000)", "Counts the closed trades of the calendar month across all strategies. A new trade opens only if its largest possible loss fits in what is left. It resets on the 1st."],
       ["Per night, by construction", "About 2% (Rs 10,000)", "The spread cannot lose more than was paid for it, whatever the index does overnight."]], [36, 44, 90])
bullets(["The limits block new trades. They do not close a trade that is already open.",
         "After two ordinary losing nights in a month (about Rs 2,700 each), the remaining room is below one trade's largest loss, so trading stops until the next month.",
         "Settings: OPTIONS/config/risk_limits.yaml."])

# ------------------------------------------------------------------ honesty
h1("7. What is and is not established")
table([["Established", "Not established"],
       ["The overnight effect was positive in every period since 2011 on the index.", "That it will continue. It has weakened each period; 2026 to November was the weakest year since 2011."],
       ["The spread's loss is capped at the premium paid.", "The 15-year result for the spread itself. It is a model built from the index and India VIX, not from recorded option prices."],
       ["On 15 real nights the model tracked real prices closely and real costs were lower than assumed.", "Behaviour over hundreds of real nights, including the days around big overnight moves."],
       ["The strategy code opens and closes trades correctly on recorded ticks (25 tests, replay, and a run on 13 November's live ticks).", "A single live session. The first is 16 November 2026."]], [85, 85])
p("The 'after an up day' condition was chosen from eight after looking at the results, so the true effect is probably "
  "smaller than measured. No return is guaranteed. A month can lose up to 3%, and a year below a bank deposit rate is "
  "possible.")

# ------------------------------------------------------------------ other strategies
h1("8. Other strategies in the project")
table([["Strategy", "What it does", "Status"],
       ["Original signal engine (momentum, power hour)", "Scores option contracts every cycle and paper-trades through the dashboard.", "Still running, by choice. Lost Rs 5,112 over the 43 trades analysed on 10 November; no edge in the backtest. Not covered by the loss limits."],
       ["Expiry-day iron condor", "On NIFTY expiry days at 10:30, sells a call and a put 150 points out and buys wings.", "Turned off on 14 November 2026: one lot never fitted its 1% limit, so it only logged skips. Won 7 of 7 on recorded days, but the short strikes were breached on 4 of 11 later expiry days."],
       ["Opening-gap follow", "At 09:20 after a gap of 0.2% or more, buys an option in the gap's direction with a 25% stop and target.", "Turned off on 14 November 2026 for the same reason. Won 13 of 15 on recorded days, then 17 targets against 15 stops on 33 fresh days."]], [42, 62, 66])
h2("What was tested and rejected")
table([["Tested", "Result after costs"],
       ["32,448 intraday settings: momentum, reversal, opening range, open-interest flow, quote pressure, volume, put-call ratio, max pain, futures premium, time of day; long options, spreads, straddles, condors, butterflies", "Median setting lost. The best 50 on earlier days lost on later days. 28 of 30 families lost on average."],
       ["Learned score (gradient boosting) on engine candidates", "Ranked better than the confidence score; no group was profitable."],
       ["Intraday premium selling", "Lost on both indices."],
       ["Weekly iron condors priced from VIX; weekly put spreads in an uptrend", "Inconsistent across periods; 2.2% a year with 5 losing years."],
       ["Trend following, moving averages, short-term reversal, RSI, day of week", "None beat holding the index in both halves of the history."],
       ["Machine-learning direction model, 2014-2026", "52.9% correct when 53.8% of days were up."],
       ["Box-spread arbitrage on recorded quotes", "About Rs 100 a lot in 1.4% of minutes; not tradable."],
       ["Index-fund timing without leverage", "8-12% a year with drawdowns of 14-18%."]], [100, 70])

story.append(PageBreak())
# ------------------------------------------------------------------ operating
h1("9. Running it each day")
table([["Time", "What must be true"],
       ["Before 09:15", "Run START_OPTIONS_SYSTEM.bat. Log in to Upstox when the browser opens. The recorder and engine then start."],
       ["09:15 to 09:20", "Engine running, so the day's opening price is seen. A trade from the evening before is closed from 09:20."],
       ["15:24 to 15:28", "Engine running, so a new trade can open if the day is up."],
       ["Next session, 09:20", "Engine running again, so the trade can be closed."]], [38, 132])
bullets(["<b>Restart needed once:</b> the programs running on 13 November started before these changes. Close them and start again so the new code is loaded.",
         "<b>First possible entry:</b> Monday 16 November 2026 at 15:24. First possible exit: Tuesday 17 November at 09:20.",
         "<b>Days with no trade:</b> down days, days the engine started after 09:20, and days the monthly limit has no room."])
h2("Where to see the trades")
p("In the dashboard, open Options, then Positions & Ledger. There are four sections, one per model, and each tab "
  "shows that model's return after charges and estimated income tax, so the models can be compared at a glance. The 'Overnight model' "
  "section shows open, closed and skipped trades, the total and average result, and how much of the month's loss "
  "limit is left. The 'Signal engine' section shows the original engine's trades as before. The overnight trades are in "
  "OPTIONS/reports/overnight_up_ledger.json, and Telegram messages are sent on entry, exit and when a trade is skipped.")
table([["Field", "Meaning"],
       ["status", "OPEN, CLOSED, SKIPPED (refused by the limits, with the reason) or NEEDS_EXIT_PRICE (engine was off)"],
       ["legs", "Each contract with its strike, whether bought (+1) or sold (-1), and the entry price"],
       ["entry_price / exit_price", "Net premium per unit paid at entry and received at exit"],
       ["max_loss", "The most the trade could lose, in rupees"],
       ["net_pnl", "Result in rupees after all charges"],
       ["return_on_premium_pct", "Result as a share of the premium paid"],
       ["exit_basis", "'quote', or 'intrinsic value with haircut' when a leg had no quote"],
       ["day_gain_pct", "How far the index was above its open at entry"]], [48, 122])

h1("10. Settings")
table([["File", "Setting", "Now"],
       ["OPTIONS/config/overnight_up.yaml", "enabled", "true"],
       ["", "itm_strikes / sell_strikes_out", "3 / 3"],
       ["", "entry_time_ist / exit_time_ist", "15:24 / 09:20"],
       ["", "min_day_gain_pct", "0.0 (any close above the open)"],
       ["", "max_lots", "1"],
       ["OPTIONS/config/risk_limits.yaml", "capital", "500000"],
       ["", "max_loss_per_trade_pct / max_loss_per_month_pct", "2.5 / 3"],
       ["OPTIONS/market/strike_selector.py", "STRIKES_EACH_SIDE", "12"],
       ["OPTIONS/config/strategy.yaml", "enabled_strategies (original engine)", "momentum, power_hour"]], [62, 62, 46])

h1("11. Judging the paper test")
p("Read the ledger after about 20 to 25 closed trades, roughly two to three months.")
table([["Measure", "What the model expects", "Reason to stop"],
       ["Nights won", "About 64%", "Below 50% after 25 trades"],
       ["Average result per night", "About Rs 750 over the history; about Rs 330 on 2025-26 figures", "At or below zero after 25 trades"],
       ["Worst night", "No worse than about Rs 10,000", "Any loss beyond the stated max_loss (that would be a fault in the code)"],
       ["Cost per night (entry and exit charges plus spreads)", "About Rs 175-280", "Consistently above Rs 400"]], [52, 62, 56])
p("Moving from paper to real orders would need broker order placement, which the project does not have, and is a "
  "decision for the account owner. This document is not investment advice.")

h1("12. File map")
table([["Purpose", "File"],
       ["The trading model", "OPTIONS/strategies/overnight_up.py"],
       ["Loss limits", "OPTIONS/strategies/risk.py"],
       ["Other paper strategies", "OPTIONS/strategies/expiry_condor.py, gap_follow.py"],
       ["Where the engine calls the strategies", "OPTIONS/runner.py (search for 'overnight_up')"],
       ["Feed decoding and tick layout", "OPTIONS/market/decoder.py, schema.py"],
       ["Fill and charge rules", "OPTIONS/backtest/execution.py"],
       ["Studies behind the model", "OPTIONS/research/overnight.py, overnight_calls.py, capital_fit.py, longrun.py, arbitrage.py"],
       ["Strategy lab (rejected ideas)", "OPTIONS/backtest/lab.py"],
       ["Tests", "OPTIONS/tests/test_overnight_up.py, test_risk_limits.py, test_decoder_depth.py"],
       ["Every result in full", "docs/MODEL_CARD.md"]], [62, 108])

story.append(PageBreak())
h1("13. Index trend model (added 14 November 2026)")
p("Built as a lower-risk model suited to Indian markets: it uses only two exchange-traded funds, needs no "
  "leverage, margin or options, and its costs are the low delivery charges of ETFs.")
h2("The rule")
table([["When", "What it does"],
       ["15:25 to 15:29 each trading day", "Takes the live NIFTY level as the day's close and compares it with the average of the last 100 daily closes."],
       ["NIFTY above its average", "Money sits in a NIFTY 50 ETF (for example NIFTYBEES)."],
       ["NIFTY at or below its average", "Money sits in a liquid ETF (for example LIQUIDBEES)."],
       ["When the answer changes", "Switches: sells one ETF and buys the other. About 5 switches a year in the history."],
       ["Daily history", "Read from OPTIONS/data/public/nifty_1d.parquet; refreshed from Yahoo Finance when more than 5 days old, and extended by the engine's own record of each close."]],
      [48, 122])
h2("Costs deducted")
bullets(["Each switch is charged 0.08% of the amount switched: brokerage, STT on the sale, stamp duty on the purchase, exchange and SEBI charges, GST, the DP charge and half the bid-ask spread of each ETF.",
         "The index ETF earns the index move plus 1.2% a year of dividends, less 0.05% expense ratio.",
         "The liquid ETF earns 5.8% a year less 0.25% for expenses and tracking (set liquid_yield_pct to the current rate).",
         "Income tax is not deducted, because it depends on the holder."])
h2("How it was chosen")
p("Thirteen rules were ranked on 2008-2017 only (research/etf_model.py). The best, the 100-day average, was then "
  "checked unchanged on 2018-2026, which it had not seen.")
table([["Period", "Per year", "Average month", "Months in profit", "Worst month", "Largest drawdown", "Worst year"],
       ["2008-2017 (ranking)", "13.3%", "1.10%", "68%", "-7.2%", "-14.5%", "-8.4%"],
       ["2018-2026 (check)", "10.5%", "0.86%", "64%", "-7.0%", "-14.1%", "-0.3%"],
       ["2023-2026", "8.3%", "0.68%", "66%", "-5.0%", "-8.3%", "-0.3%"],
       ["2008-2026", "12.0%", "0.99%", "66%", "-7.2%", "-14.5%", "-8.4%"],
       ["Holding the index throughout, 2008-2026", "9.3%", "0.89%", "57%", "-26.3%", "-59.5%", "-51.3%"]], [44, 18, 22, 22, 20, 24, 20])
bullets(["With costs three times higher (0.25% a switch), 2018-2026 gives 8.5% a year.",
         "It cut the worst drawdown from -60% to -15% against simply holding the index, and lost money in 4 calendar years of 19.",
         "The return has been lower in recent years (8.3% a year 2023-2026), and about one month in three loses money."])
h2("What it does not do")
bullets(["It does not reach 1-3% every month: the average month was about 1%, and a third of months were negative.",
         "It cannot avoid a sudden crash: it reacts only after the index closes below its average, so a fall of several per cent in a day or two is taken in full.",
         "It has its own paper account of Rs 5,00,000, separate from the overnight model, and is not covered by the overnight model's loss limits (it holds no leverage)."])
h2("Where to see it")
p("Positions & Ledger, 'Index trend model' section: the account value, the net return since it started, what it holds "
  "now, and one row per holding period with NIFTY in and out and the result after costs. The ledger file is "
  "OPTIONS/reports/index_trend_ledger.json; Telegram messages are sent when it starts and on each switch. Settings are "
  "in OPTIONS/config/index_trend.yaml; the code is OPTIONS/strategies/index_trend.py.")

story.append(PageBreak())
h1("14. High-reward model (added 14 November 2026)")
p("The aim was 25-30% a year with the loss held down. No model can guarantee a return; this is the strongest "
  "version found, with its modelled record and its limits stated plainly.")
h2("The rule")
table([["Part", "What it does"],
       ["1. Trend calls", "While NIFTY closes above its 100-day average, holds bought NIFTY calls ten strikes in the money on the first monthly expiry at least 30 days away. Bought at 15:20-15:27. The premium paid is 15% of the model's account, and that premium is the most the position can lose."],
       ["", "Sold when NIFTY closes below its average, rolled into a new expiry after 21 sessions, and sold if the month's losses reach the monthly stop."],
       ["2. Overnight spread", "The same overnight call spread as the overnight model (section 4), on this model's own account: one lot after an up day, at most 2.5% of the account a night."],
       ["Monthly stop", "Once the month's results of both parts reach -10% of the account, no new position opens until the next month."],
       ["Account", "Its own Rs 5,00,000, separate from the other models. Settings in OPTIONS/config/high_reward.yaml; code in OPTIONS/strategies/trend_calls.py."]], [36, 134])
h2("Modelled record (after charges, before income tax)")
table([["Period", "Per year", "Average month", "Worst month", "Largest drawdown", "Worst year", "Losing years"],
       ["2008-2026", "33.4%", "2.63%", "-14.8%", "-16.6%", "-8.6%", "1 of 19"],
       ["2018-2026", "39.7%", "", "", "", "", ""],
       ["2023-2026", "29.9%", "", "", "", "", ""],
       ["2025-2026", "16.1%", "1.32%", "-3.9%", "", "", ""],
       ["Trend calls alone, 2008-2026", "16.9%", "1.43%", "-14.7%", "-24.1%", "-12.2%", "3 of 19"]], [44, 20, 24, 22, 26, 20, 20])
bullets(["Built from NIFTY and India VIX history with Black-Scholes prices; real option prices, especially for deep in-the-money monthly calls, may be worse.",
         "Most of the gain comes from strong trending years; in 2025-2026 the combination modelled 16.1% a year, not 25-30%.",
         "A single position can lose its whole premium (15% of the account) if NIFTY falls sharply before the next decision.",
         "The overnight part repeats the overnight model's trades on a separate account, so the two models are not independent."])
h2("Recorder change")
p("The recorder now also follows the first monthly expiry at least 30 days away (OPTIONS/market/strike_selector.py), "
  "so the engine sees quotes for these calls. The change takes effect from the next recorder start.")

h1("15. Charges and income tax in the ledger")
bullets(["<b>Charges on each trade</b> are inside every trade's net P&amp;L: brokerage, STT, stamp duty, exchange and SEBI fees, GST, and the bid-ask spread with slippage.",
         "<b>Income tax</b> is estimated on top, per financial year (April-March), on each model's net gain for that year; a year with a net loss pays none, and losses are not carried forward.",
         "<b>Rates</b> (OPTIONS/config/tax.yaml, change to your own position): F&amp;O profits as business income 31.2% (30% slab plus cess); equity ETF held up to 12 months 20.8%, longer 13%; liquid ETF 31.2%. Surcharge is not included.",
         "<b>Each ledger tab</b> shows the return after charges and the return after estimated tax on the model's own capital (Rs 1,00,000 for the signal engine, Rs 5,00,000 for each of the others)."])


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(20 * mm, 12 * mm, "Trading Model Guide  |  paper trading only  |  13 November 2026")
    canvas.drawRightString(190 * mm, 12 * mm, f"Page {doc.page}")
    canvas.restoreState()


OUT.parent.mkdir(parents=True, exist_ok=True)
SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=20 * mm,
                  title="Trading Model Guide", author="Options project").build(story, onFirstPage=footer, onLaterPages=footer)
print("written", OUT)
