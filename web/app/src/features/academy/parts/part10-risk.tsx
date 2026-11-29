import { ex, formula, q, sec, tip, warn } from '../build';
import { legacy } from './legacy';
import { Table, type Part } from '../types';
import { RiskToolkit } from '@/features/demo/academy/OptionsLessons';
import { MonteCarloSim } from '../widgets/MonteCarlo';
import { ProbabilityCalc } from '../widgets/Misc';
import { ExpectancySim } from '../widgets/Practical';
import { GreekCurves } from '../widgets/Pricing';
import { ScenarioGrid } from '../widgets/Scenario';
import { StrategyBuilder } from '../widgets/StrategyBuilder';

export const PART10: Part = {
  id: 'p10',
  n: 10,
  title: 'Maths and risk analysis',
  level: 'Advanced',
  blurb: 'Greeks in depth, position risk, probabilities, expected return, Monte Carlo, scenario grids, sizing and portfolio risk.',
  lessons: [
    {
      id: 'greeks-advanced',
      title: 'Greeks in depth: rho and second-order Greeks',
      minutes: 9,
      summary: 'Rho, and the Greeks of the Greeks: how delta changes with volatility and time, and how vega changes with volatility.',
      terms: ['Rho', 'Vanna', 'Charm', 'Vomma', 'Speed', 'Gamma'],
      sections: [
        sec('Rho',
          `**Rho** is the change in an option's price for a 1-percentage-point change in interest rates. For weekly NIFTY options it is tiny; for long-dated options it matters. Higher rates raise call values (the strike is paid later) and lower put values.`,
          formula('Call rho ≈ K × T × e^(−rT) × N(d₂) ÷ 100', 'per 1% change in rates'),
        ),
        sec('Second-order Greeks',
          <Table head={['Greek', 'Measures', 'Why a trader cares']} rows={[
            ['Gamma', 'Change in delta per point', 'How fast hedges go stale'],
            ['Vanna', 'Change in delta when IV changes', 'A vol spike changes your direction exposure'],
            ['Charm', 'Change in delta as time passes', 'Overnight and weekend delta drift; strong near expiry'],
            ['Vomma (volga)', 'Change in vega when IV changes', 'Wings gain vega in a vol spike'],
            ['Speed', 'Change in gamma per point', 'How quickly gamma risk rises as price nears a strike'],
          ]} />,
          <GreekCurves />,
          ex('Charm on expiry morning', `An OTM NIFTY call 100 points away with one day left might have delta 0.25. If NIFTY does not move, by the next morning its delta has fallen sharply towards zero: charm. A seller hedged with futures at 0.25 delta is suddenly over-hedged without the market moving.`),
        ),
      ],
      mistakes: [
        'Ignoring rho on long-dated options and LEAPS-style positions.',
        'Hedging delta once on Friday and being surprised by Monday\'s delta (charm over the weekend).',
        'Forgetting that a vol spike changes delta (vanna), not just the option price.',
      ],
      takeaways: ['Rho matters for long-dated options; tiny for weeklies.', 'Vanna and charm explain why delta changes without the price moving.', 'Vomma explains why wings gain value fast in a volatility spike.'],
      quiz: [
        q('Rho is most important for…', ['Weekly options', 'Long-dated options', 'Futures', 'Cash shares'], 1, 'Interest effects grow with time to expiry.'),
        q('Charm describes…', ['Delta change as time passes', 'Vega change with IV', 'Price change with rates', 'Gamma change with price'], 0, 'Delta decays towards 0 or 1 with time.'),
        q('Vanna is the sensitivity of…', ['Theta to time', 'Delta to implied volatility', 'Price to rates', 'Gamma to price'], 1, 'Delta shifts when IV moves.'),
        q('Higher interest rates make calls…', ['Cheaper', 'More expensive', 'Unchanged', 'Untradeable'], 1, 'The strike\'s present value falls, so calls gain.'),
      ],
    },
    {
      id: 'position-greeks',
      title: 'Position Greeks and risk analysis',
      minutes: 9,
      summary: 'Add up the Greeks across every leg, convert them into rupees, and read what the position really bets on.',
      terms: ['Position Greeks', 'Delta', 'Gamma', 'Theta', 'Vega', 'Beta-weighted delta'],
      sections: [
        sec('Adding it up',
          `Each leg's Greek × quantity (lots × lot size, negative for shorts) adds up to the **position Greek**. In rupees: delta × 1 point = rupees per point of NIFTY; theta = rupees per day; vega = rupees per IV point. These four numbers summarise what a position needs to happen.`,
          <StrategyBuilder initial="iron-condor" />,
        ),
        sec('Reading a position',
          <Table head={['Sign', 'Delta', 'Gamma', 'Theta', 'Vega']} rows={[
            ['+', 'Gains if NIFTY rises', 'Gains from big moves', 'Gains as time passes', 'Gains if IV rises'],
            ['−', 'Gains if NIFTY falls', 'Loses on big moves', 'Loses as time passes', 'Gains if IV falls'],
          ]} />,
          ex('An iron condor in rupees (illustrative)', `A one-lot NIFTY condor might show delta **+3** (₹3 per point), gamma **−0.12**, theta **+₹450 a day**, vega **−₹900 per IV point**. Read: it earns about ₹450 a day if nothing happens, loses about ₹900 if IV jumps one point, and its losses accelerate on large moves either way.`),
          tip('For a portfolio of different stocks, convert each delta to NIFTY-equivalent by beta and add them up: beta-weighted delta.'),
        ),
      ],
      mistakes: [
        'Adding Greeks without multiplying by lot size and sign.',
        'Looking at delta alone and missing a large negative gamma or vega.',
        'Treating today\'s Greeks as fixed for the life of the trade.',
      ],
      takeaways: ['Position Greek = Σ (leg Greek × signed quantity).', 'Theta in ₹/day and vega in ₹/IV point are the quickest risk read.', 'Positive theta almost always comes with negative gamma.'],
      quiz: [
        q('Short 2 lots of a call with delta 0.4 (lot 65). Position delta is…', ['+52', '−52', '−0.8', '+0.8'], 1, '−2 × 65 × 0.4 = −52.'),
        q('A position with theta +₹450/day and gamma negative is…', ['Long volatility', 'Short volatility: earns time, fears big moves', 'Delta neutral always', 'Risk-free'], 1, 'Positive theta is paid for with negative gamma.'),
        q('Vega −₹900 means if IV rises 2 points the position…', ['Gains ₹1,800', 'Loses about ₹1,800', 'Is unchanged', 'Loses ₹900'], 1, '−900 × 2.'),
        q('Beta-weighted delta is used to…', ['Price options', 'Express mixed stock positions in NIFTY-equivalent terms', 'Calculate tax', 'Find the strike'], 1, 'It puts different stocks on one scale.'),
      ],
    },
    {
      id: 'probability',
      title: 'Probabilities: finishing, touching and profiting',
      minutes: 9,
      summary: 'The lognormal model behind probability-of-profit numbers, the difference between finishing beyond a level and touching it, and the limits of both.',
      terms: ['Probability of profit', 'Lognormal distribution', 'Probability of touch', 'Standard deviation'],
      sections: [
        sec('Finishing beyond a level',
          `Under the usual model, the log of the index at expiry is normally distributed. The chance of finishing above a level K is then N(−z) with z = [ln(K/S) + ½σ²T] ÷ (σ√T). Delta is a rough shortcut for the probability an option finishes in the money.`,
          <ProbabilityCalc />,
        ),
        sec('Touching versus finishing',
          `The chance that the index **touches** a level at some point before expiry is roughly **twice** the chance it **finishes** beyond it. That matters for stop-losses and for short options: a short strike can be tested long before expiry even if it expires worthless.`,
          ex('A short strangle\'s strikes', `NIFTY 24,000, IV 14%, 7 days. The model chance of finishing above 24,400 is about **19%**; the chance of touching it during the week is about **39%**. A seller with a stop-loss at the short strike should expect to be stopped roughly two times in five, not one in five.`),
          warn('Model probabilities assume no jumps and constant volatility. On event weeks and in sell-offs, real outcomes beyond 2 standard deviations happen far more often than the model says.'),
        ),
      ],
      mistakes: [
        'Reading probability of profit as the chance of making money with your stop-loss rules; stops change the odds.',
        'Using delta as an exact probability.',
        'Forgetting that probability says nothing about the size of wins and losses.',
      ],
      takeaways: ['Probability of finishing beyond K comes from the lognormal model.', 'Touch probability ≈ 2 × finish probability.', 'High probability of profit can still mean negative expected value.'],
      quiz: [
        q('Chance of finishing above a level is 20%. Chance of touching it before expiry is about…', ['10%', '20%', '40%', '80%'], 2, 'Touch ≈ 2 × finish.'),
        q('Delta of a call is a rough estimate of…', ['Its theta', 'The chance it finishes in the money', 'Its IV', 'Its premium'], 1, 'A common approximation.'),
        q('A strategy has 80% probability of profit. This guarantees…', ['Positive expected return', 'Nothing about expected return; losses may be larger than wins', 'No losses', 'Lower margin'], 1, 'Probability ignores payoff size.'),
        q('When do model probabilities understate big moves most?', ['Calm periods', 'Event weeks and sell-offs', 'Never', 'On Mondays only'], 1, 'Jumps and volatility spikes fatten the tails.'),
      ],
    },
    {
      id: 'expected-return',
      title: 'Expected return and edge',
      minutes: 8,
      summary: 'Expected value of a trade, why fairly priced options have zero expected profit, and where a real edge can come from.',
      terms: ['Expected value', 'Expectancy', 'Edge', 'Risk-neutral'],
      sections: [
        sec('Expected value',
          `**Expected value (EV)** = Σ probability × outcome. For a trading method, **expectancy** = win rate × average win − loss rate × average loss, after costs. A positive win rate with a negative expectancy still loses money over time.`,
          formula('Expectancy = p × Avg win − (1 − p) × Avg loss − Costs'),
          <ExpectancySim />,
        ),
        sec('Why options are not free money',
          `At the market's implied volatility, a fairly priced option has an expected profit close to zero for the buyer and the seller (before costs). The strategy builder's "model expected P&L" shows this: any shape, from straddles to condors, comes out near zero. Real edge needs one of:

- a **better forecast** of direction or volatility than the market's;
- a **structural premium** (sellers being paid for crash risk), taken with risk control;
- **lower costs** or better execution than others.`,
          ex('Same trade, two traders', `Two traders sell the same iron condor 100 times. One pays ₹3 per unit in slippage and charges, the other ₹1. With a gross expected profit of ₹2 per unit, the first loses ₹1 per unit on average and the second makes ₹1. Costs alone flip the sign of expectancy.`),
          tip('Open the strategy builder and check "Model expected P&L" for several presets: all close to zero. Then raise or lower the IV to see how a better volatility forecast creates an edge.'),
        ),
      ],
      mistakes: [
        'Judging a strategy by win rate instead of expectancy after costs.',
        'Assuming a complex structure creates an edge by itself.',
        'Ignoring that small cost differences dominate low-edge strategies.',
      ],
      takeaways: ['Expectancy = win rate × average win − loss rate × average loss − costs.', 'Fairly priced options have near-zero expected profit.', 'Edge comes from better forecasts, risk premiums or lower costs.'],
      quiz: [
        q('Win rate 70%, average win ₹1,000, average loss ₹3,000. Expectancy per trade (no costs) is…', ['+₹700', '−₹200', '+₹2,000', '−₹900'], 1, '0.7 × 1,000 − 0.3 × 3,000 = 700 − 900 = −₹200.'),
        q('At fair implied-volatility prices, a long straddle\'s expected profit is about…', ['Large and positive', 'Close to zero before costs', 'Always negative by the premium', 'Equal to theta'], 1, 'Fair pricing means no edge either way.'),
        q('Which is a genuine source of edge?', ['More legs', 'A better volatility forecast than the market', 'Trading more often', 'Higher leverage'], 1, 'An informational or structural advantage.'),
        q('Why do costs matter so much for option sellers?', ['They are taxed differently', 'Their edge per trade is small, so costs can erase it', 'They pay no costs', 'Costs are fixed per year'], 1, 'Low-edge strategies are cost-sensitive.'),
      ],
    },
    {
      id: 'monte-carlo',
      title: 'Monte Carlo simulation',
      minutes: 9,
      summary: 'Simulate thousands of possible NIFTY paths and see the full distribution of a strategy\'s outcomes, including the tails.',
      terms: ['Monte Carlo simulation', 'Geometric Brownian motion', 'Fat tails', 'Distribution'],
      sections: [
        sec('How it works',
          `A **Monte Carlo** simulation draws thousands of random paths for the index using a model (here geometric Brownian motion, optionally with jumps), values the strategy at the end of each path and studies the spread of results. It answers questions formulas cannot: the chance of touching a stop, the worst 5% of outcomes, the effect of fat tails.`,
          <MonteCarloSim />,
        ),
        sec('Reading the output',
          ex('A short strangle under fat tails', `Simulate a 10-day short strangle at 14% implied and 14% realised volatility: the average P&L is close to zero and the win rate is high. Switch on fat tails: the win rate barely changes, but the worst 5% of outcomes gets much worse. That gap between "how often" and "how bad" is the whole story of short-volatility trading.`),
          `Use simulations to **stress** ideas, not to prove them: results depend on the model you feed in. Re-run with different seeds; if a conclusion changes between runs, the sample is too small.`,
          warn('A simulation with the wrong volatility or no jumps will produce comfortable-looking results. Always test with realised volatility above implied and with fat tails switched on.'),
        ),
      ],
      mistakes: [
        'Treating one simulation run as the answer.',
        'Simulating with implied volatility equal to realised and concluding the strategy is safe.',
        'Ignoring path effects (stops, margin calls) that only show up path by path.',
      ],
      takeaways: ['Monte Carlo shows the whole distribution of outcomes, not one number.', 'Fat tails change the worst outcomes far more than the win rate.', 'Results depend on the model; stress the inputs.'],
      quiz: [
        q('Monte Carlo simulation is most useful for…', ['Finding the exact future price', 'Seeing the spread of possible outcomes and tail risk', 'Avoiding taxes', 'Reducing margin'], 1, 'It maps the distribution.'),
        q('Adding jumps (fat tails) to a short strangle simulation mainly changes…', ['The win rate a lot', 'The size of the worst outcomes', 'Nothing', 'The strike'], 1, 'Tails get worse; typical outcomes barely move.'),
        q('Why re-run with different seeds?', ['To get a better answer', 'To check the result is not an accident of one random sample', 'It is required', 'To change volatility'], 1, 'Stable conclusions survive different samples.'),
        q('Probability of touching a level is easiest to estimate…', ['From the payoff diagram', 'By counting simulated paths that reach it', 'From theta', 'From lot size'], 1, 'Paths show touches directly.'),
      ],
    },
    {
      id: 'scenario-analysis',
      title: 'Scenario grids: price × volatility × time',
      minutes: 8,
      summary: 'The table every desk checks before trading: what the position is worth across index levels, volatility shifts and days.',
      terms: ['Scenario analysis', 'Stress test', 'Vega', 'Gamma'],
      sections: [
        sec('The grid',
          `A **scenario grid** values a position at many combinations of index level, implied-volatility change and days passed. It shows the shape of risk directly: where the position bleeds, where it profits and how fast losses grow.`,
          <ScenarioGrid />,
        ),
        sec('What to look for',
          `- **The worst cell** and whether you could live with it.
- **Asymmetry:** does a 3% fall hurt more than a 3% rise?
- **Volatility sensitivity:** compare the IV −5 and +5 tables at the same price.
- **Time:** cells that look fine at expiry but bad on day 2 (or the reverse).`,
          ex('Short straddle versus iron condor', `In the grid, a short straddle's worst cell at ±5% and +5 vol points is many times its best cell. Switch to the iron condor: the worst cell is capped. Same view on the market, very different worst day.`),
          tip('Before any trade, write down the worst cell you would accept. If the grid shows something worse, change the trade before entering.'),
        ),
      ],
      mistakes: [
        'Looking only at the expiry column and ignoring how the position behaves along the way.',
        'Testing only small moves; real stress tests use 3–5% gaps and volatility spikes.',
        'Ignoring the IV dimension for vega-heavy positions such as calendars.',
      ],
      takeaways: ['Scenario grids show P&L across price, volatility and time together.', 'Check the worst cell before entering.', 'Defined-risk structures show capped worst cells.'],
      quiz: [
        q('A scenario grid is mainly used to…', ['Predict NIFTY', 'See the position\'s P&L under many combinations of price, IV and time', 'Compute tax', 'Find lot size'], 1, 'It maps the risk surface.'),
        q('Which position shows the most dangerous worst cell?', ['Iron condor', 'Short straddle', 'Bull call spread', 'Long put'], 1, 'Its losses are uncapped.'),
        q('Comparing the IV +5 table with IV −5 shows…', ['Theta', 'Vega exposure', 'Rho', 'Delta only'], 1, 'Differences at the same price come from volatility.'),
        q('Why check columns before expiry, not just at expiry?', ['Positions can lose badly along the way even if fine at expiry', 'Exchanges require it', 'Expiry values are wrong', 'They are identical'], 0, 'Path matters: you may be forced out early.'),
      ],
    },
    legacy('risk', {
      terms: ['Position sizing', 'Risk per trade', 'Stop-loss', 'Expectancy', 'Drawdown'],
      mistakes: [
        'Sizing by available margin instead of by the loss you can accept.',
        'Moving a stop-loss further away once the trade goes against you.',
        'Risking more after losses to "win it back".',
      ],
      quiz: [
        q('Capital ₹5 lakh, risk 1% per trade. Maximum loss per trade is…', ['₹500', '₹5,000', '₹50,000', '₹1,000'], 1, '1% of ₹5 lakh.'),
        q('A 50% drawdown needs what gain to recover?', ['50%', '75%', '100%', '200%'], 2, 'Halving needs doubling.'),
      ],
    }),
    {
      id: 'portfolio-risk',
      title: 'Portfolio risk: VaR, stress tests and limits',
      minutes: 9,
      summary: 'Value-at-risk, historical stress tests, correlation and the limits a disciplined options book runs with.',
      terms: ['Value at risk (VaR)', 'Stress test', 'Correlation', 'Tail risk', 'Drawdown'],
      sections: [
        sec('Value at risk',
          `**Value at risk (VaR)** answers: "On 95 (or 99) days out of 100, how much could I lose at most in a day?" It can be computed by replaying the position through historical moves (historical VaR) or by simulation. VaR says nothing about the bad days **beyond** the threshold; **expected shortfall** (the average of the worst days) does.`,
          formula('1-day 95% VaR ≈ 1.65 × daily P&L standard deviation', 'only for roughly normal P&L; options P&L is rarely normal'),
          ({ lab }) => <RiskToolkit lab={lab} />,
        ),
        sec('Stress tests and limits',
          <Table head={['Stress scenario', 'Index move', 'IV move']} rows={[
            ['Ordinary bad day', '−1.5%', '+2 pts'],
            ['Event gap', '±3%', '+5 to +8 pts'],
            ['Crash day', '−6% to −10%', '+15 pts or more'],
            ['Melt-up', '+4%', '−3 pts'],
          ]} />,
          `A disciplined book sets limits in advance: maximum loss per trade, per day and per month; maximum short vega and short gamma; no naked shorts through scheduled events. Correlations rise in crashes, so "diversified" option positions on NIFTY, NIFTY Bank and large stocks often lose together.`,
          ex('A small trader\'s limits', `Capital ₹10 lakh. Risk per trade 1% (₹10,000). Daily loss limit 2% (₹20,000). Monthly drawdown limit 6%: stop trading and review if reached. Every short-option position must survive the "event gap" row without breaching the daily limit.`),
          warn('VaR from calm periods understates risk. Recompute with volatile periods included, and always look at the worst historical days, not just the 95th percentile.'),
        ),
      ],
      mistakes: [
        'Trusting a VaR number built from a calm period.',
        'Assuming positions on different indices diversify each other in a crash.',
        'Setting risk limits after a loss instead of before trading.',
      ],
      takeaways: ['VaR estimates a bad-but-normal day; expected shortfall looks at the worst days.', 'Stress test with gaps and volatility spikes.', 'Set loss, gamma and vega limits before trading and obey them.'],
      quiz: [
        q('A 95% one-day VaR of ₹20,000 means…', ['You can never lose more than ₹20,000', 'On about 1 day in 20 you may lose more than ₹20,000', 'You will lose ₹20,000 daily', 'It is the maximum profit'], 1, 'VaR is a threshold, not a maximum.'),
        q('Expected shortfall measures…', ['The average loss on the worst days beyond the VaR threshold', 'Average profit', 'Margin', 'Theta'], 0, 'It looks into the tail.'),
        q('In a crash, correlations between Indian index and stock positions usually…', ['Fall', 'Rise', 'Stay fixed', 'Turn negative'], 1, 'Everything tends to fall together.'),
        q('Risk limits should be set…', ['After a loss', 'Before trading', 'Only at year-end', 'Never'], 1, 'Decide calmly, in advance.'),
      ],
    },
  ],
};
