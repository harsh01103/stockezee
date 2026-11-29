import { CandleAnatomy, CandleBuilder, PatternGallery } from '@/features/demo/academy/Candles';
import { Glossary, RiskToolkit } from '@/features/demo/academy/OptionsLessons';
import { B, Example, Formula, H, OL, P, Table, TerminalLink, Tip, UL, Warn, type Module } from './types';
import { ChargesCalc, ExpectancySim, ExpirySettlement, MarginCompare, MaxPainChart, OrderTypesSim, PlanChecklist } from './widgets/Practical';
import { StrategyBuilder } from './widgets/StrategyBuilder';

export const MARKET: Module = {
  id: 'm4',
  title: 'Reading the market',
  level: 'Intermediate',
  blurb: 'The option chain, open interest, liquidity, order types and charts.',
  lessons: [
    {
      id: 'chain',
      title: 'Reading the option chain',
      minutes: 7,
      summary: 'Every column of the chain and how professionals scan it in seconds.',
      sections: [
        {
          title: 'Layout of the chain',
          body: (ctx) => (
            <>
              <P>The <B>option chain</B> lists every strike for one expiry. Calls are on the left, puts on the right, strikes down the middle. The row nearest the index is the <B>ATM</B> strike; ITM cells are usually shaded.</P>
              <Table head={['Column', 'What it tells you']} rows={[
                ['LTP', 'Last traded price: what the contract last changed hands at'],
                ['Chg / Chg%', 'Change versus the reference price (previous close; in this replay, the session open)'],
                ['OI', 'Open interest: contracts outstanding right now'],
                ['OI change', 'How many contracts were added or closed today'],
                ['Volume', 'Contracts traded today (liquidity)'],
                ['IV', 'Implied volatility solved from the LTP'],
                ['Bid / Ask', 'Best prices to sell / buy right now; the gap is the spread'],
                ['Greeks', 'Delta, gamma, theta, vega for each contract'],
              ]} />
              <TerminalLink ctx={ctx}>Open the chain in the trading terminal</TerminalLink>
            </>
          ),
        },
        {
          title: 'A 20-second scan',
          body: () => (
            <>
              <OL items={[
                'Find the ATM strike and note the ATM straddle price: that is the move the market expects.',
                'Look for the biggest call OI above spot (likely resistance) and the biggest put OI below (likely support).',
                'Check OI change: where are new positions being built today?',
                'Glance at IV across strikes: is the skew steeper than usual (fear) or flat (complacency)?',
                'Only trade strikes with healthy volume and tight spreads.',
              ]} />
              <Tip>Beginners usually start with ATM or one strike OTM: affordable, responsive and liquid.</Tip>
            </>
          ),
        },
      ],
      takeaways: ['Calls left, puts right, ATM in the middle.', 'Straddle price = expected move; OI walls = potential support/resistance.', 'Liquidity first: trade where volume and spreads are healthy.'],
      quiz: [
        { q: 'In a standard option chain, calls are listed…', options: ['On the right', 'On the left', 'Below puts', 'Only in a separate tab'], answer: 1, why: 'By convention calls are on the left and puts on the right of the strike column.' },
        { q: 'Largest call OI sits at 24,300 with NIFTY at 24,050. Traders often read 24,300 as…', options: ['Support', 'Resistance', 'Max pain', 'The ATM strike'], answer: 1, why: 'Heavy call writing above the market is commonly read as a ceiling.' },
        { q: 'What does the gap between bid and ask represent?', options: ['Brokerage', 'The spread: an implicit cost', 'Theta', 'Margin'], answer: 1, why: 'Crossing the spread is a hidden cost on every trade.' },
      ],
    },
    {
      id: 'oi',
      title: 'Open interest, PCR and max pain',
      minutes: 9,
      summary: 'What OI really is, the four price–OI combinations, put-call ratio and max pain.',
      sections: [
        {
          title: 'Open interest vs volume',
          body: () => (
            <>
              <P><B>Volume</B> counts contracts traded today. <B>Open interest</B> counts contracts still open. When a new buyer and a new seller trade, OI rises by one. When an existing buyer sells to an existing seller who is closing, OI falls. When positions just change hands, OI is unchanged.</P>
              <Table head={['Price', 'OI', 'Common reading']} rows={[
                ['↑', '↑', 'Long build-up: new buyers entering'],
                ['↓', '↑', 'Short build-up: new sellers entering'],
                ['↑', '↓', 'Short covering: sellers exiting'],
                ['↓', '↓', 'Long unwinding: buyers exiting'],
              ]} />
              <Warn>These readings apply most cleanly to futures. For options, a rise in call OI could be new buyers or new writers, so combine it with price change and IV before concluding anything.</Warn>
            </>
          ),
        },
        {
          title: 'Put-call ratio',
          body: () => (
            <>
              <Formula note="usually computed on open interest">PCR = total put OI ÷ total call OI</Formula>
              <P>A PCR above 1 means more puts are open than calls. Because much index-option OI is <i>written</i> (sold), a high PCR is often read as put writers being confident of a floor, i.e. supportive. Extreme readings in either direction are sometimes treated as contrarian signals. PCR is a sentiment gauge, not a timing tool.</P>
            </>
          ),
        },
        {
          title: 'Max pain',
          body: ({ lab }) => (
            <>
              <P><B>Max pain</B> is the expiry level at which the total payout to option buyers (across all strikes) would be smallest, i.e. where writers keep the most premium. Some traders expect the index to gravitate there near expiry.</P>
              <MaxPainChart lab={lab} />
            </>
          ),
        },
      ],
      takeaways: ['OI = open contracts; volume = contracts traded today.', 'Price + OI direction suggests who is acting.', 'PCR and max pain are context, not signals.'],
      quiz: [
        { q: 'Price falls and OI rises. The usual reading is…', options: ['Long build-up', 'Short build-up', 'Short covering', 'Long unwinding'], answer: 1, why: 'Falling price with new positions suggests fresh short positions.' },
        { q: 'PCR is calculated as…', options: ['Call OI ÷ put OI', 'Put OI ÷ call OI', 'Put volume − call volume', 'IV of puts ÷ IV of calls'], answer: 1, why: 'PCR = put open interest divided by call open interest.' },
        { q: 'Max pain is the expiry level where…', options: ['Buyers make the most', 'Total option-buyer payout is lowest', 'IV is highest', 'Volume is highest'], answer: 1, why: 'It minimises the aggregate intrinsic value paid to option holders.' },
      ],
    },
    {
      id: 'liquidity',
      title: 'Liquidity, orders and execution',
      minutes: 8,
      summary: 'Bid/ask, market depth, slippage and when to use market, limit, SL and SL-M orders.',
      sections: [
        {
          title: 'Bid, ask and depth',
          body: () => (
            <>
              <P>The <B>bid</B> is the highest price someone will pay; the <B>ask</B> (offer) is the lowest price someone will sell at. <B>Market depth</B> shows the next few levels on each side with their quantities. Liquid ATM NIFTY options often trade with a spread of a few paise; far OTM strikes or illiquid stock options can have spreads of several rupees.</P>
              <Example>Bid ₹99.50, ask ₹101.00 on a stock option with a lot of 500 units. Buying at the ask and immediately selling at the bid loses ₹1.50 × 500 = <B>₹750</B> before any brokerage.</Example>
            </>
          ),
        },
        {
          title: 'Order types',
          body: () => (
            <>
              <Table head={['Order', 'What it does', 'Use when']} rows={[
                ['Market', 'Fills now at the best available price', 'Liquid contracts and urgency; dangerous in thin markets'],
                ['Limit', 'Fills only at your price or better', 'Default for options: you control the price'],
                ['SL (stop-loss limit)', 'When the trigger trades, places a limit order', 'Exits with price control (may not fill in a fast move)'],
                ['SL-M (stop-loss market)', 'When the trigger trades, places a market order', 'Guaranteed exit, uncertain price'],
                ['Bracket / OCO', 'Entry with an attached stop-loss and target; one cancels the other', 'Pre-planned exits'],
              ]} />
              <P>Move the lines below and see how the same price path produces different outcomes depending on your levels.</P>
              <OrderTypesSim />
            </>
          ),
        },
        {
          title: 'Execution habits',
          body: (ctx) => (
            <>
              <UL items={['Prefer limit orders; place them at or near the mid-price.', 'Avoid market orders in illiquid strikes or in the first minutes after the open.', 'Size down in contracts where your order would be a large share of the visible depth.', 'Set stop-losses as orders, not intentions: in a fast market you will not react in time.']} />
              <TerminalLink ctx={ctx}>Practise limit, SL and bracket orders in the terminal</TerminalLink>
            </>
          ),
        },
      ],
      takeaways: ['Spread = hidden cost; trade liquid strikes.', 'Limit orders control price; SL-M orders guarantee an exit.', 'Bracket orders make exits automatic.'],
      quiz: [
        { q: 'Which order guarantees an exit once the trigger is hit, but not the price?', options: ['Limit', 'SL', 'SL-M', 'GTT limit'], answer: 2, why: 'SL-M sends a market order when triggered.' },
        { q: 'A buy limit at ₹95 when the option trades at ₹100 will…', options: ['Fill immediately at ₹100', 'Wait until the price falls to ₹95 or lower', 'Be rejected', 'Fill at ₹95 immediately'], answer: 1, why: 'A buy limit fills only at your price or better.' },
        { q: 'Why are market orders risky in illiquid options?', options: ['They are not allowed', 'They can fill far from the last price', 'They incur double brokerage', 'They expire faster'], answer: 1, why: 'With thin depth, a market order can sweep several price levels.' },
      ],
    },
    {
      id: 'candles',
      title: 'Candlesticks for option traders',
      minutes: 8,
      summary: 'Open, high, low, close, body and wicks, plus trend, support and resistance.',
      sections: [
        { title: 'Anatomy of a candle', body: () => <CandleAnatomy /> },
        {
          title: 'Build your own candle',
          body: () => (
            <>
              <P>Move the four sliders. The panel tells you what a trader would read from the shape. Try making a candle with a tiny body and a long lower wick.</P>
              <CandleBuilder />
            </>
          ),
        },
        {
          title: 'Trend, support and resistance',
          body: () => (
            <>
              <P>A single candle is a word; the trend is the sentence. <B>Higher highs and higher lows</B> make an uptrend; <B>lower highs and lower lows</B> a downtrend. Levels where price keeps turning are <B>support</B> (below) and <B>resistance</B> (above). For option traders, the chart answers the "which direction and how far" half of the question; IV and the Greeks answer the "which instrument" half.</P>
              <Tip>No pattern predicts anything alone. Professionals combine candle shape + trend + a level + a risk limit.</Tip>
            </>
          ),
        },
      ],
      takeaways: ['Body = open-to-close; wicks = rejected prices.', 'Trend = sequence of highs and lows.', 'Charts suggest direction; options choose the instrument.'],
      quiz: [
        { q: 'A long lower wick usually means…', options: ['Sellers stayed in control', 'Lower prices were rejected', 'No trading happened', 'The candle is bearish'], answer: 1, why: 'Price went down but buyers pushed it back up.' },
        { q: 'Higher highs and higher lows define…', options: ['A downtrend', 'A range', 'An uptrend', 'A reversal'], answer: 2, why: 'That is the textbook definition of an uptrend.' },
        { q: 'A candle with a large green body and tiny wicks shows…', options: ['Indecision', 'Strong buying through the period', 'A doji', 'Selling pressure'], answer: 1, why: 'Buyers controlled the whole period: conviction.' },
      ],
    },
    {
      id: 'patterns',
      title: 'Candle patterns on the real day',
      minutes: 6,
      summary: 'Doji, hammer, shooting star, engulfing, marubozu, found on the recorded session.',
      sections: [
        {
          title: 'Seven patterns that matter',
          body: ({ jumpTo }) => (
            <>
              <P>Each card explains the psychology and how traders use it. The button jumps the replay to an example from the recorded day so you can see it in context (turn on <B>Candle patterns</B> in the chart's Indicators menu).</P>
              <PatternGallery onJump={jumpTo} />
              <Tip>Patterns are probabilities, not promises. On the replay, check how many hammers were followed by a rise. You will find some that were not.</Tip>
            </>
          ),
        },
      ],
      takeaways: ['Patterns describe a battle between buyers and sellers.', 'Context (trend, level) decides whether a pattern matters.', 'Always pair a pattern with a stop-loss.'],
      quiz: [
        { q: 'A hammer is most meaningful…', options: ['At the top of an uptrend', 'After a decline, near support', 'In the middle of a range', 'Anywhere'], answer: 1, why: 'A hammer signals rejection of lower prices, most useful after a fall.' },
        { q: 'A bearish engulfing candle…', options: ['Is fully inside the previous candle', 'Has a red body that covers the previous green body', 'Has no body', 'Always appears at lows'], answer: 1, why: 'Its red body engulfs the prior green body: sellers overwhelmed buyers.' },
        { q: 'What does a doji signal?', options: ['Strong trend', 'Indecision', 'Guaranteed reversal', 'Low volume'], answer: 1, why: 'Open ≈ close: neither side won.' },
      ],
    },
  ],
};

export const STRATEGIES: Module = {
  id: 'm5',
  title: 'Strategies',
  level: 'Advanced',
  blurb: 'Directional, income, volatility and hedging strategies, built leg by leg.',
  lessons: [
    {
      id: 'directional',
      title: 'Directional strategies and vertical spreads',
      minutes: 10,
      summary: 'Long calls/puts, debit spreads and credit spreads: trading a view with defined risk.',
      sections: [
        {
          title: 'Single options vs spreads',
          body: () => (
            <>
              <P>A naked long call is the simplest bullish trade, but you pay full time value and need a big move. A <B>vertical spread</B> buys one option and sells another of the same type and expiry at a different strike. Selling the second option reduces cost and theta, in exchange for capping the profit.</P>
              <Table head={['Strategy', 'Legs', 'Cash', 'Best when']} rows={[
                ['Bull call spread', 'Buy lower CE, sell higher CE', 'Debit', 'Moderately bullish, IV normal/low'],
                ['Bear put spread', 'Buy higher PE, sell lower PE', 'Debit', 'Moderately bearish'],
                ['Bull put spread', 'Sell higher PE, buy lower PE', 'Credit', 'Mildly bullish / neutral, IV high'],
                ['Bear call spread', 'Sell lower CE, buy higher CE', 'Credit', 'Mildly bearish / neutral, IV high'],
              ]} />
              <Formula note="for vertical spreads, per unit">Max profit (debit spread) = width − net debit &nbsp;·&nbsp; Max loss (credit spread) = width − net credit</Formula>
            </>
          ),
        },
        {
          title: 'Build them',
          body: () => <StrategyBuilder compact presets={['long-call', 'long-put', 'bull-call', 'bear-put', 'bull-put', 'bear-call']} initial="bull-call" />,
        },
        {
          title: 'Choosing strikes',
          body: () => (
            <>
              <UL items={[
                <><B>Narrow spreads</B> cost less and risk less, but cap gains early.</>,
                <><B>Buying ITM, selling OTM</B> raises the probability of profit at a higher cost.</>,
                <><B>Credit spreads</B> win if the market does <i>not</i> reach your short strike: they profit from time decay.</>,
                <><B>Rule:</B> pick the short strike at a level you believe will hold (a support/resistance or OI wall).</>,
              ]} />
              <Example>NIFTY 24,000. Buy 24,000 CE at ₹150, sell 24,100 CE at ₹105. Net debit ₹45. Max profit = 100 − 45 = ₹55 per unit (₹3,575 per lot) above 24,100. Max loss = ₹45 (₹2,925) below 24,000. Breakeven 24,045.</Example>
            </>
          ),
        },
      ],
      takeaways: ['Spreads trade some upside for lower cost and theta.', 'Debit spreads need movement; credit spreads profit from time.', 'Max loss and max profit are known in advance.'],
      quiz: [
        { q: 'Bull call spread: buy 24,000 CE at ₹150, sell 24,200 CE at ₹70. Max profit per unit?', options: ['₹80', '₹120', '₹200', 'Unlimited'], answer: 1, why: 'Width 200 − net debit 80 = ₹120.' },
        { q: 'A bear call spread is entered for a…', options: ['Net debit', 'Net credit', 'Zero cost', 'Margin refund'], answer: 1, why: 'You sell the lower (more expensive) call and buy the higher one: net credit.' },
        { q: 'Compared with a naked long call, a bull call spread has…', options: ['Unlimited profit', 'Lower cost and capped profit', 'Higher theta cost', 'Unlimited loss'], answer: 1, why: 'The short call reduces cost and theta but caps the upside.' },
      ],
    },
    {
      id: 'neutral',
      title: 'Range-bound and income strategies',
      minutes: 10,
      summary: 'Short straddles and strangles, iron condors, iron butterflies and butterflies.',
      sections: [
        {
          title: 'Getting paid for nothing happening',
          body: () => (
            <>
              <P>When you expect a range, you can <B>sell</B> time value and let theta work. The danger is the tail: a large move against short options. Professional premium sellers almost always define their risk.</P>
              <Table head={['Strategy', 'Structure', 'Risk', 'Profit zone']} rows={[
                ['Short straddle', 'Sell ATM CE + ATM PE', 'Unlimited', 'Narrow, centred on strike'],
                ['Short strangle', 'Sell OTM CE + OTM PE', 'Unlimited', 'Wider'],
                ['Iron condor', 'Short strangle + further OTM wings bought', 'Defined', 'Between short strikes'],
                ['Iron butterfly', 'Short straddle + wings bought', 'Defined', 'Narrow, higher credit'],
                ['Long butterfly', 'Buy 1 lower, sell 2 middle, buy 1 upper', 'Small debit', 'Peak at middle strike'],
              ]} />
            </>
          ),
        },
        {
          title: 'Build them',
          body: () => <StrategyBuilder compact presets={['short-straddle', 'short-strangle', 'iron-condor', 'iron-fly', 'butterfly']} initial="iron-condor" />,
        },
        {
          title: 'Managing neutral trades',
          body: () => (
            <>
              <UL items={['Enter when IV is relatively high so you collect more premium.', 'Many traders close at 50–70% of max profit rather than holding to expiry, cutting gamma risk.', 'Have a rule for when a short strike is tested: close, roll the untested side closer, or convert to a defined-risk spread.', 'Avoid holding naked short options through big scheduled events.']} />
              <Warn title="Tail risk">A short strangle can make small profits for months and lose them all in one gap. Defined-risk versions (iron condor) give up some credit to make survival certain.</Warn>
            </>
          ),
        },
      ],
      takeaways: ['Neutral strategies sell time value.', 'Wings turn unlimited risk into defined risk.', 'Take profits early and have a plan for tested strikes.'],
      quiz: [
        { q: 'An iron condor is…', options: ['Long straddle + short wings', 'Short strangle + long further-OTM wings', 'Two long calls', 'A calendar spread'], answer: 1, why: 'Selling a strangle and buying protection further out defines the risk.' },
        { q: 'Short strangle: what happens if NIFTY stays between the strikes until expiry?', options: ['Max loss', 'Keep the full premium', 'Break-even', 'Assignment of futures'], answer: 1, why: 'Both options expire worthless and you keep the credit.' },
        { q: 'Which Greek profile does an iron condor have at entry?', options: ['Long gamma, short theta', 'Short gamma, long theta, short vega', 'Long vega', 'Zero theta'], answer: 1, why: 'Net short options: earns theta, loses on big moves and IV spikes.' },
      ],
    },
    {
      id: 'volatile',
      title: 'Volatility strategies',
      minutes: 8,
      summary: 'Long straddles and strangles for big moves, and calendar spreads for time.',
      sections: [
        {
          title: 'Betting on movement',
          body: () => (
            <>
              <P>A <B>long straddle</B> (buy ATM call + put) profits if the market moves far in <i>either</i> direction. A <B>long strangle</B> uses OTM strikes: cheaper, but needs a bigger move. Both are long gamma and long vega, and both bleed theta every day.</P>
              <Formula note="long straddle">Breakevens = strike ± total premium paid</Formula>
              <StrategyBuilder compact presets={['long-straddle', 'long-strangle', 'calendar']} initial="long-straddle" />
            </>
          ),
        },
        {
          title: 'Calendar spreads',
          body: () => (
            <>
              <P>A <B>calendar spread</B> sells a near-expiry option and buys the same strike in a later expiry. The near option decays faster, so if the market stays close to the strike, the spread gains value. It is long vega (the longer option carries more vega) and does best when the market is quiet <i>now</i> but IV holds up.</P>
              <Tip>In the builder above, pick Calendar spread and drag "Days pass" toward 7. The purple curve (before the near expiry) forms a tent around the strike.</Tip>
            </>
          ),
        },
      ],
      takeaways: ['Straddles/strangles profit from large moves or rising IV.', 'They pay theta every day.', 'Calendars profit from faster decay in the near month.'],
      quiz: [
        { q: 'Long 24,000 straddle bought for ₹300 total. Breakevens at expiry?', options: ['23,700 and 24,300', '23,850 and 24,150', '24,000 only', '23,400 and 24,600'], answer: 0, why: 'Strike ± total premium: 24,000 ± 300.' },
        { q: 'Long strangle vs long straddle:', options: ['Strangle costs more', 'Strangle is cheaper but needs a bigger move', 'They are identical', 'Strangle has unlimited loss'], answer: 1, why: 'OTM options are cheaper, so breakevens sit further away.' },
        { q: 'A calendar spread is typically…', options: ['Short vega', 'Long vega', 'Vega neutral', 'Unrelated to IV'], answer: 1, why: 'The longer-dated long option carries more vega than the short near-dated one.' },
      ],
    },
    {
      id: 'hedging',
      title: 'Hedging: protective puts, covered calls, collars',
      minutes: 8,
      summary: 'Using options to protect a portfolio and generate income on holdings.',
      sections: [
        {
          title: 'Three classic hedges',
          body: () => (
            <>
              <Table head={['Strategy', 'Structure', 'Effect']} rows={[
                ['Protective put', 'Own underlying + buy put', 'Floor on losses, full upside minus premium'],
                ['Covered call', 'Own underlying + sell OTM call', 'Income now, upside capped at the strike'],
                ['Collar', 'Own underlying + buy put + sell call', 'Cheap or zero-cost protection, capped upside'],
              ]} />
              <P>Here the underlying is represented by a futures leg (FUT).</P>
              <StrategyBuilder compact presets={['protective-put', 'covered-call', 'collar', 'synthetic-long']} initial="protective-put" />
            </>
          ),
        },
        {
          title: 'Hedging a real portfolio with NIFTY puts',
          body: () => (
            <>
              <P>A diversified stock portfolio tends to move with the index, scaled by its <B>beta</B>. To hedge, size the puts to the portfolio's beta-adjusted value.</P>
              <Formula>Lots to hedge ≈ (portfolio value × beta) ÷ (NIFTY level × lot size)</Formula>
              <Example>₹30 lakh portfolio, beta 1.1, NIFTY 24,000, lot 65: 30,00,000 × 1.1 ÷ (24,000 × 65) ≈ <B>2.1 lots</B> of puts.</Example>
              <Tip>Hedges cost money most of the time, by design. Judge them like insurance: by what they prevent, not by whether they paid out this month.</Tip>
            </>
          ),
        },
      ],
      takeaways: ['Protective put = insurance on holdings.', 'Covered call = income for capped upside.', 'Size index hedges by beta-adjusted value.'],
      quiz: [
        { q: 'A covered call is…', options: ['Long underlying + short call', 'Short underlying + long call', 'Long call + long put', 'Two short calls'], answer: 0, why: 'You own the underlying and sell a call against it.' },
        { q: 'A zero-cost collar typically funds the put by…', options: ['Buying a call', 'Selling a call', 'Selling the underlying', 'Paying margin'], answer: 1, why: 'Premium from a sold call pays for the bought put.' },
        { q: '₹20 lakh portfolio, beta 1.0, NIFTY 25,000, lot 65. About how many lots of puts hedge it?', options: ['0.5', '1.2', '3', '12'], answer: 1, why: '20,00,000 ÷ (25,000 × 65) ≈ 1.23 lots.' },
      ],
    },
    {
      id: 'advanced',
      title: 'Ratio spreads, adjustments and rolling',
      minutes: 9,
      summary: 'Ratio spreads, and what to do when a trade goes against you.',
      sections: [
        {
          title: 'Ratio spreads',
          body: () => (
            <>
              <P>A <B>ratio spread</B> buys and sells unequal quantities, e.g. buy 1 ATM call, sell 2 OTM calls. It can be entered for little or no cost and profits most if the market drifts to the short strike, but a large rally leaves you net short calls with unlimited risk.</P>
              <StrategyBuilder compact presets={['call-ratio', 'butterfly']} initial="call-ratio" />
            </>
          ),
        },
        {
          title: 'Adjusting positions',
          body: () => (
            <>
              <UL items={[
                <><B>Rolling up/down:</B> close the current strike and open one closer to the market (to lock gains) or further away (to buy room).</>,
                <><B>Rolling out:</B> close this expiry and reopen in the next one, collecting more time value. It buys time, not certainty.</>,
                <><B>Converting:</B> add a long option to turn a naked short into a spread (defines risk), or sell an option against a long one to reduce cost.</>,
                <><B>Delta adjusting:</B> add futures or options to bring net delta back toward your intended exposure.</>,
              ]} />
              <Warn>Adjusting is not a way to avoid taking losses. If the original reason for the trade is gone, closing is usually the best adjustment.</Warn>
            </>
          ),
        },
      ],
      takeaways: ['Ratio spreads are cheap but carry naked risk on one side.', 'Rolling trades time or distance for cost.', 'The best adjustment is often closing the trade.'],
      quiz: [
        { q: 'Buy 1 ATM call, sell 2 OTM calls. Biggest risk?', options: ['A large fall', 'A large rally', 'Time decay', 'IV falling'], answer: 1, why: 'Above the short strike you are net short one call: unlimited upside risk.' },
        { q: '"Rolling out" a short option means…', options: ['Closing it for good', 'Moving it to a later expiry', 'Doubling the size', 'Exercising it'], answer: 1, why: 'Close the current expiry and reopen in a later one.' },
        { q: 'Adding a long OTM call to a naked short call…', options: ['Increases risk', 'Defines the maximum loss', 'Removes all theta', 'Makes it a straddle'], answer: 1, why: 'It converts the naked short into a bear call spread.' },
      ],
    },
    {
      id: 'builder',
      title: 'Strategy lab: choose by view and volatility',
      minutes: 10,
      summary: 'Every strategy in one builder, and a framework for choosing between them.',
      sections: [
        {
          title: 'The selection matrix',
          body: () => (
            <>
              <P>Choose a strategy from two questions: <B>what is my view?</B> and <B>are options cheap or expensive (IV)?</B></P>
              <Table head={['View', 'IV low → buy premium', 'IV high → sell premium (defined risk)']} rows={[
                ['Bullish', 'Long call, bull call spread', 'Bull put spread, short put (hedged)'],
                ['Bearish', 'Long put, bear put spread', 'Bear call spread'],
                ['Range-bound', 'Long butterfly, calendar', 'Iron condor, iron butterfly'],
                ['Big move, unsure direction', 'Long straddle / strangle', 'Usually avoid; consider reverse iron condor'],
              ]} />
            </>
          ),
        },
        {
          title: 'Full strategy builder',
          body: () => (
            <>
              <P>Pick any preset, edit legs, add your own, and change IV and time to see how the risk profile evolves.</P>
              <StrategyBuilder />
            </>
          ),
        },
      ],
      takeaways: ['View + IV determine the strategy family.', 'Prefer defined risk when selling premium.', 'Always know max loss, breakevens and Greeks before entering.'],
      quiz: [
        { q: 'You are mildly bullish and IV is very high. Which fits best?', options: ['Long call', 'Bull put spread', 'Long straddle', 'Long strangle'], answer: 1, why: 'A credit spread sells expensive premium with defined risk in the direction of your view.' },
        { q: 'You expect a big move but don\'t know the direction, and IV is low.', options: ['Iron condor', 'Long straddle', 'Covered call', 'Bear call spread'], answer: 1, why: 'Long straddles buy movement; low IV makes them cheaper.' },
        { q: 'Before any options trade you should know…', options: ['Only the premium', 'Max loss, breakeven(s) and Greeks', 'Only the strike', 'Only the expiry'], answer: 1, why: 'These define the trade\'s risk and what has to happen for it to work.' },
      ],
    },
  ],
};

export const RISK: Module = {
  id: 'm6',
  title: 'Risk, costs & expiry',
  level: 'Advanced',
  blurb: 'Position sizing, margins, charges, expiry mechanics and the trader\'s mindset.',
  lessons: [
    {
      id: 'risk',
      title: 'Position sizing and stop-losses',
      minutes: 9,
      summary: 'Risk per trade, expectancy, and why survival beats brilliance.',
      sections: [
        {
          title: 'Three rules',
          body: ({ lab }) => (
            <>
              <P>Most traders do not fail because they pick the wrong direction; they fail because of size, costs and not having an exit.</P>
              <OL items={[<><B>Risk a small fixed share of capital per trade</B> (1–2%).</>, <><B>Decide the exit before the entry</B>: where you are wrong, and where you take profit.</>, <><B>Count the costs</B>: brokerage, taxes and the spread are paid on every round trip.</>]} />
              <RiskToolkit lab={lab} />
            </>
          ),
        },
        {
          title: 'Expectancy',
          body: () => (
            <>
              <Formula note="R = the amount risked per trade">Expectancy = win% × average win − loss% × average loss</Formula>
              <P>A strategy with a 40% win rate and winners twice the size of losers has positive expectancy: 0.4 × 2 − 0.6 × 1 = +0.2R per trade. But even a positive edge produces long losing streaks. Position size decides whether you survive them.</P>
              <ExpectancySim />
            </>
          ),
        },
        {
          title: 'Stop-loss methods for options',
          body: () => (
            <>
              <UL items={[
                <><B>Premium-based:</B> exit if the option loses X% (e.g. 30–40%). Simple, but option noise can trigger it.</>,
                <><B>Underlying-based:</B> exit if NIFTY breaks a chart level. Matches your actual thesis.</>,
                <><B>Time-based:</B> exit if the move hasn't happened by a certain time, before theta eats the premium.</>,
                <><B>Defined risk by structure:</B> for spreads, max loss is built in. Size so max loss ≤ your risk per trade.</>,
              ]} />
            </>
          ),
        },
      ],
      takeaways: ['Risk 1–2% per trade.', 'Expectancy, not win rate, determines profitability.', 'Exit rules must be set before entry.'],
      quiz: [
        { q: 'Capital ₹5 lakh, 1% risk, stop-loss risks ₹1,500 per lot. Max lots?', options: ['1', '3', '5', '10'], answer: 1, why: '₹5,000 risk ÷ ₹1,500 per lot = 3.33 → 3 lots.' },
        { q: 'Win rate 35%, average win 3R, average loss 1R. Expectancy?', options: ['−0.30R', '+0.40R', '+1.05R', '0'], answer: 1, why: '0.35 × 3 − 0.65 × 1 = 1.05 − 0.65 = +0.40R.' },
        { q: 'Why can a positive-expectancy trader still blow up?', options: ['Charges are zero', 'Risking too much per trade during a losing streak', 'High win rate', 'Using limit orders'], answer: 1, why: 'Oversizing turns ordinary losing streaks into ruin.' },
      ],
    },
    {
      id: 'costs',
      title: 'Margins, charges and the rules',
      minutes: 9,
      summary: 'Buyer vs seller capital, every charge on a contract note, and India\'s F&O framework.',
      sections: [
        {
          title: 'Buyers pay premium, sellers post margin',
          body: () => (
            <>
              <P>Buyers pay the full premium upfront and can lose no more than that. Sellers must keep <B>margin</B> with the broker, computed by the exchange's risk system (SPAN plus exposure margin). Hedged positions, like spreads, need far less margin than naked shorts.</P>
              <MarginCompare />
            </>
          ),
        },
        {
          title: 'What every trade costs',
          body: () => (
            <>
              <P>A contract note lists: brokerage, <B>Securities Transaction Tax (STT)</B> on the sell side, exchange transaction charges, SEBI turnover fees, stamp duty on the buy side, and GST on brokerage and fees. STT rates are set in the Union Budget and have been raised several times in recent years, so check the current schedule.</P>
              <ChargesCalc />
            </>
          ),
        },
        {
          title: 'India\'s F&O rulebook (overview)',
          body: () => (
            <>
              <P>In late 2024 SEBI tightened rules for index derivatives to curb speculative excess. Key measures included:</P>
              <UL items={['One weekly expiry per exchange (on a single benchmark index).', 'Higher minimum contract size, implemented through larger lot sizes.', 'Upfront collection of option premium from buyers.', 'Extra margin on short options on expiry day, and no calendar-spread margin benefit on expiry day.', 'Intraday monitoring of position limits.']} />
              <P>Exchanges also revise lot sizes and expiry days periodically. Treat any specific number in a course (including this one) as a snapshot and confirm with NSE circulars and your broker.</P>
            </>
          ),
        },
      ],
      takeaways: ['Selling options ties up margin; spreads reduce it.', 'Costs per round trip can be large relative to small premiums.', 'Rules change: verify lot sizes, expiries and taxes.'],
      quiz: [
        { q: 'Which position typically needs the most margin?', options: ['Long call', 'Bull call spread', 'Naked short call', 'Long put'], answer: 2, why: 'Naked shorts have open-ended risk, so the margin requirement is highest.' },
        { q: 'STT on option trades in India is charged mainly…', options: ['On the buy side', 'On the sell side (premium)', 'Only on futures', 'Never'], answer: 1, why: 'STT applies to the premium on sale (and to intrinsic value if exercised).' },
        { q: 'Why do spreads need less margin than naked short options?', options: ['They are illegal to margin', 'The bought leg caps the maximum loss', 'They have no Greeks', 'Brokers like them'], answer: 1, why: 'Defined maximum loss means the risk system requires less margin.' },
      ],
    },
    {
      id: 'expiry',
      title: 'Expiry day, settlement and exercise',
      minutes: 8,
      summary: 'How contracts settle, pin and gamma risk, and the cost of letting options expire ITM.',
      sections: [
        {
          title: 'What happens at expiry',
          body: () => (
            <>
              <ExpirySettlement />
              <UL items={[
                <><B>Index options</B> are cash-settled at intrinsic value using the official closing level.</>,
                <><B>Stock options</B> in India are physically settled: ITM long calls become a share purchase, ITM long puts a share sale, with the full cash or shares required.</>,
                <><B>Exercise costs:</B> letting an ITM option be exercised attracts STT on its intrinsic value, which can be higher than selling it in the market just before expiry. Compare before deciding.</>,
              ]} />
            </>
          ),
        },
        {
          title: 'Expiry-day dynamics',
          body: () => (
            <>
              <UL items={[
                <><B>Gamma explodes</B> for near-ATM options: small index moves cause huge percentage swings.</>,
                <><B>Theta collapses</B> what's left of time value; OTM options race to zero.</>,
                <><B>Pin risk</B>: if the index closes right at your short strike, you don't know until the end whether it settles ITM.</>,
                <><B>Cheap OTM "lottery tickets"</B> look tempting at ₹1–2; most expire worthless.</>,
              ]} />
              <Warn>Expiry-day short straddles look like easy money until one afternoon move wipes out weeks of gains. If you trade expiry, size small and use defined risk.</Warn>
            </>
          ),
        },
      ],
      takeaways: ['Index options settle in cash; stock options by delivery.', 'Expiry brings extreme gamma and theta.', 'Square off rather than letting positions run into settlement surprises.'],
      quiz: [
        { q: 'NIFTY 24,000 CE bought at ₹60, settles at 24,040. Result per unit?', options: ['+₹40', '−₹20', '−₹60', '+₹100'], answer: 1, why: 'Intrinsic 40 − premium 60 = −₹20: ITM but still a loss.' },
        { q: 'Indian stock options that expire ITM are…', options: ['Cash-settled', 'Physically settled', 'Cancelled', 'Rolled automatically'], answer: 1, why: 'Stock F&O moved to physical settlement: shares must be delivered or paid for.' },
        { q: 'On expiry day, gamma for ATM options is…', options: ['Near zero', 'At its highest', 'Negative for buyers', 'Equal to theta'], answer: 1, why: 'Gamma spikes into expiry for at-the-money strikes.' },
      ],
    },
    {
      id: 'psychology',
      title: 'Psychology and your trading plan',
      minutes: 8,
      summary: 'Why most F&O traders lose, common mistakes, and a plan you can follow.',
      sections: [
        {
          title: 'The uncomfortable statistics',
          body: () => (
            <>
              <P>SEBI's studies of individual F&O traders found that the large majority lose money: its 2024 study reported that about <B>9 in 10</B> individual traders made net losses over FY22–FY24, and that trading costs were a meaningful part of those losses. Options are not a shortcut to income. They are a precise tool that rewards preparation and punishes impulse.</P>
            </>
          ),
        },
        {
          title: 'Mistakes that empty accounts',
          body: () => (
            <>
              <Table head={['Mistake', 'Better habit']} rows={[
                ['Buying far OTM options because they are "cheap"', 'Judge by probability (delta) and expected move, not price'],
                ['Averaging down a losing long option', 'Pre-set stop-loss; never add to a losing trade by default'],
                ['Selling naked options for "regular income"', 'Defined-risk structures sized to survive a gap'],
                ['Over-trading to recover losses (revenge trading)', 'Daily loss limit; stop for the day when hit'],
                ['Ignoring IV and events', 'Check IV rank and the calendar before every trade'],
                ['No journal', 'Record entry reason, exit, emotions and lesson for every trade'],
              ]} />
            </>
          ),
        },
        {
          title: 'Your plan and checklist',
          body: (ctx) => (
            <>
              <H>A written plan answers:</H>
              <UL items={['What markets and strategies will I trade, and in what conditions?', 'Maximum risk per trade, per day and per month?', 'Entry rules, exit rules (stop and target) and time rules?', 'How will I review performance each week?']} />
              <PlanChecklist />
              <TerminalLink ctx={ctx}>Run your checklist on a trade in the terminal</TerminalLink>
            </>
          ),
        },
      ],
      takeaways: ['Most individual F&O traders lose: respect the odds.', 'Process beats prediction.', 'A plan, a checklist and a journal are non-negotiable.'],
      quiz: [
        { q: 'According to SEBI\'s 2024 study, roughly what share of individual F&O traders lost money (FY22–FY24)?', options: ['About 1 in 10', 'About half', 'About 9 in 10', 'Almost none'], answer: 2, why: 'SEBI reported that about nine in ten individual traders incurred net losses.' },
        { q: 'You hit your daily loss limit. The disciplined action is…', options: ['Double size to recover', 'Stop trading for the day', 'Switch to OTM options', 'Remove the stop-loss'], answer: 1, why: 'Loss limits exist to stop revenge trading.' },
        { q: 'A cheap ₹2 far-OTM option is…', options: ['A bargain', 'Cheap because it is unlikely to pay off', 'Risk-free', 'Always ITM by expiry'], answer: 1, why: 'Price reflects probability; low-delta options usually expire worthless.' },
      ],
    },
  ],
};

export const CAPSTONE: Module = {
  id: 'm7',
  title: 'Capstone',
  level: 'Capstone',
  blurb: 'Reference glossary, practice missions and the final exam.',
  lessons: [
    {
      id: 'glossary',
      title: 'Glossary',
      minutes: 5,
      summary: 'Every key term in one searchable place.',
      sections: [{ title: 'Search the glossary', body: () => <Glossary /> }],
      takeaways: ['Come back here whenever a term is unclear.'],
      quiz: [],
    },
    {
      id: 'final-exam',
      title: 'Final exam',
      minutes: 15,
      summary: '15 questions across the whole course. Score 80% to earn your certificate.',
      sections: [
        {
          title: 'Before you start',
          body: (ctx) => (
            <>
              <P>The exam covers every module: contracts, pricing, volatility, Greeks, the chain, strategies, risk and expiry. You need <B>12 out of 15</B> to pass. Explanations appear after each answer, so the exam is also a final revision.</P>
              <H>Practice missions (recommended first)</H>
              <OL items={['Buy an ATM call with a bracket (stop-loss and target) and let one exit trigger.', 'Place a limit buy below the market and watch it fill (or not).', 'Build a bull call spread with two orders and read its payoff in the Payoff tab.', 'Sell a strangle, then protect it into an iron condor.', 'Finish the session flat and review your trades.']} />
              <TerminalLink ctx={ctx}>Go to the trading terminal</TerminalLink>
              <Example title="Exam tips">Sketch the payoff before answering strategy questions. For Greek questions, ask "what happens to this position if the market moves / time passes / IV changes?"</Example>
            </>
          ),
        },
      ],
      takeaways: ['You have covered the full options toolkit: now practise it deliberately.'],
      quiz: [
        { q: 'NIFTY 24,100. Which is OTM?', options: ['24,000 CE', '24,200 PE', '24,200 CE', '23,900 CE'], answer: 2, why: 'A call is OTM when its strike is above spot.' },
        { q: '24,000 PE bought at ₹90, NIFTY settles at 23,850. P&L per unit?', options: ['+₹150', '+₹60', '−₹90', '+₹240'], answer: 1, why: 'Intrinsic 150 − 90 = +₹60.' },
        { q: 'Which increases both call and put prices?', options: ['Higher spot', 'Higher strike', 'Higher implied volatility', 'Less time'], answer: 2, why: 'Volatility adds value to both rights.' },
        { q: 'C − P = S − K·e^(−rT) is called…', options: ['Black-Scholes', 'Put-call parity', 'Max pain', 'Delta hedging'], answer: 1, why: 'Put-call parity links calls, puts and the underlying.' },
        { q: 'NIFTY 25,000, IV 16%, 1 year. Approximate 1σ move?', options: ['±400', '±1,600', '±4,000', '±16,000'], answer: 2, why: '25,000 × 0.16 × √1 = 4,000.' },
        { q: 'A long option position always has…', options: ['Positive theta', 'Negative gamma', 'Positive gamma and negative theta', 'Zero vega'], answer: 2, why: 'Buyers are long gamma and pay time decay.' },
        { q: 'Delta 0.6, NIFTY +50 points. Option change per unit?', options: ['+₹30', '+₹50', '+₹0.6', '−₹30'], answer: 0, why: '0.6 × 50 = ₹30.' },
        { q: 'IV crush hurts which position most?', options: ['Short strangle', 'Long straddle', 'Covered call', 'Bear call spread'], answer: 1, why: 'Long straddles are long vega: falling IV reduces their value.' },
        { q: 'Price up, OI up in futures usually signals…', options: ['Short covering', 'Long build-up', 'Long unwinding', 'Short build-up'], answer: 1, why: 'Rising price with new positions = fresh longs.' },
        { q: 'Which order type can fail to fill in a fast-moving market?', options: ['Market', 'SL-M', 'SL (limit)', 'All always fill'], answer: 2, why: 'An SL order becomes a limit order, which may be skipped if price gaps past it.' },
        { q: 'Bear put spread: buy 24,000 PE ₹140, sell 23,800 PE ₹60. Max profit per unit?', options: ['₹80', '₹120', '₹200', '₹140'], answer: 1, why: 'Width 200 − debit 80 = ₹120.' },
        { q: 'Range-bound view, high IV, want defined risk:', options: ['Long straddle', 'Iron condor', 'Naked short strangle', 'Long call'], answer: 1, why: 'Iron condors sell expensive premium with capped losses.' },
        { q: 'Capital ₹10 lakh, 1% risk, ₹2,500 risk per lot. Max lots?', options: ['2', '4', '10', '40'], answer: 1, why: '₹10,000 ÷ ₹2,500 = 4 lots.' },
        { q: 'NIFTY index options settle…', options: ['By delivery of shares', 'In cash at intrinsic value', 'Into futures', 'Never'], answer: 1, why: 'Index options are cash-settled.' },
        { q: 'The most reliable predictor of long-run trading results is…', options: ['Win rate', 'One great trade', 'Positive expectancy with controlled risk', 'Number of trades'], answer: 2, why: 'Expectancy and position sizing decide survival and profitability.' },
      ],
    },
  ],
};
