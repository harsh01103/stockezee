import { ex, q, sec, tip, warn } from '../build';
import { legacy } from './legacy';
import { Table, type Part } from '../types';
import { OutlookPicker } from '../widgets/Misc';
import { ScenarioGrid } from '../widgets/Scenario';
import { StrategyBuilder } from '../widgets/StrategyBuilder';

export const PART11: Part = {
  id: 'p11',
  n: 11,
  title: 'Long-dated options and practice',
  level: 'Advanced',
  blurb: 'Long-dated options as stock substitutes, choosing strategies by outlook, and adjusting and repairing positions.',
  lessons: [
    {
      id: 'long-dated-options',
      title: 'Long-dated options',
      minutes: 9,
      summary: 'How options with months or years to run behave differently: slower decay, much more vega and rho, and thin liquidity on NSE.',
      terms: ['Long-dated option', 'Vega', 'Rho', 'Theta', 'Liquidity'],
      sections: [
        sec('A different animal',
          `NIFTY has quarterly and half-yearly options running years ahead, and stock options run up to three months. Long-dated options:

- **Decay slowly** day to day; theta is small until the last weeks.
- **Carry large vega:** a few IV points move the price a lot.
- **Carry meaningful rho:** interest rates matter.
- **Trade thinly** on NSE: wide spreads, stale last prices, and sometimes no market maker for hours.`,
          <StrategyBuilder compact presets={['long-call', 'diagonal']} initial="long-call" dte={180} />,
          tip('Set the leg\'s expiry to 180 days and slide "Days pass" by a month: the curve barely moves. Do the same at 7 days and compare.'),
        ),
        sec('Indian example',
          ex('A six-month NIFTY call (illustrative)', `NIFTY 24,000. A six-month 24,000 call at 15% IV costs roughly **₹1,400** (₹91,000 a lot). It loses only a few rupees a day to time decay at first, but a 3-point fall in IV costs about ₹200 per unit. Its quoted spread may be ₹10–20 or more; always use limit orders and check that the last price is recent.`),
          warn('In thin long-dated contracts, a single market order can move the price far from fair value. Work orders patiently near the theoretical price.'),
        ),
      ],
      mistakes: [
        'Using market orders in illiquid long-dated contracts.',
        'Ignoring vega: buying long-dated options when IV is high locks in an expensive price.',
        'Assuming slow decay means no decay: the last 30–45 days decay quickly.',
      ],
      takeaways: ['Long-dated options decay slowly but carry large vega and rho.', 'On NSE they are thinly traded: use limits, check quote freshness.', 'Their value depends more on volatility and rates than weeklies do.'],
      quiz: [
        q('Compared with a weekly, a six-month ATM option has…', ['More theta per day', 'Less theta per day and much more vega', 'No vega', 'Higher gamma'], 1, 'Long-dated: low daily decay, high vega.'),
        q('The main trading risk in far-dated NSE options is…', ['Early assignment', 'Thin liquidity and wide spreads', 'Weekly expiry', 'Physical delivery of the index'], 1, 'Few trades, wide quotes.'),
        q('Which Greek matters more for long-dated options than for weeklies?', ['Gamma', 'Rho', 'Charm', 'None'], 1, 'Interest effects grow with time.'),
        q('When does a long-dated option\'s time decay speed up?', ['Never', 'In its final 30–45 days', 'On the first day', 'Only on Fridays'], 1, 'Decay accelerates as expiry nears.'),
      ],
    },
    {
      id: 'leaps-substitute',
      title: 'Long-dated calls as a stock substitute',
      minutes: 8,
      summary: 'Owning a deep in-the-money long-dated call instead of the shares or index, and selling short-dated calls against it.',
      terms: ['Stock replacement', 'Diagonal spread', 'Delta', 'Leverage'],
      sections: [
        sec('Stock replacement',
          `A deep ITM long-dated call (delta 0.8 or more) behaves much like owning the underlying for a fraction of the capital, with the loss capped at the premium. You give up dividends and pay some time value; you gain capital efficiency and a floor.`,
          <StrategyBuilder compact presets={['long-call', 'diagonal']} initial="diagonal" dte={120} />,
        ),
        sec('Selling calls against it',
          `Sell short-dated OTM calls against the long-dated call: a **diagonal** that behaves like a covered call but ties up far less capital. Each expired short call reduces the cost of the long call.`,
          ex('A NIFTY version (illustrative)', `NIFTY 24,000. Buy a four-month **22,500 CE** (delta ≈ 0.85 at 15% IV) for about **₹2,100** (about ₹1.37 lakh a lot) instead of committing ₹15.6 lakh to NIFTY exposure. Sell a weekly **24,300 CE** for about ₹45 each week the market looks calm. If NIFTY rallies hard through 24,300, the weekly must be bought back or rolled, as with any covered call.`),
          warn('If NIFTY falls 10%, the deep ITM call loses most of what the index loses in points, and the premium you paid for time is lost too. "Capped loss" still means a large loss.'),
        ),
      ],
      mistakes: [
        'Buying a long-dated call that is only slightly ITM and calling it stock replacement: its delta is too low.',
        'Selling short-dated calls too close to the money and repeatedly paying to roll.',
        'Forgetting that the long call does not receive dividends.',
      ],
      takeaways: ['Deep ITM long-dated calls mimic ownership with less capital and a floor.', 'Selling short-dated calls against them builds a capital-light covered call.', 'Watch the strike of the short calls and the cost of rolling.'],
      quiz: [
        q('A good stock-replacement call has delta around…', ['0.2', '0.5', '0.85 or more', '1.5'], 2, 'Deep ITM calls move nearly with the underlying.'),
        q('Selling weekly calls against a long-dated call creates…', ['A box', 'A diagonal spread (a capital-light covered call)', 'A straddle', 'A collar'], 1, 'Different strikes and expiries.'),
        q('What does the long call holder give up compared with owning shares?', ['Voting and dividends', 'Delta', 'The ability to sell', 'Nothing'], 0, 'Options carry no dividends or votes.'),
        q('In a sharp fall, a deep ITM long-dated call…', ['Gains', 'Loses most of the point move, up to its premium', 'Is unaffected', 'Is exercised'], 1, 'High delta means it falls with the market.'),
      ],
    },
    {
      id: 'outlook-playbook',
      title: 'Choosing a strategy by outlook',
      minutes: 9,
      summary: 'A practical decision process: view, volatility, time horizon and risk budget, turned into a short list of strategies.',
      terms: ['Implied volatility', 'Time horizon', 'Risk budget', 'Defined risk'],
      sections: [
        sec('Four questions',
          `1. **Direction:** up, down, sideways, or a big move either way?
2. **Volatility:** is IV low, normal or high for this underlying and horizon (cone, IV percentile)?
3. **Time:** how long should the idea take, and which expiry covers it with room to spare?
4. **Risk budget:** how much can you lose if wrong, and can the worst cell of the scenario grid fit inside it?`,
          <OutlookPicker />,
        ),
        sec('From short list to trade',
          <Table head={['Step', 'Check']} rows={[
            ['Build it', 'Load the candidate in the strategy builder; note max loss and breakevens'],
            ['Stress it', 'Scenario grid: a 3% gap and a 5-point IV move'],
            ['Cost it', 'Spreads and charges on every leg; are they small relative to the expected profit?'],
            ['Plan exits', 'Profit target, loss limit, time stop, and what you will do at expiry'],
          ]} />,
          ex('Working an example', `NIFTY 24,000, you expect a modest rise over three weeks; IV is near the top of its range ahead of a policy meeting. The picker suggests a **bull put spread**. You build a 23,700/23,500 put spread for a ₹45 credit, check the grid (worst cell about −₹10,000 a lot after a gap), confirm costs are about ₹4 a unit, and plan to close at ₹20 or if NIFTY closes below 23,750.`),
          <ScenarioGrid initial="bull-put" />,
        ),
      ],
      mistakes: [
        'Starting from a favourite strategy and fitting a view to it.',
        'Skipping the volatility question and buying expensive premium.',
        'Entering without an exit plan, then improvising under pressure.',
      ],
      takeaways: ['Decide direction, volatility, time and risk budget before picking a strategy.', 'Build, stress, cost and plan exits for every candidate.', 'The best strategy is the one whose bad case fits your budget.'],
      quiz: [
        q('Which question should come before choosing a strategy?', ['Which strategy is most popular', 'What are my view, the IV level, time horizon and risk budget', 'How many legs it has', 'What a friend is trading'], 1, 'The four questions frame the choice.'),
        q('Mildly bullish with high IV suggests…', ['Long call', 'Bull put spread', 'Long straddle', 'Calendar'], 1, 'Sell rich premium in the direction of your view, with defined risk.'),
        q('Expecting a big move with low IV suggests…', ['Iron condor', 'Long straddle or strangle', 'Covered call', 'Short straddle'], 1, 'Buy cheap movement.'),
        q('Before entering, the scenario grid should be used to…', ['Pick the strike only', 'Check that the worst realistic outcome fits your risk budget', 'Predict the market', 'Lower brokerage'], 1, 'Stress first.'),
      ],
    },
    legacy('advanced', {
      title: 'Adjustments, rolling and repairs',
      terms: ['Adjustment', 'Roll', 'Ratio spread', 'Delta'],
      mistakes: [
        'Adjusting to avoid taking a loss rather than to manage risk.',
        'Adding naked short options as an "adjustment" and increasing the risk.',
        'Rolling repeatedly until a small loss becomes a large one.',
      ],
      quiz: [
        q('A good reason to adjust is…', ['To avoid booking a loss', 'Risk has grown beyond plan while the view still holds', 'Boredom', 'To trade more'], 1, 'Adjust for risk, not to hide losses.'),
        q('Converting a naked short call into a bear call spread…', ['Adds risk', 'Caps the maximum loss', 'Removes theta', 'Requires delivery'], 1, 'The long call limits the loss.'),
      ],
    }),
    {
      id: 'repair-strategy',
      title: 'The repair strategy for a losing position',
      minutes: 8,
      summary: 'Lower the breakeven of a losing stock or futures position at little or no cost with a 1×2 call spread.',
      terms: ['Repair strategy', 'Ratio spread', 'Breakeven', 'Covered call'],
      sections: [
        sec('The idea',
          `You bought at a higher price and the position is now down. Instead of averaging down (adding risk) or waiting to get back to the original price, **buy one call near the current price and sell two calls higher**, usually for close to zero cost. The extra short call is covered by your existing holding. If the price recovers partly, the call spread adds gains that bring your breakeven much closer; the cost is giving up gains above the upper strike.`,
          <StrategyBuilder compact presets={['repair', 'covered-call']} initial="repair" />,
        ),
        sec('Indian example',
          ex('Repairing a stock bought too high (illustrative)', `You own 500 shares bought at **₹1,600**; the stock is now **₹1,400**. Buy one lot of the ₹1,400 call at ₹40 and sell two lots of the ₹1,500 call at ₹20: cost about **zero**. At expiry:

- At ₹1,500: shares lose 100 × 500 = ₹50,000 but the call spread gains 100 × 500 = ₹50,000. Your breakeven moved from **₹1,600** to **₹1,500**.
- Above ₹1,500 the gains are capped at the ₹1,500 level.
- Below ₹1,400 you are no worse off than before (apart from costs).`),
          tip('Repairs suit positions you would hold anyway and where a partial recovery is plausible. They do nothing for a stock that keeps falling.'),
        ),
      ],
      mistakes: [
        'Using a repair on a position you no longer believe in, instead of exiting.',
        'Selling more calls than your holding covers.',
        'Forgetting that the repair caps gains above the upper strike for the option\'s life.',
      ],
      takeaways: ['Repair = holding + long 1 call + short 2 higher calls, near zero cost.', 'It lowers the breakeven if the price partly recovers.', 'It caps the upside and does not protect a further fall.'],
      quiz: [
        q('Shares bought at ₹1,600, now ₹1,400; buy one 1,400 call, sell two 1,500 calls for zero. New breakeven is about…', ['₹1,600', '₹1,500', '₹1,400', '₹1,300'], 1, 'The call spread\'s 100-point gain offsets the shares\' loss at ₹1,500.'),
        q('In a repair, the extra short call is covered by…', ['Margin', 'Your existing holding', 'A put', 'Nothing'], 1, 'One call is covered by the shares, the other is offset by the long call.'),
        q('A repair does NOT help if the stock…', ['Recovers partly', 'Keeps falling', 'Reaches the upper strike', 'Is flat at the lower strike'], 1, 'Below the long call strike the options expire worthless.'),
        q('Compared with averaging down, a repair…', ['Adds more downside risk', 'Lowers the breakeven without adding downside risk', 'Costs much more', 'Is identical'], 1, 'No new money is put at risk below the current price.'),
      ],
    },
    legacy('builder', {
      title: 'Strategy lab: the full builder',
      terms: ['Strategy', 'Breakeven', 'Probability of profit', 'Position Greeks'],
      mistakes: [
        'Trusting the builder\'s theoretical premiums as real fills.',
        'Reading probability of profit without looking at max loss.',
        'Forgetting that every leg adds a bid-ask spread and charges.',
      ],
      quiz: [
        q('The builder\'s premiums are…', ['Live market prices', 'Black-Scholes values at the chosen IV', 'Last week\'s prices', 'Broker quotes'], 1, 'They are model prices; real fills differ.'),
        q('P&L curves before expiry sit above the expiry line for long options because…', ['Of dividends', 'Time value remains', 'Of margin', 'They are wrong'], 1, 'Unexpired options keep time value.'),
      ],
    }),
  ],
};
