"""Builds docs/Four_Models_Guide.pdf: everything about the four paper-trading models in one place.

Usage: python tools/build_four_models_document.py
"""
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import CondPageBreak, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

OUT = Path(__file__).resolve().parent.parent.parent / "docs" / "Four_Models_Guide.pdf"
INK, MUTED, RULE, BAND = colors.HexColor("#1b2430"), colors.HexColor("#5b6675"), colors.HexColor("#c9d1dc"), colors.HexColor("#eef2f7")
ACCENT = colors.HexColor("#0f766e")

base = getSampleStyleSheet()
BODY = ParagraphStyle("body", parent=base["BodyText"], fontName="Helvetica", fontSize=10, leading=14.5, textColor=INK, spaceAfter=6)
H1 = ParagraphStyle("h1", parent=BODY, fontName="Helvetica-Bold", fontSize=16, leading=20, spaceBefore=6, spaceAfter=8, keepWithNext=1)
H2 = ParagraphStyle("h2", parent=BODY, fontName="Helvetica-Bold", fontSize=11.5, leading=15, spaceBefore=8, spaceAfter=4, keepWithNext=1)
TITLE = ParagraphStyle("title", parent=BODY, fontName="Helvetica-Bold", fontSize=26, leading=31, spaceAfter=6)
SUB = ParagraphStyle("sub", parent=BODY, fontSize=11, textColor=MUTED, spaceAfter=14)
CELL = ParagraphStyle("cell", parent=BODY, fontSize=8.6, leading=11.3, spaceAfter=0)
HEAD = ParagraphStyle("head", parent=CELL, fontName="Helvetica-Bold")
BUL = ParagraphStyle("bul", parent=BODY, leftIndent=12, bulletIndent=2, spaceAfter=3)
NOTE = ParagraphStyle("note", parent=BODY, fontSize=9, leading=13, textColor=MUTED)

story = []


def h1(text):
    story.append(CondPageBreak(70 * mm))      # start a section only with room for its first block
    story.append(Paragraph(text, H1))


def h2(text):
    story.append(CondPageBreak(55 * mm))
    story.append(Paragraph(text, H2))


def p(text, style=BODY):
    story.append(Paragraph(text, style))


def bullets(items):
    for item in items:
        story.append(Paragraph(item, BUL, bulletText="•"))
    story.append(Spacer(1, 3))


def table(rows, widths, keep=True):
    data = [[Paragraph(str(c), HEAD if i == 0 else CELL) for c in row] for i, row in enumerate(rows)]
    t = Table(data, colWidths=[w * mm for w in widths], repeatRows=1)
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), BAND), ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE),
                           ("VALIGN", (0, 0), (-1, -1), "TOP"), ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                           ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5)]))
    story.append(KeepTogether([t]) if keep and len(rows) <= 12 else t)
    story.append(Spacer(1, 8))


# ------------------------------------------------------------------ cover
story.append(Spacer(1, 40))
story.append(Paragraph("The Four Trading Models", TITLE))
story.append(Paragraph("What each model trades, when, how much it can lose, what it is expected to earn, how costs and "
                       "tax are counted, and how to read its results. Written 14 November 2026.", SUB))
p("<b>All four models trade on paper only.</b> The project records live prices from Upstox and simulates each trade at "
  "the live bid and ask, with slippage and Indian charges. No order is sent to a broker. Every return in this document "
  "is a model or backtest figure, not a promise: none of the four models can guarantee a return.")

h1("1. The four models at a glance")
table([["", "1. Signal engine", "2. Overnight model", "3. Index trend model", "4. High-reward model"],
       ["What it trades", "Single NIFTY and BANKNIFTY options, intraday", "One NIFTY call spread, overnight", "NIFTY 50 ETF or a liquid ETF", "Monthly NIFTY calls, plus the overnight spread"],
       ["Idea", "Momentum and power-hour signals scored every cycle", "NIFTY tends to gain overnight after an up day", "Hold the index only while it is above its 100-day average", "Leveraged trend following with a capped premium"],
       ["When it acts", "09:45-15:20, many times a day", "Buys 15:24 after an up day, sells from 09:20 next day", "Decides once a day at 15:25", "Calls decided 15:20; spread as model 2"],
       ["Paper capital", "Rs 1,00,000", "Rs 5,00,000", "Rs 5,00,000", "Rs 5,00,000"],
       ["Most one position can lose", "Its stop (can slip); Rs 2,500 daily loss stops new trades", "About Rs 10,000 (the premium), by construction", "What NIFTY falls while held; no leverage", "Calls: 15% of the account (the premium). Spread: 2.5%"],
       ["Monthly loss stop", "None (daily stop only)", "3% (Rs 15,000), hard", "None; the average itself is the exit", "10% of the account"],
       ["Modelled return, full history*", "No edge found; lost Rs 5,112 over 43 analysed trades", "15.5% a year (2011-2026)", "12.0% a year (2008-2026)", "33.4% a year (2008-2026)"],
       ["Modelled return, recent*", "-", "6.5% a year (2025-26)", "8.3% a year (2023-26)", "16.1% a year (2025-26)"],
       ["Largest modelled drawdown*", "-", "-5.6%", "-14.5%", "-16.6%"],
       ["Risk level", "High, unproven", "Low per night; effect fading", "Lowest", "Highest of the three new models"]],
      [30, 34, 35, 35, 36])
p("* After trading charges, before income tax. Backtests on NIFTY and India VIX history; option prices are modelled. "
  "Past behaviour does not decide future results.", NOTE)

# ------------------------------------------------------------------ system
h1("2. How the project runs all four")
table([["Step", "What happens", "Where"],
       ["Login", "Each morning you log in to Upstox; the access token is saved for the day.", "web/server, OPTIONS/auth/"],
       ["Contracts followed", "The NSE option chain sets the at-the-money strike. The recorder follows 12 strikes either side for the nearest weekly expiry, the next expiry on expiry day, and the first monthly expiry at least 30 days away.", "OPTIONS/market/strike_selector.py"],
       ["Recorder", "Holds a live Upstox feed, decodes and checks each tick, saves it every 15 seconds (prices, 5-level order book, OI, volume, IV, greeks), and passes prices to the engine.", "OPTIONS/recorder.py, OPTIONS/market/"],
       ["Engine", "Keeps the last 15 minutes of ticks and runs a decision cycle continuously during market hours. Each cycle it runs the signal engine and then models 2, 3 and 4.", "OPTIONS/runner.py"],
       ["Model 1 trades", "Published signals go to the web server's auto-trader, which fills and manages them on the paper ledger.", "web/server/services/autoTrader.js"],
       ["Models 2-4 trades", "Each writes its own ledger file and checks its own loss limits.", "OPTIONS/strategies/, OPTIONS/reports/"],
       ["Dashboard", "Options > Positions & Ledger shows four sections, one per model, each with its return after charges and estimated tax.", "web/app, /api/ledger, /api/model-ledger"],
       ["Alerts", "Telegram messages on entries, exits, switches and skipped trades.", "runner.py"]], [26, 98, 46])
p("Data for research: the minute cache of 38 recorded days (OPTIONS/backtest/cache/) and public daily history of "
  "NIFTY, NIFTY Bank and India VIX from 2007 (OPTIONS/data/public/, from Yahoo Finance). Models 3 and 4 also use the "
  "daily NIFTY closes to work out the 100-day average; the file is refreshed automatically when it is more than five "
  "days old.")

# ------------------------------------------------------------------ model 1
story.append(PageBreak())
h1("3. Model 1: Signal engine (original)")
p("The project's original model. Every cycle it builds features from the recent ticks (price momentum, VWAP, open "
  "interest, volume, regime), scores candidate option contracts, and publishes a trade when the score clears its "
  "confidence gate. The web server's auto-trader then fills it on paper and manages the exit.")
h2("Entry rules (OPTIONS/config/strategy.yaml)")
table([["Rule", "Setting"],
       ["Strategies on", "Momentum and power hour (mean reversion switched off after it lost Rs 15,704 over 50 backtest trades)"],
       ["Indices", "NIFTY and BANKNIFTY"],
       ["Minimum confidence", "0.70 to publish; 0.72 for NIFTY; 0.75 against the trend; 0.75 from 09:45-10:00; 0.80 from 14:45"],
       ["No entries before", "09:45"],
       ["Pacing", "3 minutes between trades; at most 2 trades in any 5 minutes"]], [40, 130])
h2("Exits and risk (web/server/services/autoTrader.js)")
table([["Rule", "Setting"],
       ["Stop", "Set from ATR by regime: 3.5x in a trending market, 2.5x choppy, 4.0x panic"],
       ["Trailing stop", "After the trail trigger is reached, the stop follows 5% below the highest price seen"],
       ["Time exits", "Momentum trades closed after 90 minutes; stale trades after 5 minutes without progress; choppy trades after 3 minutes"],
       ["End of day", "Everything flattened at 15:20"],
       ["Daily loss stop", "Once the day's realised plus open loss reaches Rs 2,500, pending signals are cancelled and no new trade opens (config/maxloss.json)"],
       ["Fills and charges", "Buys at the ask plus slippage, sells at the bid less slippage; brokerage, STT, exchange and SEBI fees, stamp duty and GST deducted"]], [36, 134])
h2("Evidence")
bullets(["Backtests on 35 recorded days found no directional edge: the index moved the signal's way about 50% of the time at 5, 20 and 60 minutes.",
         "43 paper trades analysed on 10 November 2026 lost Rs 5,112 after charges. The ledger now holds 264 closed trades at +Rs 521 after charges (+0.52% on Rs 1,00,000).",
         "It is kept running for comparison, by your choice. It is not covered by the loss limits of models 2-4."])

# ------------------------------------------------------------------ model 2
h1("4. Model 2: Overnight model")
p("NIFTY has tended to rise between the close and the next open after a day on which it closed above its opening "
  "price. The model captures that move with a call spread, so the loss on any night is fixed in advance.")
h2("The rule")
table([["When", "What it does"],
       ["By 09:20", "Notes the day's opening NIFTY price (the engine must be running by then)."],
       ["15:24-15:28", "If NIFTY is above the opening price: on the nearest expiry after today, buys the call 3 strikes in the money and sells the call 3 strikes out of the money. One lot (65)."],
       ["Overnight", "Nothing. The spread cannot lose more than the net premium paid, about Rs 10,000."],
       ["Next session from 09:20", "Sells the bought call at the bid and buys back the sold call at the ask. A leg with no quote by 09:30 is closed at intrinsic value with a 0.5% haircut."],
       ["Loss limits", "At most 2.5% of capital a trade; a trade opens only if its largest loss fits in what is left of the 3% monthly limit."]], [34, 136])
p("Example from 13 November 2026's live prices: NIFTY 25,139; buy the 25000 call at 226.25, sell the 25300 call at "
  "76.00; net 150.25 (Rs 9,766 for one lot); most it can lose Rs 9,955; most it can make about Rs 9,500.")
h2("Evidence")
table([["Check", "Result"],
       ["NIFTY overnight after up days, net per night", "+0.10% (2011-17), +0.12% (2018-22), +0.07% (2023-24), +0.06% (2025-26)"],
       ["Holding period", "Only the close-to-open hold works: holding to the next close made 7% a year with a -24% drawdown"],
       ["Spread, one lot on Rs 5,00,000, 3% monthly limit", "15.5% a year 2011-2026; 6.5% a year 2025-26; worst month -2.9%; no losing year; 64% of nights won"],
       ["Real quotes, 15 recorded nights", "Model and real results moved together (correlation 0.97); real costs about Rs 175 a night against Rs 280 assumed"]], [56, 114])
bullets(["The effect has weakened in each period; plan on the 2025-26 figure.",
         "The 'after an up day' condition was chosen from eight after looking, so the true effect is probably smaller."])

# ------------------------------------------------------------------ model 3
story.append(PageBreak())
h1("5. Model 3: Index trend model")
p("The lowest-risk model and the best suited to an Indian investor: two exchange-traded funds, no options, no "
  "leverage, no margin, and about five switches a year.")
h2("The rule")
table([["When", "What it does"],
       ["15:25-15:29 each day", "Takes the live NIFTY level as the day's close and compares it with the average of the last 100 daily closes."],
       ["NIFTY above its average", "Holds a NIFTY 50 ETF (for example NIFTYBEES)."],
       ["NIFTY at or below it", "Holds a liquid ETF (for example LIQUIDBEES)."],
       ["When the answer changes", "Sells one and buys the other; each switch costs 0.08% of the amount."],
       ["Returns credited", "Index ETF: the NIFTY move plus 1.2% a year of dividends, less 0.05% expense. Liquid ETF: 5.8% a year less 0.25%."]], [40, 130])
h2("How it was chosen and how it did")
p("Thirteen rules were ranked on 2008-2017 only; the winner was then checked, unchanged, on 2018-2026.")
table([["Period", "Per year", "Average month", "Months in profit", "Worst month", "Largest drawdown", "Worst year"],
       ["2008-2017 (ranking)", "13.3%", "1.10%", "68%", "-7.2%", "-14.5%", "-8.4%"],
       ["2018-2026 (check)", "10.5%", "0.86%", "64%", "-7.0%", "-14.1%", "-0.3%"],
       ["2023-2026", "8.3%", "0.68%", "66%", "-5.0%", "-8.3%", "-0.3%"],
       ["Holding NIFTY throughout, 2008-2026", "9.3%", "0.89%", "57%", "-26.3%", "-59.5%", "-51.3%"]], [44, 18, 22, 22, 20, 24, 20])
bullets(["It cut the worst fall from -60% to -15% against simply holding the index.",
         "About one month in three loses money, and it cannot dodge a sudden one- or two-day crash.",
         "On 13 November 2026 NIFTY (25,139) was above its 100-day average (23,771), so it would start in the NIFTY ETF."])

# ------------------------------------------------------------------ model 4
h1("6. Model 4: High-reward model")
p("Built for a higher return with the loss of each position capped. It combines a leveraged version of the model 3 "
  "trend rule with the model 2 overnight spread, on its own account.")
h2("The rule")
table([["Part", "What it does"],
       ["Trend calls", "While NIFTY closes above its 100-day average, holds bought NIFTY calls ten strikes in the money on the first monthly expiry at least 30 days away. Decided at 15:20-15:27."],
       ["Size", "The premium paid is 15% of the model's account (rounded down to whole lots, at most 10). That premium is the most the calls can lose."],
       ["Exits", "Sold when NIFTY closes below its average; rolled into a new expiry after 21 sessions; sold if the month's stop is reached. A call with no quote in the last minute is closed at intrinsic value with a 0.5% haircut."],
       ["Overnight spread", "As model 2, on this account: one lot after an up day, at most 2.5% of the account a night."],
       ["Monthly stop", "Once the month's results of both parts reach -10% of the account, no new position opens until the next month."]], [32, 138])
h2("Modelled record (after charges, before income tax)")
table([["Version", "Per year", "Worst month", "Largest drawdown", "Losing years"],
       ["Trend calls plus overnight spread, 2008-2026", "33.4%", "-14.8%", "-16.6%", "1 of 19"],
       ["Same, 2018-2026", "39.7%", "", "", ""],
       ["Same, 2023-2026", "29.9%", "", "", ""],
       ["Same, 2025-2026", "16.1%", "-3.9%", "", ""],
       ["Trend calls alone, 2008-2026", "16.9%", "-14.7%", "-24.1%", "3 of 19"],
       ["NIFTY futures instead of calls, 2008-2026", "19.8%", "-23.7%", "-26.8%", "4 of 19"]], [72, 22, 24, 30, 22])
bullets(["No single instrument reached 25-30% a year with a capped loss; the overnight spread on top is what lifts the total.",
         "Option prices are modelled; real prices of deep in-the-money monthly calls may be worse.",
         "A position can lose its full premium (15% of the account) if NIFTY falls hard before the next decision.",
         "Its overnight part repeats model 2's trades on a separate account, so the two are not independent."])

# ------------------------------------------------------------------ costs and tax
story.append(PageBreak())
h1("7. Costs and income tax")
h2("Charges inside every trade's net P&L")
table([["Item", "Options (models 1, 2, 4)", "ETFs (model 3)"],
       ["Brokerage", "Rs 20 per order", "Included in the 0.08% per switch"],
       ["STT", "0.1% of premium on sales", "0.001% on the ETF sale"],
       ["Exchange and SEBI fees", "0.035% and 0.0001% of premium turnover", "About 0.003%"],
       ["Stamp duty", "0.003% of premium on purchases", "0.015% on purchases"],
       ["GST", "18% on brokerage and exchange fees", "Included"],
       ["Spread and slippage", "Bid/ask plus 0.1% slippage (at least one tick)", "Half the bid-ask spread of each ETF; DP charge"]], [40, 70, 60])
h2("Income tax, estimated on top (OPTIONS/config/tax.yaml)")
bullets(["Worked out per financial year (April-March) on each model's net gain; a year with a net loss pays none; losses are not carried forward.",
         "F&amp;O profits (models 1, 2 and 4) are non-speculative business income: 31.2% (30% slab plus 4% cess).",
         "Equity ETF (model 3): 20.8% if held up to 12 months, 13% if longer (the Rs 1.25 lakh yearly exemption is ignored). Liquid ETF gains: 31.2%.",
         "Surcharge is not included. Change the rates in tax.yaml to match your own tax position."])

# ------------------------------------------------------------------ ledger
h1("8. Reading the ledger")
p("Options > Positions & Ledger. Four tabs, one per model; each tab shows that model's return on its own capital "
  "after charges and estimated income tax, so the models can be compared at a glance.")
table([["Section", "What it shows"],
       ["Signal engine", "Opening balance, return after charges, estimated tax and return after tax; then Active, Ledger and Queued trades with balance and P&L"],
       ["Overnight model", "Account value, return after charges, estimated tax, return after tax, total and average P&L, trades won, this month's result, the month's loss room left; Active, Ledger and Skipped trades with both legs, lots, entry/exit, most it can lose and net P&L"],
       ["Index trend model", "Account value, returns, estimated tax, booked P&L, what it holds now, periods won; one row per holding period with NIFTY in and out and net P&L (P&L so far for the current one)"],
       ["High-reward model", "As the overnight model, plus whether trend calls are held; trades from both parts"]], [34, 136])
table([["Ledger file (OPTIONS/reports/)", "Model"],
       ["web/server/data ledger (via /api/ledger)", "1. Signal engine"],
       ["overnight_up_ledger.json", "2. Overnight model"],
       ["index_trend_ledger.json", "3. Index trend model"],
       ["high_reward_calls_ledger.json, high_reward_overnight_ledger.json", "4. High-reward model"]], [100, 70])
p("Trade status values: OPEN, CLOSED, SKIPPED (refused by a loss limit, with the reason), NEEDS_EXIT_PRICE (the engine "
  "was off when the trade should have closed; no result is guessed).")

# ------------------------------------------------------------------ routine
h1("9. Daily routine")
table([["Time", "Needed for"],
       ["Before 09:15", "Run START_OPTIONS_SYSTEM.bat and log in to Upstox. Recorder and engine start."],
       ["09:15-09:20", "Models 2 and 4 note the opening price; yesterday's overnight spreads close from 09:20."],
       ["09:45-15:20", "Model 1 trades; it flattens at 15:20."],
       ["15:20-15:27", "Model 4 decides on its calls."],
       ["15:24-15:28", "Models 2 and 4 open the overnight spread if the day is up."],
       ["15:25-15:29", "Model 3 decides between the NIFTY ETF and the liquid ETF."]], [34, 136])
bullets(["Leave the engine running until after 15:30 so every decision is taken.",
         "After any code change, close everything and start again so the new code loads."])

# ------------------------------------------------------------------ judging
h1("10. Judging the models")
table([["Model", "Read after", "Healthy if", "Stop or rethink if"],
       ["1. Signal engine", "50 more trades", "Average result after charges above zero", "Still at or below zero"],
       ["2. Overnight", "20-25 trades (2-3 months)", "About 64% of nights won; average about Rs 330-750", "Below 50% won or average at or below zero"],
       ["3. Index trend", "12 months", "Return near the 100-day rule's history, drawdown within about -15%", "Drawdown well beyond -15% or return below the liquid fund for a year"],
       ["4. High-reward", "6-12 months", "Positive after tax, worst month within the 10% stop", "Any loss beyond a position's stated maximum (a code fault) or two stopped months running"]], [28, 30, 56, 56])

# ------------------------------------------------------------------ settings and files
h1("11. Settings and files")
table([["Model", "Settings", "Code", "Research"],
       ["1", "OPTIONS/config/strategy.yaml, config/maxloss.json", "OPTIONS/runner.py, web/server/services/autoTrader.js", "OPTIONS/backtest/ (engine, evaluate, learn)"],
       ["2", "OPTIONS/config/overnight_up.yaml, risk_limits.yaml", "OPTIONS/strategies/overnight_up.py, risk.py", "research/overnight.py, overnight_calls.py, capital_fit.py"],
       ["3", "OPTIONS/config/index_trend.yaml", "OPTIONS/strategies/index_trend.py", "research/etf_model.py"],
       ["4", "OPTIONS/config/high_reward.yaml", "OPTIONS/strategies/trend_calls.py (+ overnight_up.py)", "research/high_reward.py"],
       ["All", "OPTIONS/config/tax.yaml", "web/server/services/modelLedger.js", "docs/MODEL_CARD.md (every result in full)"]], [12, 54, 58, 46])
p("Switched off: the expiry-day condor and the opening-gap follow (enabled: false in their config files). Under their "
  "1% per-trade limit one lot never fitted, and both failed their checks on fresh data.")

h1("12. What is and is not established")
bullets(["Established: each new model's loss per position is capped in code and tested; models 2-4 open and close correctly on recorded and live ticks; costs on real quotes were lower than assumed.",
         "Not established: any model's future return. Models 2 and 4 rest on an overnight effect that has weakened every period; model 4's option prices are modelled; none of models 2-4 has yet run in a live session.",
         "Moving from paper to real orders would need broker order placement, which the project does not have, and is the account owner's decision. This document is not investment advice."])


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(20 * mm, 12 * mm, "The Four Trading Models  |  paper trading only  |  14 November 2026")
    canvas.drawRightString(190 * mm, 12 * mm, f"Page {doc.page}")
    canvas.setStrokeColor(ACCENT)
    canvas.setLineWidth(1.2)
    canvas.line(20 * mm, 285 * mm, 190 * mm, 285 * mm)
    canvas.restoreState()


OUT.parent.mkdir(parents=True, exist_ok=True)
SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=20 * mm,
                  title="The Four Trading Models", author="Options project").build(story, onFirstPage=footer, onLaterPages=footer)
print("written", OUT)
