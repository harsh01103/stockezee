import { ex, formula, q, sec, tip, warn } from '../build';
import { legacy } from './legacy';
import { Table, type Part } from '../types';
import { MonteCarloSim } from '../widgets/MonteCarlo';
import { RealisedVolCompare } from '../widgets/Misc';
import { DeltaHedge } from '../widgets/Practical';
import { SkewViewer, VixCalc, VolCone } from '../widgets/Volatility';
import { VegaEvent } from '../widgets/Pricing';

export const PART9: Part = {
  id: 'p9',
  n: 9,
  title: 'Volatility',
  level: 'Advanced',
  blurb: 'Historical versus implied volatility, volatility cones and skew from recorded data, India VIX, event volatility and trading volatility itself.',
  lessons: [
    legacy('volatility', {
      terms: ['Historical volatility', 'Implied volatility', 'IV rank', 'IV percentile', 'Skew'],
      mistakes: [
        'Comparing IV with historical volatility measured over a different period or with a different method.',
        'Calling IV "high" without comparing it to its own history (IV rank or percentile).',
        'Assuming implied volatility predicts direction: it prices the size of moves, not their sign.',
      ],
      quiz: [
        q('Implied volatility describes…', ['Past price moves', 'The market\'s price for future uncertainty', 'Trading volume', 'Dividends'], 1, 'IV is forward-looking and comes from option prices.'),
        q('IV percentile of 90% means…', ['IV is 90%', 'IV has been lower than now on 90% of past days in the lookback', 'Options are 90% likely to expire ITM', 'Volatility will rise'], 1, 'It ranks today\'s IV against its own history.'),
      ],
    }),
    {
      id: 'vol-cone',
      title: 'Volatility cones from recorded data',
      minutes: 9,
      summary: 'See the range realised volatility has covered over windows of different lengths, and place today\'s implied volatility inside it.',
      terms: ['Volatility cone', 'Realised volatility', 'Percentile', 'Mean reversion'],
      sections: [
        sec('What a cone shows',
          `Measure realised volatility over many short windows and you get a wide spread of results; over long windows the spread narrows. Plot the minimum, quartiles and maximum for each window length and the picture looks like a cone lying on its side. Comparing implied volatility with the cone tells you whether options are pricing more or less movement than the market has actually delivered over similar periods.`,
          <VolCone />,
        ),
        sec('Reading it honestly',
          ex('The recorded NIFTY cone', `On the bundled 23 Jun 2026 session, 1-minute NIFTY volatility annualised to about **10%** (5-minute: about 11%), while the at-the-money weekly options implied about **12%**: options priced a little more movement than the session delivered. Load the other recorded days and the day-to-day cone appears too. With fewer than forty days of data the percentiles are rough: one volatile week moves them a lot. Professionals use years of history; the method is identical.`),
          `Two cautions specific to intraday data: it leaves out **overnight gaps** (where much of NIFTY's volatility arrives), and the bundled day's index was rebuilt from option prices, adding a little noise of its own.`,
          tip('If IV sits near the top of the cone for the option\'s horizon, selling premium has history on its side; near the bottom, buying premium does. It is a tilt, not a guarantee.'),
        ),
      ],
      mistakes: [
        'Treating a cone from a few weeks of data as precise.',
        'Comparing an intraday cone (no overnight gaps) with IV that prices overnight risk too.',
        'Ignoring why IV is high: a scheduled event can justify an IV far above the cone.',
      ],
      takeaways: ['A volatility cone shows the range of realised volatility for each window length.', 'Short windows vary much more than long ones.', 'Place IV in the cone for its horizon to judge if options are cheap or rich.'],
      quiz: [
        q('Why is a volatility cone wider at short windows?', ['Fewer trading days per window make estimates swing more', 'Exchanges add noise', 'IV is higher', 'It is not'], 0, 'Short samples produce more variable estimates.'),
        q('IV is near the bottom of the cone for its horizon. This tilts towards…', ['Selling premium', 'Buying premium', 'Doing nothing ever', 'Shorting futures'], 1, 'Options are cheap relative to past realised moves.'),
        q('What does an intraday cone miss?', ['Lunch hours', 'Overnight gaps', 'Expiry days', 'Nothing'], 1, 'Only moves within the session are measured.'),
        q('Why should you be careful with a cone built from ~40 days?', ['The sample is small, so percentiles are rough', 'It is illegal', 'It is always too high', 'It ignores IV'], 0, 'Small samples give unstable statistics.'),
      ],
    },
    {
      id: 'skew-term',
      title: 'Skew and term structure',
      minutes: 9,
      summary: 'Why different strikes and different expiries carry different implied volatilities, read on a real recorded chain.',
      terms: ['Skew', 'Smile', 'Term structure', 'Contango', 'Backwardation'],
      demo: { at: 240, label: 'Open the late-afternoon chain (15:19)' },
      sections: [
        sec('Skew across strikes',
          `If Black-Scholes were exactly right, every strike would show the same IV. In equity index options, lower strikes carry **higher** IV: the market pays extra for crash protection, and real falls are faster and larger than rises. Plotted against strike, the IVs form a **skew** (sloping down to the right) or a **smile** (rising at both ends).`,
          <SkewViewer />,
        ),
        sec('Term structure across expiries',
          `Plot ATM IV against time to expiry and you get the **term structure**. In calm markets it usually slopes upward (near expiries cheaper, far ones dearer). Before a known event, the expiry that contains the event carries extra IV, creating a hump. After a shock, near-term IV jumps above longer-term IV (an inverted structure).`,
          <Table head={['Shape', 'Typical when', 'What it suggests']} rows={[
            ['Upward sloping', 'Calm markets', 'Near-term moves expected to be small'],
            ['Hump at one expiry', 'Event inside that expiry', 'Event premium; often crushes after'],
            ['Inverted (near > far)', 'After a shock', 'Fear now, expected to calm later'],
          ]} />,
          ex('Seeing it with recorded data', `Each recorded file holds one weekly expiry, so this Academy cannot plot a full term structure from its own data. You can still read the idea on any broker's chain: compare the ATM IV of this week's NIFTY expiry with next month's. On a calm day the weekly is often the lower of the two; in the days before a policy decision it is often the higher.`),
        ),
      ],
      mistakes: [
        'Calling an OTM put "overpriced" without accounting for normal skew.',
        'Comparing IVs of different expiries as if they should be equal.',
        'Reading jagged smiles from stale last prices as real structure.',
      ],
      takeaways: ['Index skew: lower strikes carry higher IV.', 'Term structure: IV by expiry; event humps and inversions carry information.', 'Use OTM options on each side to draw a clean smile.'],
      quiz: [
        q('On NIFTY, a 3% OTM put usually has… IV than a 3% OTM call.', ['Lower', 'Higher', 'The same', 'Zero'], 1, 'Downside protection is in demand.'),
        q('An inverted term structure (near-term IV above far-term) is typical…', ['In calm markets', 'Right after a shock', 'On holidays', 'Never'], 1, 'Fear concentrates in the near term.'),
        q('A hump in IV at one expiry often signals…', ['A known event inside that expiry', 'A data error', 'Low liquidity only', 'A dividend'], 0, 'Event premium sits in the expiry that contains the event.'),
        q('Why use OTM options from each side to draw a smile?', ['They are cheaper', 'They are more liquid and their IV is less affected by intrinsic value', 'They have no theta', 'SEBI requires it'], 1, 'OTM options trade more and their prices are mostly volatility.'),
      ],
    },
    {
      id: 'india-vix',
      title: 'India VIX',
      minutes: 7,
      summary: 'NSE\'s volatility index: how it is built, how to translate it into daily ranges, and what it does and does not tell you.',
      terms: ['India VIX', 'Implied volatility', 'Expected move', 'Mean reversion'],
      sections: [
        sec('What India VIX is',
          `India VIX is NSE's measure of the **expected volatility of NIFTY over the next 30 calendar days**, calculated from the prices of a range of NIFTY options (both calls and puts, across strikes) in the near and next expiries. It is quoted as an annualised percentage, like implied volatility.`,
          formula('Typical daily move ≈ VIX ÷ √365', 'calendar-day convention; ÷ √250 if you count trading days'),
          <VixCalc />,
        ),
        sec('Using it well',
          ex('Translating a reading', `With India VIX at **14** and NIFTY at **24,000**, the typical daily move is about 14 ÷ 19.1 ≈ **0.73%**, roughly **±176 points**. Over a week, the one-standard-deviation range is about ±465 points. At a VIX of 25, those figures nearly double.`),
          `- VIX tends to **rise when markets fall** and drift lower in steady rallies.
- It is **mean-reverting**: very high readings usually fall back, very low ones usually rise, but timing is uncertain.
- It is not a forecast of direction, and a low VIX is not a promise of calm.`,
          warn('India VIX is computed from options; it is not directly tradable by retail investors in India. Trading "VIX views" means trading NIFTY options or spreads.'),
        ),
      ],
      mistakes: [
        'Reading a high VIX as a buy or sell signal on its own.',
        'Using VIX for single stocks; it describes NIFTY only.',
        'Mixing trading-day and calendar-day conventions when converting to daily moves.',
      ],
      takeaways: ['India VIX = 30-day expected NIFTY volatility from option prices.', 'Daily move ≈ VIX ÷ √365 (calendar days).', 'It rises in sell-offs and mean-reverts; it does not predict direction.'],
      quiz: [
        q('India VIX at 18 implies a typical daily NIFTY move of about…', ['0.5%', '0.94%', '1.8%', '18%'], 1, '18 ÷ 19.1 ≈ 0.94%.'),
        q('India VIX is calculated from…', ['NIFTY futures volume', 'NIFTY option prices', 'Stock prices of all listed companies', 'FII flows'], 1, 'It is an implied-volatility index.'),
        q('VIX usually moves… when NIFTY falls sharply.', ['Down', 'Up', 'Not at all', 'To zero'], 1, 'Fear lifts option prices.'),
        q('A very low VIX reading tells you…', ['A crash is impossible', 'Options are pricing small moves; it can rise quickly', 'Buy calls', 'Sell everything'], 1, 'Low VIX is low priced uncertainty, not a guarantee.'),
      ],
    },
    legacy('iv-crush', {
      title: 'Event volatility and IV crush',
      terms: ['IV crush', 'Event premium', 'Vega'],
      mistakes: [
        'Buying options the day before results and losing despite being right on direction.',
        'Selling event premium without sizing for the occasional move larger than priced.',
        'Assuming every event crushes IV; surprises can push IV even higher.',
      ],
      quiz: [
        q('After a budget speech, NIFTY moves 0.5% while the straddle priced 1.5%. A long straddle bought before the speech probably…', ['Gained', 'Lost, as IV collapsed and the move was smaller than priced', 'Was unchanged', 'Was exercised'], 1, 'The event premium vanished and the move was small.'),
        q('Event premium is concentrated in…', ['All expiries equally', 'The expiry that contains the event', 'Only far expiries', 'Futures'], 1, 'Only options alive at the event need to price it.'),
      ],
      more: [sec('Simulate an event', <VegaEvent />)],
    }),
    {
      id: 'vol-trading',
      title: 'Trading volatility: implied versus realised',
      minutes: 9,
      summary: 'The real edge in options is the gap between the volatility you pay (implied) and the volatility the market delivers (realised).',
      terms: ['Realised volatility', 'Implied volatility', 'Volatility risk premium', 'Long volatility', 'Short volatility'],
      sections: [
        sec('The core idea',
          `A delta-neutral option position makes money if the market moves **more** than the implied volatility you paid for (long volatility) or **less** than the implied volatility you sold (short volatility). Direction drops out; what remains is a bet on the size of moves.

Across many markets, implied volatility has on average been a little above realised volatility: sellers earn a **volatility risk premium** for carrying crash risk. That premium is real on average and disastrous on the wrong day.`,
          <MonteCarloSim />,
          tip('Set implied vol to 14% and realised to 11%: short strangles win on average. Then switch on fat tails and look at the worst 5% of outcomes.'),
        ),
        sec('Choosing a volatility strategy',
          <Table head={['Your view on volatility', 'IV level', 'Strategies']} rows={[
            ['Realised will exceed implied', 'Low', 'Long straddle/strangle, backspreads, calendars (long vega)'],
            ['Realised will fall short of implied', 'High', 'Iron condors, iron butterflies, credit spreads'],
            ['IV will rise (event ahead, calm now)', 'Low', 'Long-dated options, calendars'],
            ['IV will fall (after an event)', 'High', 'Short premium with defined risk'],
          ]} />,
          ex('Recorded comparison', `On 23 Jun 2026 at-the-money weekly options implied about **12%**, while NIFTY's realised volatility within the session came out near **10%** (1-minute closes, annualised). On that afternoon, a delta-hedged option seller would have had the edge before costs, even though NIFTY fell steadily. One afternoon proves nothing; the point is the comparison, not the result.`),
        ),
      ],
      mistakes: [
        'Selling volatility because it "usually" wins, without sizing for the rare large loss.',
        'Comparing implied volatility with realised volatility measured over a different horizon.',
        'Forgetting that delta-neutral positions drift away from neutral as the market moves.',
      ],
      takeaways: ['Option edges come from implied versus realised volatility.', 'Sellers earn a premium on average for carrying crash risk.', 'Pick structures by your volatility view and the IV level.'],
      quiz: [
        q('A long straddle, delta-hedged, profits when…', ['Realised volatility exceeds the implied paid', 'Implied exceeds realised', 'The market is flat', 'Rates rise'], 0, 'Long volatility wins when the market moves more than priced.'),
        q('The volatility risk premium is…', ['A tax', 'The average excess of implied over realised volatility earned by sellers', 'A broker fee', 'Dividend yield'], 1, 'Sellers are paid for bearing tail risk.'),
        q('IV is high after an event and you expect calm. A suitable trade is…', ['Long straddle', 'Defined-risk short premium such as an iron condor', 'Call backspread', 'Calendar'], 1, 'Sell expensive volatility with capped risk.'),
        q('Why can short volatility strategies look great for months?', ['They are risk-free', 'Small steady gains hide rare large losses', 'Taxes are lower', 'Margins are zero'], 1, 'The distribution is skewed.'),
      ],
    },
    {
      id: 'delta-neutral',
      title: 'Delta-neutral trading and gamma scalping',
      minutes: 9,
      summary: 'Remove direction with futures and keep the volatility bet: how hedging a long straddle can harvest movement.',
      terms: ['Delta neutral', 'Gamma scalping', 'Delta hedging', 'Gamma', 'Theta'],
      sections: [
        sec('Neutral, then rebalance',
          `A position is **delta neutral** when small index moves do not change its value. A long straddle starts close to neutral. As NIFTY rises, its delta turns positive (gamma at work); selling a little futures brings it back to neutral. When NIFTY falls back, you buy the futures back cheaper. Each round trip locks in a small gain: **gamma scalping**. Theta is the rent you pay for the right to do this.`,
          <DeltaHedge />,
        ),
        sec('The arithmetic of the trade-off',
          formula('Daily P&L ≈ ½ × Gamma × (move)² − Theta', 'for a delta-hedged long option position'),
          ex('Break-even move', `A one-week ATM NIFTY straddle at 12% IV with NIFTY at 24,000 has gamma of about **0.002** per unit and theta of about **−₹22.7** per unit per day. It breaks even on a daily move where ½ × 0.002 × move² = 22.7, so move ≈ **151 points**. That is exactly the daily move implied by 12% IV: 24,000 × 0.12 ÷ √365 ≈ 151. Bigger daily moves and scalping wins; smaller and theta wins.`),
          warn('Each hedge trade costs brokerage and slippage. Over-hedging tiny moves can cost more than the gamma earns.'),
        ),
      ],
      mistakes: [
        'Hedging every tiny wiggle and paying away the gamma in costs.',
        'Calling a position "neutral" once and never re-checking as gamma changes delta.',
        'Running a short-gamma book delta-neutral and assuming it is low risk: big gaps still hurt.',
      ],
      takeaways: ['Delta neutral removes small-move direction risk.', 'Long gamma + hedging harvests movement; theta is the cost.', 'Break-even daily move ≈ √(2 × theta ÷ gamma), the move implied by IV.'],
      quiz: [
        q('After NIFTY rises, a long straddle\'s delta becomes…', ['Negative', 'Positive', 'Zero', 'Undefined'], 1, 'Positive gamma raises delta as the index rises.'),
        q('To re-neutralise that straddle you…', ['Buy futures', 'Sell futures', 'Buy calls', 'Do nothing'], 1, 'Selling futures offsets the positive delta.'),
        q('Gamma scalping profits when…', ['Daily moves are larger than those implied by the option\'s IV', 'The market is flat', 'IV falls', 'Rates rise'], 0, 'Then gamma gains beat theta.'),
        q('The main cost of a long-gamma, delta-hedged position is…', ['Vega', 'Theta (time decay) plus hedging costs', 'Dividends', 'Margin interest only'], 1, 'You pay for gamma with theta.'),
      ],
    },
    {
      id: 'vol-forecasting',
      title: 'Measuring and forecasting volatility',
      minutes: 8,
      summary: 'Close-to-close and high-low estimators, volatility clustering and mean reversion, and how far a forecast can be trusted.',
      terms: ['Realised volatility', 'Parkinson estimator', 'Volatility clustering', 'GARCH', 'Mean reversion'],
      sections: [
        sec('Measuring what happened',
          `**Close-to-close** volatility uses only closing prices. **High-low** estimators such as Parkinson's use each bar's range, which captures moves inside the bar and needs fewer bars for the same accuracy. Both are annualised by multiplying by the square root of the number of bars in a year.`,
          <RealisedVolCompare />,
        ),
        sec('Forecasting what comes next',
          `Two patterns are reliable enough to use:

- **Clustering:** volatile days tend to follow volatile days; calm follows calm.
- **Mean reversion:** volatility drifts back towards a long-run average over weeks to months.

Models such as **GARCH** combine both: tomorrow's variance is a weighted mix of the long-run average, yesterday's variance and yesterday's squared move. The point for an options trader is not the model itself but the habit: forecast realised volatility for the option's life, then compare it with implied.`,
          ex('A simple blend', `If NIFTY's last week realised 18% and its long-run average is about 14%, a sensible one-month forecast lies in between, say 15–16%. If one-month options imply 20%, they price more movement than either the recent past or the long run, a possible case for selling premium with defined risk, unless a known event explains the gap.`),
          tip('A forecast is a range, not a number. Ask how wrong it could be and size the trade for that.'),
        ),
      ],
      mistakes: [
        'Forecasting next month\'s volatility from yesterday alone.',
        'Ignoring scheduled events that a statistical model cannot see.',
        'Annualising with the wrong number of bars (minutes versus days, trading versus calendar).',
      ],
      takeaways: ['Close-to-close and high-low estimators measure realised volatility.', 'Volatility clusters and mean-reverts; forecasts blend recent and long-run levels.', 'Compare your forecast with implied volatility for the option\'s life.'],
      quiz: [
        q('Volatility clustering means…', ['Volatility is constant', 'Volatile periods tend to follow volatile periods', 'Volatility only rises', 'Clusters of strikes'], 1, 'Big moves tend to be followed by big moves.'),
        q('A high-low estimator uses…', ['Only closes', 'Each bar\'s high and low', 'Volume', 'IV'], 1, 'It uses the range inside each bar.'),
        q('Recent realised 18%, long-run 14%. A reasonable one-month forecast is…', ['25%', 'Between the two, about 15–16%', '10%', 'Exactly 18%'], 1, 'Mean reversion pulls the forecast towards the average.'),
        q('What can a purely statistical volatility model miss?', ['Mean reversion', 'Scheduled events like RBI policy', 'Clustering', 'Nothing'], 1, 'It only sees past prices.'),
      ],
    },
  ],
};
