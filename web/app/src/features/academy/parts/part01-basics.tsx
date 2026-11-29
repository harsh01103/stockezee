import { ex, q, sec, tip, warn } from '../build';
import { legacy } from './legacy';
import { Table, type Part } from '../types';
import { BinomialTree } from '../widgets/BinomialTree';
import { ContractCalc, ExpirySettlement, MarginCompare } from '../widgets/Practical';
import { LotSizeCheck } from '../widgets/Misc';

export const PART1: Part = {
  id: 'p1',
  n: 1,
  title: 'Basics',
  level: 'Beginner',
  blurb: 'What options are, how NSE contracts work, exercise and assignment, orders, margin and the option chain.',
  lessons: [
    legacy('derivatives', {
      terms: ['Derivative', 'Underlying', 'Futures', 'Premium', 'Hedger', 'Speculator', 'Arbitrageur', 'Clearing corporation'],
      mistakes: [
        'Thinking an option buyer "owns" the index. You own a right that expires; if you do nothing, it can expire worthless.',
        'Treating options like lottery tickets because the premium is small. A small premium on a big lot size is still real money, and most far-away options expire worthless.',
        'Forgetting that every option you buy was sold by someone who is usually better capitalised and often better informed.',
      ],
      quiz: [
        q('Which of these is NOT a derivative?', ['NIFTY futures', 'A NIFTY 24000 call', 'A share of an IT company bought for delivery', 'A BANKNIFTY put'], 2, 'A share bought in the cash market is the asset itself, not a contract whose value comes from another asset.'),
        q('Who guarantees that both sides of an NSE options trade are honoured?', ['The buyer\'s broker alone', 'The clearing corporation (NSE Clearing)', 'SEBI', 'The option seller\'s bank'], 1, 'The clearing corporation stands between buyer and seller, collecting margin so neither side carries the other\'s default risk.'),
      ],
    }),
    legacy('options-101', {
      terms: ['Call option', 'Put option', 'Long', 'Short', 'Payoff diagram', 'Breakeven'],
      demo: { at: 0, label: 'See real CE and PE prices at 11:19 on the recorded day' },
      mistakes: [
        'Mixing up the direction: a short put is bullish, a short call is bearish. Write the view next to every position.',
        'Reading a payoff diagram as a forecast. It only shows what happens at expiry for each index level, not how likely each level is.',
        'Forgetting the premium when computing the breakeven: a 24000 call bought for ₹120 needs NIFTY above 24,120 at expiry just to break even.',
      ],
      quiz: [
        q('You sold a 23900 PE for ₹90. What is your view?', ['Strongly bearish', 'Not bearish: you want NIFTY to stay above about 23,810', 'You want a big move either way', 'Neutral only on volatility'], 1, 'A short put profits if the index stays above strike minus premium; you are betting it will not fall much.'),
        q('At expiry NIFTY is 23,700. A long 23900 PE bought at ₹90 makes, per unit…', ['+₹200', '+₹110', '−₹90', '+₹290'], 1, 'Intrinsic 200 minus the 90 premium = +₹110.'),
      ],
    }),
    legacy('contract', {
      terms: ['Lot size', 'Strike price', 'Expiry', 'European option', 'Cash settlement', 'Physical settlement', 'Square off'],
      mistakes: [
        'Calculating cost per unit and forgetting the lot size: ₹80 × 65 units, not ₹80.',
        'Assuming stock options settle in cash like index options. In India they are physically settled: an ITM position at expiry becomes delivery of shares.',
        'Ignoring that lot sizes are revised by NSE from time to time; old notes or videos may quote outdated numbers.',
      ],
      quiz: [
        q('Leverage of one NIFTY lot: premium ₹100, NIFTY 24,000, lot 65. Exposure is about…', ['₹6,500', '₹15.6 lakh', '₹1.56 lakh', '₹24,000'], 1, '24,000 × 65 = ₹15.6 lakh of index exposure for ₹6,500 of premium.'),
        q('You want to exit a long option before expiry. You…', ['Must exercise it', 'Sell it in the market (square off)', 'Wait for settlement', 'Ask the seller to cancel it'], 1, 'Almost every option trade is closed by selling it back in the market.'),
      ],
    }),
    {
      id: 'contract-specs',
      title: 'NSE contract specifications',
      minutes: 9,
      summary: 'Index versus stock options, expiry cycles, strike intervals, tick size, trading hours and what changes when SEBI revises the rules.',
      terms: ['Weekly expiry', 'Monthly expiry', 'Strike interval', 'Tick size', 'Contract value', 'Long-dated option'],
      sections: [
        sec('Two families of options on NSE',
          `NSE lists options on a handful of **indices** (NIFTY 50, NIFTY Bank, NIFTY Financial Services, NIFTY Midcap Select and NIFTY Next 50) and on roughly two hundred **individual stocks** that meet SEBI's eligibility tests. BSE lists options on SENSEX and BANKEX. The two families differ in ways that matter every day:`,
          <Table head={['', 'Index options', 'Stock options']} rows={[
            ['Exercise style', 'European (expiry only)', 'European (expiry only)'],
            ['Settlement', 'Cash: ITM pays intrinsic value', 'Physical: ITM becomes delivery of shares'],
            ['Expiries listed', 'Weekly (one benchmark per exchange) plus monthly, quarterly and half-yearly', 'Monthly: near, next and far month'],
            ['Liquidity', 'Very high near the money, especially NIFTY', 'Patchy outside the most active stocks'],
            ['Typical use', 'Trading, hedging portfolios', 'Covered calls, cash-secured puts, stock-specific views'],
          ]} />,
        ),
        sec('Expiries, strikes and ticks',
          `**Expiry day.** Each contract stops trading at 15:30 on its expiry day. After SEBI's 2024 framework, each exchange keeps a weekly expiry on only one benchmark index; at the time of writing NSE's weekly is NIFTY, expiring on Tuesday, and monthly contracts expire on the last Tuesday of the month. Exchanges have moved expiry days several times, so check the current calendar rather than memorising a weekday.

**Strike interval.** NIFTY strikes are 50 points apart near the money (100 further away); NIFTY Bank uses 100. Stock strikes depend on the share price.

**Tick size.** Option premiums move in steps of ₹0.05.

**Trading hours.** 09:15 to 15:30 IST, with a pre-open for the cash market only.

**Long-dated contracts.** NIFTY also lists quarterly and half-yearly options running years ahead. They trade thinly but matter for the long-dated strategies in Part 11.`,
          ex('Reading the recorded contract', `The Academy's recorded day is **23 Jun 2026**. The NIFTY weekly expiring **Tuesday 30 Jun 2026** had about **7.2 days** to run at 11:19. Its 24,100 call last traded at **₹157.10** and the 24,100 put at **₹119.40** with NIFTY near 24,107. With a lot of 65, one lot of that call cost 157.10 × 65 = **₹10,211.50** before charges.`),
        ),
        sec('Contract value and lot sizes',
          `SEBI requires the **contract value** (index level × lot size) of a new index derivative to be at least ₹15 lakh, and exchanges revise lot sizes periodically to keep contracts in a range. The point is to keep each contract large enough that it is not a casual bet. Use the tools below to see how premium, lots and contract value relate.`,
          <ContractCalc />,
          <LotSizeCheck />,
          tip('Bookmark NSE\'s "contract specifications" page and the current lot-size circular. Any number you read in a course, including this one, can be overtaken by a circular.'),
        ),
      ],
      mistakes: [
        'Trading a stock option without checking its lot size: some lots are worth several lakh rupees of shares.',
        'Assuming the weekly expiry day is fixed forever. It has changed several times; confirm it before planning a weekly trade.',
        'Choosing a far strike in an illiquid stock option and discovering the bid-ask spread is larger than the expected profit.',
        'Forgetting that a quarterly or half-yearly NIFTY option may have no trades for hours: the last price can be stale.',
      ],
      takeaways: ['Index options are cash-settled; stock options are physically settled; both are European.', 'Expiry days, lot sizes and strike intervals are set by exchange circulars and change over time.', 'Contract value = index × lot size, kept at or above ₹15 lakh under current SEBI rules.'],
      quiz: [
        q('An ITM stock call held to expiry in India results in…', ['Cash equal to intrinsic value', 'You buying the shares at the strike', 'The option rolling to next month', 'Nothing; it lapses'], 1, 'Stock options are physically settled: an ITM long call becomes a purchase of the shares at the strike.'),
        q('Option premiums on NSE move in steps of…', ['₹0.01', '₹0.05', '₹0.50', '₹1'], 1, 'The tick size for options is ₹0.05.'),
        q('NIFTY at 24,000 with a lot of 65. The contract value is…', ['₹1.56 lakh', '₹15.6 lakh', '₹24,000', '₹65,000'], 1, '24,000 × 65 = ₹15,60,000.'),
        q('Why do far-dated NIFTY options need extra care?', ['They are American style', 'They can be thinly traded with stale prices and wide spreads', 'They cannot be sold before expiry', 'They are settled in shares'], 1, 'Liquidity concentrates in near expiries; far-dated contracts can have few trades.'),
        q('Which statement about expiry days is safest?', ['NIFTY always expires on Thursday', 'Check the current exchange calendar; expiry days have changed over time', 'Weekly expiries exist for every index', 'Stock options expire weekly'], 1, 'Exchanges have moved expiry days several times; always confirm.'),
      ],
    },
    legacy('moneyness', {
      terms: ['In the money (ITM)', 'At the money (ATM)', 'Out of the money (OTM)', 'Intrinsic value', 'Time value'],
      demo: { at: 120, label: 'Compare ITM, ATM and OTM premiums at 13:19' },
      mistakes: [
        'Calling an option "cheap" because its premium is low. A ₹5 far-OTM option can be expensive for its small chance of paying.',
        'Forgetting that moneyness flips for puts: a strike above spot is ITM for a put.',
        'Expecting an ITM option to keep its time value until expiry. Time value always goes to zero by the end.',
      ],
      quiz: [
        q('NIFTY 23,920. The 24,050 PE trades at ₹216. How much is time value?', ['₹216', '₹130', '₹86', '₹0'], 2, 'Intrinsic = 24,050 − 23,920 = 130, so time value = 216 − 130 = ₹86.'),
        q('Which option is 100% time value?', ['An ITM call', 'An OTM put', 'An ITM put', 'A deep ITM call'], 1, 'An OTM option has no intrinsic value, so its whole premium is time value.'),
      ],
    }),
    {
      id: 'exercise-assignment',
      title: 'Exercise, assignment and settlement',
      minutes: 9,
      summary: 'What really happens at expiry on NSE: cash settlement for indices, delivery for stocks, how sellers are assigned, and the costs of letting a position run into expiry.',
      terms: ['Exercise', 'Assignment', 'Final settlement price', 'Physical settlement', 'STT', 'Pin risk'],
      sections: [
        sec('Exercise and assignment in plain words',
          `**Exercising** means using the right the option gives you. **Assignment** is the other side of it: the exchange picks short positions in the same contract to meet the exercise. On NSE you do not press an "exercise" button. At expiry, every in-the-money long position is exercised automatically and short positions in that contract are assigned.

Because NSE options are European, nothing can be exercised before expiry day. Before that, the only way out is to trade: sell what you bought or buy back what you sold.`,
        ),
        sec('Index options: cash in, cash out',
          `For NIFTY and other index options, settlement is in **cash**. The exchange computes a **final settlement price** for the index on expiry day (the official closing value). Each ITM contract pays its intrinsic value against that price; OTM contracts expire worthless.`,
          ex('Recorded expiry maths', `Suppose you held one lot of the **23,900 PE** from the recorded week and NIFTY settled at **23,785** on expiry. Intrinsic value = 23,900 − 23,785 = **115 points**, so your account is credited 115 × 65 = **₹7,475**. The seller of that put is debited the same amount. If you had paid ₹138.70 for it at 13:19 on 23 Jun, your result is (115 − 138.70) × 65 = **−₹1,540.50** before charges: the put finished in the money and still lost money because time value had been paid.`),
          <ExpirySettlement />,
        ),
        sec('Stock options: shares change hands',
          `Stock options settle **physically**. An ITM long call at expiry means you **buy** the full lot of shares at the strike; an ITM long put means you **sell** (deliver) them. Short positions are assigned the opposite obligation. Brokers usually ask you to close or bring in full funds/shares a day or two before expiry, and may square off positions themselves if you do not.`,
          warn('A long call on a ₹1,500 stock with a 500-share lot becomes a ₹7.5 lakh purchase obligation if it is in the money at expiry. If the money is not in your account, your broker will close the position earlier, often at a poor price.'),
          `**Taxes at exercise.** Securities Transaction Tax on an exercised option is charged on its settlement (intrinsic) value, at a higher effective cost than selling the premium in the market. That is one more reason most traders close ITM options before the bell rather than letting them be exercised.`,
        ),
      ],
      mistakes: [
        'Holding a slightly ITM stock option into expiry "to see what happens" and waking up to a delivery obligation.',
        'Assuming you can exercise a NIFTY option early to grab intrinsic value. NSE options are European: you sell the option instead.',
        'Forgetting that assignment is not personal: if you are short an ITM contract at expiry you will be assigned.',
        'Ignoring STT on exercise: letting a deep ITM option be exercised can cost more than selling it on the last day.',
      ],
      takeaways: ['At expiry ITM longs are exercised automatically; shorts are assigned.', 'Index options settle in cash at the final settlement price; stock options settle by delivery.', 'Closing before expiry avoids delivery surprises and exercise STT.'],
      quiz: [
        q('A NIFTY 24,000 CE is held to expiry; final settlement is 24,180. With a lot of 65 the payout is…', ['₹180', '₹11,700', '₹15.6 lakh', 'Shares worth ₹15.7 lakh'], 1, '180 points × 65 = ₹11,700 in cash.'),
        q('You are short one lot of an ITM stock put at expiry. What happens?', ['Nothing', 'You must buy the shares at the strike', 'You must sell shares at the strike', 'You receive cash'], 1, 'The put buyer sells shares at the strike; as the assigned seller you must buy them.'),
        q('When can you exercise an NSE option?', ['Any trading day', 'Only on expiry (automatically if ITM)', 'Only before 12:00 on any day', 'Only by calling the exchange'], 1, 'NSE options are European; exercise happens at expiry.'),
        q('Why do many traders square off ITM options on expiry day instead of letting them exercise?', ['Exercise is not allowed', 'To avoid delivery obligations and exercise STT', 'Because settlement is in euros', 'To earn more time value'], 1, 'Selling avoids physical delivery (stocks) and the higher STT applied on exercise.'),
      ],
    },
    {
      id: 'early-exercise',
      title: 'Early exercise: American versus European',
      minutes: 8,
      summary: 'Why early exercise exists in American options, when it would be rational, and why it still matters to an Indian trader even though NSE options are European.',
      terms: ['American option', 'European option', 'Early exercise', 'Dividend', 'Time value'],
      sections: [
        sec('Two styles',
          `An **American** option can be exercised on any day up to expiry; a **European** option only at expiry. US-listed stock options are American. All options on NSE today are European: Indian stock options moved to European style in 2011.

Why should you care? Because almost every textbook, video and pricing tool you meet was written with American options in mind. Knowing when early exercise matters stops you from applying the wrong rule.`,
        ),
        sec('When early exercise is rational',
          `Exercising early throws away the option's remaining time value, so it is usually a mistake. It only makes sense when something you gain by exercising is worth more than that time value:

- **Calls just before a dividend.** Exercising a deep ITM call lets you own the shares and collect the dividend. If the dividend exceeds the remaining time value, early exercise wins.
- **Deep ITM puts when rates are high.** Exercising a deep ITM put gives you the strike price in cash now; the interest on that cash can exceed what is left of the put's time value.
- **Calls without dividends: never.** An American call on a non-dividend stock is worth the same as a European one.

A side effect: a deep ITM **European** put can trade *below* intrinsic value, because nobody can exercise it early to capture the gap.`,
          <BinomialTree />,
          tip('Set the put strike well above the index, a year to expiry and a 10% rate, then switch between European and American. The orange nodes are where exercising beats holding.'),
        ),
        sec('What it means on NSE',
          `On NSE you cannot be assigned early, which makes short spreads and covered calls simpler to manage than in the US. But:

- If you sell a deep ITM option you can still lose when it is exercised **at expiry**.
- Stock options carry dividend risk through the price, not through early exercise: an expected dividend lowers call prices and raises put prices before the ex-date.`,
          ex('Dividend and a call price', `A stock trades at ₹1,000 and will pay a ₹20 dividend before your option expires. The market prices the call as if the stock were worth about ₹980 at expiry (it drops by the dividend on the ex-date). An American call holder might exercise just before the ex-date to keep the dividend; an NSE call holder cannot, so the call simply trades cheaper.`),
        ),
      ],
      mistakes: [
        'Applying US advice ("watch out for early assignment") to NSE positions, where it cannot happen.',
        'Assuming an option can never trade below intrinsic value. A deep ITM European put can, slightly.',
        'Forgetting dividends when selling stock puts or buying stock calls around an ex-date.',
      ],
      takeaways: ['American options can be exercised any day; European only at expiry. All NSE options are European.', 'Early exercise is only rational for calls before a large dividend or for deep ITM puts.', 'Dividends move stock option prices before the ex-date even without early exercise.'],
      quiz: [
        q('An American call on a stock that pays no dividends should be exercised early…', ['Whenever it is deep ITM', 'Never: it is worth the same as the European call', 'On the last Monday', 'When IV falls'], 1, 'Without dividends there is no benefit to exercising early, so the early-exercise right is worthless.'),
        q('Which option might trade slightly below intrinsic value?', ['A deep ITM European put', 'An American call', 'An OTM call', 'Any ATM option'], 0, 'Nobody can exercise the European put early to capture intrinsic value, and the strike is received only at expiry.'),
        q('Can you be assigned on a short NIFTY call before expiry day?', ['Yes, at any time', 'No: NSE options are European', 'Only on Fridays', 'Only if it is ITM by 1%'], 1, 'European options can only be exercised at expiry, so early assignment cannot happen.'),
        q('A large expected dividend makes a stock\'s calls…', ['More expensive', 'Cheaper', 'Unaffected', 'Untradeable'], 1, 'The share price is expected to drop by the dividend on the ex-date, so calls are worth less.'),
      ],
    },
    legacy('liquidity', {
      title: 'Order types, liquidity and execution',
      terms: ['Bid', 'Ask', 'Bid-ask spread', 'Market order', 'Limit order', 'Stop-loss order', 'Slippage', 'Market depth'],
      mistakes: [
        'Using market orders in illiquid strikes and paying several rupees of slippage per unit.',
        'Placing a stop-loss order and assuming it will fill at the trigger price in a fast move.',
        'Ignoring the visible depth: a 10-lot order in a strike showing 2 lots on the offer will move the price.',
      ],
      quiz: [
        q('Bid ₹120.00, ask ₹120.40 on a NIFTY option. A sensible buy limit price is…', ['₹125', 'Around ₹120.20, near the mid', '₹110', 'A market order is always best'], 1, 'A limit near the mid gives a good chance of fill without paying the full spread.'),
        q('An SL order with trigger ₹80 and limit ₹78 on a long option: in a gap to ₹70 it…', ['Fills at ₹80', 'Fills at ₹78', 'May not fill at all', 'Fills at ₹70 automatically'], 2, 'A stop-loss limit becomes a limit order at ₹78; if the price is already below, it may sit unfilled.'),
      ],
    }),
    {
      id: 'margin-basics',
      title: 'Margin: what buyers and sellers must pay',
      minutes: 9,
      summary: 'Why buyers pay only the premium, why sellers post lakhs of rupees, what SPAN and exposure margin are, and how hedges cut margin.',
      terms: ['Margin', 'SPAN margin', 'Exposure margin', 'Mark to market', 'Margin call', 'Hedge benefit'],
      sections: [
        sec('Buyers pay premium, sellers post margin',
          `An option **buyer**'s worst case is losing the premium, so the premium paid in full is all the exchange asks for. An option **seller**'s worst case can be many times the premium, so the clearing corporation demands **margin**: money (or approved securities) set aside to cover a bad day.

Seller margin has two main parts:

- **SPAN margin** (Standard Portfolio Analysis of Risk): the worst one-day loss across a set of price and volatility scenarios for the whole portfolio.
- **Exposure margin**: an extra buffer on top, set as a percentage of contract value.

SEBI also requires the full margin to be in place **upfront** and checks it during the day (peak margin), and on expiry day extra margin applies to short options.`,
        ),
        sec('How hedging changes margin',
          `SPAN looks at the whole portfolio. A short call on its own has unlimited risk, so it needs a large margin. Add a long call further out and the worst case is now capped; the margin falls sharply. That is why most professionals sell **spreads** rather than naked options.`,
          <MarginCompare />,
          ex('Rough numbers', `With NIFTY around 24,000, selling one naked ATM NIFTY option has typically needed well over **₹1 lakh** of margin, while the same short option inside a 200-point spread often needs a fraction of that. Exact figures change daily with volatility and SEBI rules, so always use your broker's margin calculator before placing the trade.`),
        ),
        sec('Mark to market and margin calls',
          `Futures and short options are **marked to market**: each evening gains and losses are settled in cash. If losses eat into your margin, you get a **margin call**: add funds or the broker reduces the position, often at the worst moment. Keep a cash buffer beyond the minimum.`,
          warn('Margin is not the most you can lose. A short option can lose several times its margin in a gap, as many traders found on sharp event days.'),
        ),
      ],
      mistakes: [
        'Treating margin as the maximum loss on a short option.',
        'Using all available margin: a small adverse move then forces liquidation.',
        'Forgetting that margins rise when volatility rises, exactly when positions are already hurting.',
        'Placing a hedge leg after the short leg; place the protective (long) leg first so the short gets the margin benefit.',
      ],
      takeaways: ['Option buyers pay the full premium; sellers post SPAN + exposure margin.', 'Hedged positions (spreads) need far less margin than naked shorts.', 'Margin is a deposit, not a loss limit; keep a cash buffer.'],
      quiz: [
        q('An option buyer\'s required margin is…', ['SPAN + exposure', 'The full premium', 'Zero', '20% of contract value'], 1, 'The buyer\'s maximum loss is the premium, so the full premium is collected upfront.'),
        q('Why does a bear call spread need less margin than a naked short call?', ['Spreads are tax-free', 'The long call caps the worst-case loss', 'Exchanges prefer spreads', 'It has less theta'], 1, 'SPAN measures portfolio worst case; the long call limits it.'),
        q('Margin requirements usually rise when…', ['Volatility rises', 'Volatility falls', 'Expiry is far away', 'You buy options'], 0, 'SPAN scenarios scale with volatility, so margins rise in turbulent markets.'),
        q('What is the safest order to enter a credit spread?', ['Sell the short leg first', 'Buy the long (protective) leg first', 'Both as market orders at once', 'It does not matter'], 1, 'Buying the hedge first means you are never naked short, and the margin benefit applies when the short is placed.'),
      ],
    },
    legacy('chain', {
      terms: ['Option chain', 'Open interest', 'Implied volatility', 'LTP'],
      demo: { at: 60, label: 'Open the recorded chain at 12:19' },
      mistakes: [
        'Reading the last traded price as the current price. In thin strikes the LTP can be minutes or hours old: look at bid and ask.',
        'Comparing premiums across strikes without looking at IV; a higher premium does not mean a more expensive option.',
        'Scanning only one side of the chain. Calls and puts together tell you where the market sees support and resistance.',
      ],
      quiz: [
        q('On the recorded chain, the 23,150 CE shows the same LTP all day. Most likely…', ['It is perfectly priced', 'It did not trade, so the LTP is stale', 'NIFTY did not move', 'It is a data error in all chains'], 1, 'Deep ITM strikes trade rarely; their last price can be hours old.'),
        q('Where is the ATM strike on a chain?', ['The strike with the highest OI', 'The strike closest to the current index level', 'The cheapest strike', 'The strike with the highest IV'], 1, 'ATM is simply the strike nearest the underlying price.'),
      ],
    }),
    legacy('oi', {
      terms: ['Open interest', 'Put-call ratio (PCR)', 'Max pain', 'Volume'],
      mistakes: [
        'Reading high call OI as "resistance" with certainty. OI shows positions, not intentions, and can be hedged elsewhere.',
        'Treating PCR as a timing signal. It drifts with hedging demand and changes meaning across expiries.',
        'Believing the index must settle at max pain. It is a tendency at best, often wrong.',
      ],
      quiz: [
        q('Open interest rises while price rises. A common reading is…', ['Shorts covering', 'New positions being added', 'Expiry is today', 'Nothing can be inferred'], 1, 'Rising OI means new contracts are being created; with rising price, new longs (or new short puts) are entering.'),
        q('Why can PCR be misleading?', ['It ignores puts', 'Institutions buy puts to hedge portfolios, inflating put OI regardless of their view', 'It is calculated weekly', 'It only uses volume'], 1, 'Put OI includes large hedges, so a high PCR is not simply bullish or bearish.'),
      ],
    }),
  ],
};
