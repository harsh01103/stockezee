import { ex, formula, q, sec, tip, warn } from '../build';
import { legacy } from './legacy';
import type { Part } from '../types';
import { BinomialTree } from '../widgets/BinomialTree';
import { IvSolver, PriceCurveDays } from '../widgets/Misc';
import { PricingLab, ThetaCompare, ValueSplit } from '../widgets/Pricing';

export const PART2: Part = {
  id: 'p2',
  n: 2,
  title: 'Pricing',
  level: 'Beginner',
  blurb: 'What drives an option\'s price, the binomial and Black-Scholes models, put-call parity and the Greeks.',
  lessons: [
    legacy('pricing', {
      terms: ['Implied volatility', 'Black-Scholes model', 'Interest rate', 'Time to expiry'],
      mistakes: [
        'Expecting a call to rise one-for-one with NIFTY. It moves by roughly its delta, and time decay and IV changes pull against it.',
        'Ignoring implied volatility when comparing two trades: the same strike can be cheap one week and expensive the next.',
        'Assuming interest rates do not matter. For short-dated NIFTY options they matter little, for long-dated ones they matter a lot.',
      ],
      quiz: [
        q('All else equal, which change makes a put more expensive?', ['NIFTY rises', 'Implied volatility rises', 'Time passes', 'The strike falls'], 1, 'Higher volatility raises both call and put prices.'),
        q('Which input to the pricing model cannot be observed directly?', ['Strike', 'Spot', 'Volatility over the option\'s life', 'Time to expiry'], 2, 'Future volatility is unknown; the market\'s estimate of it is implied volatility.'),
      ],
    }),
    {
      id: 'time-value',
      title: 'Intrinsic value, time value and the price curve',
      minutes: 8,
      summary: 'Why an option is worth more than its intrinsic value, why that extra shrinks with time, and what the curved price line teaches you.',
      terms: ['Intrinsic value', 'Time value', 'Convexity', 'Moneyness'],
      sections: [
        sec('Two layers of every premium',
          `Every premium is **intrinsic value** (what it would pay if expiry were now) plus **time value** (the rest). Time value is the market's price for the chance that things get better before expiry. It exists because the option holder keeps the good outcomes and can walk away from the bad ones.`,
          formula('Premium = Intrinsic value + Time value', 'time value ≥ 0 for options that can be exercised at expiry'),
          <ValueSplit />,
        ),
        sec('The curved price line',
          `Plot an option's price against the index and you get a **curve**, not the sharp hockey stick of the expiry payoff. Far below the strike a call behaves like nothing; far above it moves almost one-for-one with the index; around the strike it bends. That bend is where time value is largest, and it is what gives option buyers their **convexity**: gains accelerate and losses slow down as the index moves.

As expiry approaches the curve tightens towards the hockey stick, and the bend becomes sharper. Near expiry, a small move around the strike swings the option's price wildly.`,
          <PriceCurveDays />,
        ),
        sec('On the recorded day',
          ex('Recorded time value', `At **13:19** on 23 Jun 2026, NIFTY was about **23,920** with 7.1 days to the weekly expiry. The **23,750 CE** traded at **₹284.20**: intrinsic value 23,920 − 23,750 = 170, so time value was **₹114.20**. The ATM **23,900 CE** at **₹189.50** was almost all time value (intrinsic ≈ 20). The OTM **24,050 CE** at **₹116.90** was all time value.`),
          tip('Notice that time value is largest at the money and smaller both deeper in and further out of the money.'),
        ),
      ],
      mistakes: [
        'Calling an ITM option "safe" because it has intrinsic value. Its time value still decays, and the intrinsic part moves with the index.',
        'Reading the expiry payoff as the price you would get today. Before expiry the curve sits above the hockey stick.',
        'Buying far-OTM options because "they can go up 10 times". They usually expire at zero; their price is all time value.',
      ],
      takeaways: ['Premium = intrinsic + time value; time value is the price of possibility.', 'Time value peaks at the money and melts to zero by expiry.', 'The price curve bends around the strike; the bend sharpens near expiry.'],
      quiz: [
        q('NIFTY 23,920; 23,750 CE at ₹284.20. Its time value is…', ['₹284.20', '₹170', '₹114.20', '₹0'], 2, 'Intrinsic 170, so time value is 284.20 − 170 = ₹114.20.'),
        q('Where is the price curve most bent?', ['Deep ITM', 'Near the strike', 'Far OTM', 'Everywhere equally'], 1, 'Around the strike the option changes from behaving like nothing to behaving like the index.'),
        q('What happens to the price curve as expiry approaches?', ['It flattens', 'It tightens towards the expiry payoff', 'It moves to the right', 'Nothing'], 1, 'Time value shrinks and the curve approaches the hockey stick.'),
        q('A deep ITM call\'s premium is mostly…', ['Time value', 'Intrinsic value', 'Volatility', 'Interest'], 1, 'Deep ITM options carry little time value; most of the price is intrinsic.'),
      ],
    },
    {
      id: 'binomial',
      title: 'The binomial model: pricing with a tree',
      minutes: 10,
      summary: 'Build an option price from scratch with up-and-down steps. The simplest honest model, and the one that explains American exercise.',
      terms: ['Binomial model', 'Risk-neutral probability', 'Replicating portfolio', 'Backward induction'],
      sections: [
        sec('One step',
          `Imagine NIFTY can only do one of two things over the next period: go up by a set factor or down by a set factor. A call's value is then known in both branches. Here is the key idea: you can build a mix of the index and cash that pays exactly the same as the call in both branches. If two things always pay the same, they must cost the same today, otherwise there is free money.

That replicating mix gives the option's price without needing anyone's opinion of whether up or down is more likely. Mathematically it is the same as averaging the two outcomes with a special **risk-neutral probability** p and discounting at the risk-free rate.`,
          formula('Value = e^(−r·Δt) × [ p × value_up + (1 − p) × value_down ]', 'p = (e^(r·Δt) − d) / (u − d), with u = e^(σ√Δt) and d = 1/u'),
        ),
        sec('Many steps',
          `Chain the steps together and you get a tree. Start at the end, where each node is worth its intrinsic value, and walk backwards node by node (**backward induction**). With enough steps the tree's answer converges to the Black-Scholes price for European options.

For **American** options, at each node you compare holding with exercising now and keep the larger. That is how the tree shows exactly where early exercise would be rational.`,
          <BinomialTree />,
          tip('Set steps to 1 and work the number out with the formula above; then raise steps and watch the price settle near the Black-Scholes value.'),
        ),
        sec('A worked one-step example',
          ex('NIFTY in one step', `NIFTY is **24,000**. Over one step it goes to **24,600** or **23,400**. A **24,000 call** is worth **600** if up and **0** if down. Ignore interest for simplicity. Buying **0.5** units of NIFTY (worth 12,000) and borrowing **11,700** pays 12,300 − 11,700 = **600** if up and 11,700 − 11,700 = **0** if down: exactly the call. So the call costs 12,000 − 11,700 = **₹300**. Notice we never asked how likely an up-move was.`),
        ),
      ],
      mistakes: [
        'Thinking the risk-neutral probability is a forecast. It is a pricing device that makes the replication work, not the chance of a rise.',
        'Using too few steps and trusting the answer. A 3-step tree is for learning; prices need dozens or hundreds of steps.',
        'Forgetting dividends: they change the up-probability and can make early exercise of calls rational.',
      ],
      takeaways: ['An option can be copied by a mix of the underlying and cash; same payoff means same price.', 'Trees value options backwards from expiry with risk-neutral probabilities.', 'American exercise is handled by comparing hold vs exercise at every node.'],
      quiz: [
        q('In the one-step example, why is the call worth ₹300?', ['Because up and down are equally likely', 'Because a mix of NIFTY and borrowing costing ₹300 pays the same in both outcomes', 'Because the strike is 24,000', 'Because of volatility smile'], 1, 'Replication: identical payoffs must have identical prices.'),
        q('Backward induction means…', ['Pricing from today forwards', 'Starting at expiry values and working back to today', 'Averaging many paths', 'Using last week\'s price'], 1, 'The tree is valued from expiry back to the root.'),
        q('As the number of steps grows, a European tree price approaches…', ['Zero', 'Intrinsic value', 'The Black-Scholes price', 'The strike'], 2, 'The binomial model converges to Black-Scholes.'),
        q('Where does the American early-exercise decision enter the tree?', ['Only at expiry', 'At every node: keep the larger of hold and exercise', 'Only at the root', 'It cannot be modelled'], 1, 'Each node compares continuation value with exercise value.'),
        q('The risk-neutral probability p is…', ['The real chance of a rise', 'A device that makes expected growth equal the risk-free rate', 'Always 0.5', 'The delta'], 1, 'It is defined so the tree grows at the risk-free rate, which makes replication pricing work.'),
      ],
    },
    {
      id: 'black-scholes',
      title: 'Black-Scholes and implied volatility',
      minutes: 10,
      summary: 'The five inputs, what the formula assumes, where it breaks in Indian markets, and how traders use it backwards to read implied volatility.',
      terms: ['Black-Scholes model', 'Implied volatility', 'Lognormal distribution', 'Volatility smile', 'Fat tails'],
      sections: [
        sec('The formula without fear',
          `Black-Scholes prices a European option from five inputs: **index level, strike, time, interest rate and volatility**. Four are known; volatility is not. The formula is the limit of the binomial tree with infinitely many tiny steps.`,
          formula('Call = S·N(d₁) − K·e^(−rT)·N(d₂)', 'N(·) is the standard normal probability; d₁ and d₂ depend on S/K, r, σ and T'),
          `Read it as: *the expected value at expiry of receiving the index when the call finishes in the money, minus paying the strike, in today's money*. N(d₂) is roughly the risk-neutral chance of finishing in the money; N(d₁) is the call's delta.`,
          <PricingLab />,
        ),
        sec('What it assumes, and where reality differs',
          `- **Constant volatility.** Real volatility changes all the time and differs by strike (the smile, Part 9).
- **Lognormal prices, no jumps.** NIFTY gaps on results, elections and global shocks; tails are fatter than the model expects.
- **Continuous, free hedging.** Real hedging is discrete and costs money.
- **European exercise.** True for NSE.

Desks keep the formula anyway, because it is a consistent *language*: they quote options in implied volatility and let the smile carry the corrections.`,
          warn('Never treat a model price as the "fair" price. It is fair only under the model\'s assumptions; the market price contains information the model does not.'),
        ),
        sec('Using the formula backwards: implied volatility',
          `Given a market price, you can solve for the volatility that makes the formula match. That number is **implied volatility (IV)**: the market's price of uncertainty, expressed in a way you can compare across strikes, expiries and days.`,
          ex('Recorded IV', `At 13:19 on 23 Jun 2026 the 23,900 CE traded at **₹189.50** with NIFTY near 23,920 and about 7.1 days left. Solving Black-Scholes gives an IV of roughly **12%**. Later that afternoon, after NIFTY had slid further, the ATM 23,800 CE at 15:19 implied about **12.5%**: options got slightly dearer as the market fell.`),
          <IvSolver />,
        ),
      ],
      mistakes: [
        'Believing the model\'s probability of finishing in the money is the real-world probability. It is risk-neutral and assumes no drift or jumps.',
        'Comparing option prices across strikes in rupees instead of IV.',
        'Using Black-Scholes for deep ITM stock options around dividends without adjusting for the dividend.',
        'Plugging historical volatility into the model and calling the result "fair value": the market prices future volatility, not past.',
      ],
      takeaways: ['Black-Scholes needs five inputs; only volatility is unknown.', 'Its assumptions (constant vol, no jumps) are wrong in detail but it is the market\'s common language.', 'Implied volatility is the volatility that makes the model match the market price.'],
      quiz: [
        q('Which input makes Black-Scholes prices disagree between traders?', ['Strike', 'Time', 'Volatility', 'Interest rate on a 7-day option'], 2, 'Everyone sees the same strike and time; their volatility estimates differ.'),
        q('Implied volatility is…', ['Last month\'s volatility', 'The volatility that makes the model price equal the market price', 'The VIX of another index', 'A broker\'s forecast'], 1, 'IV is backed out of market prices.'),
        q('Which real-world feature does Black-Scholes ignore?', ['Time decay', 'Price jumps and fat tails', 'Interest rates', 'Strike prices'], 1, 'The model assumes smooth lognormal moves without jumps.'),
        q('N(d₁) in the call formula is approximately the call\'s…', ['Theta', 'Vega', 'Delta', 'Rho'], 2, 'For a call, delta = N(d₁).'),
      ],
    },
    legacy('parity', {
      terms: ['Put-call parity', 'Synthetic position', 'Forward price', 'Conversion', 'Reversal'],
      demo: { at: 0, label: 'Check parity on the 24,100 strike at 11:19' },
      mistakes: [
        'Testing parity with stale last prices; use simultaneous bid and ask.',
        'Forgetting the interest term K·e^(−rT): over weeks it is only a few points, over months it is large.',
        'Thinking a parity gap is free money. After costs and the bid-ask spread, most gaps vanish.',
      ],
      quiz: [
        q('At 11:19, the 24,100 CE was ₹157.10 and the PE ₹119.40. C − P is about…', ['₹276.5', '₹37.7', '₹0', '₹119.4'], 1, '157.10 − 119.40 = ₹37.70, close to S − K·e^(−rT) at that moment.'),
        q('Long call + short put at the same strike behaves like…', ['A long put', 'Long futures (synthetic long)', 'A straddle', 'Cash'], 1, 'That pair is a synthetic long position in the underlying.'),
      ],
    }),
    legacy('delta', {
      terms: ['Delta', 'Hedge ratio'],
      demo: { at: 39, label: 'See deltas during the sharp 11:43–11:58 drop' },
      mistakes: [
        'Treating delta as fixed. It changes as the index moves (gamma) and as time passes.',
        'Adding call and put deltas without signs: put deltas are negative.',
        'Using delta as an exact probability of expiring ITM; it is only a rough guide.',
      ],
      quiz: [
        q('A 0.40-delta NIFTY call, NIFTY rises 50 points. The option should gain about…', ['₹50', '₹20', '₹40', '₹0.40'], 1, '0.40 × 50 = about ₹20 per unit (ignoring gamma and theta).'),
        q('Net delta of long 2 calls (0.5 each) and short 1 future (delta 1) per lot unit is…', ['+2', '0', '−1', '+1'], 1, '2 × 0.5 − 1 = 0: delta neutral.'),
      ],
    }),
    legacy('gamma', {
      terms: ['Gamma', 'Delta'],
      mistakes: [
        'Selling options on expiry day without respecting gamma: tiny moves swing the P&L violently.',
        'Thinking long gamma is free. You pay for it with theta every day.',
        'Ignoring that gamma is highest at the money and near expiry.',
      ],
      quiz: [
        q('Gamma is highest for…', ['Deep ITM options far from expiry', 'ATM options close to expiry', 'Far OTM options', 'Futures'], 1, 'Gamma peaks at the money and grows as expiry approaches.'),
        q('A short straddle is…', ['Long gamma', 'Short gamma', 'Gamma neutral', 'Long vega'], 1, 'Selling options makes you short gamma: big moves hurt.'),
      ],
    }),
    legacy('theta', {
      terms: ['Theta', 'Time decay'],
      mistakes: [
        'Assuming decay is linear. It accelerates in the final days, especially for ATM options.',
        'Selling far-OTM weeklies for "safe theta" and ignoring the gap risk that pays for it.',
        'Holding a long option over a weekend expecting nothing to happen: calendar days still count in most models.',
      ],
      quiz: [
        q('Theta of −₹12 per day on one NIFTY lot (65 units) means the position loses about … per day from time alone.', ['₹12', '₹780', '₹65', '₹0'], 1, '−12 × 65 = −₹780 a day if nothing else changes.'),
        q('Time decay is fastest for…', ['Deep ITM options', 'ATM options in the last few days', 'Long-dated OTM options', 'Futures'], 1, 'ATM time value collapses fastest near expiry.'),
      ],
      more: [sec('Compare decay', <ThetaCompare />)],
    }),
    legacy('vega', {
      terms: ['Vega', 'Implied volatility'],
      mistakes: [
        'Buying options before an event and losing money even though the index moved in your favour: IV fell more than the move paid.',
        'Ignoring that long-dated options have far more vega than weeklies.',
        'Thinking vega only matters to "volatility traders": every option position has it.',
      ],
      quiz: [
        q('Vega of ₹9 per unit per IV point; IV falls 3 points. The option loses about…', ['₹3', '₹27 per unit', '₹9', 'Nothing'], 1, '9 × 3 = ₹27 per unit.'),
        q('Which option has the most vega?', ['A 3-day ATM option', 'A 90-day ATM option', 'A 3-day far OTM option', 'A future'], 1, 'Vega grows with time to expiry.'),
      ],
    }),
    legacy('greeks', {
      terms: ['Delta', 'Gamma', 'Theta', 'Vega', 'Delta hedging'],
      mistakes: [
        'Looking at one Greek at a time. A position\'s P&L is the sum of delta, gamma, theta and vega effects together.',
        'Forgetting the Greeks change as the market moves: yesterday\'s neutral position may not be neutral today.',
        'Hedging delta too often and paying away more in costs than the hedge saves.',
      ],
      quiz: [
        q('A long straddle is typically…', ['Short gamma, long theta', 'Long gamma, short theta, long vega', 'Delta +1', 'Vega neutral'], 1, 'Long options: long gamma and vega, paying theta.'),
        q('A delta-neutral short strangle makes money mainly from…', ['Direction', 'Time decay and falling IV', 'A big move', 'Rising IV'], 1, 'It is short gamma and vega, long theta.'),
      ],
    }),
    legacy('expected-move', {
      terms: ['Expected move', 'Standard deviation', 'Implied volatility'],
      mistakes: [
        'Treating the one-standard-deviation range as a guarantee: about a third of outcomes land outside it.',
        'Using annual IV with trading days in one place and calendar days in another; be consistent.',
        'Ignoring that real markets have fatter tails than the normal curve.',
      ],
      quiz: [
        q('NIFTY 24,000, IV 14%, 7 days. The 1-sd move is about…', ['±88', '±233', '±465', '±930'], 2, '24,000 × 0.14 × √(7/365) ≈ 24,000 × 0.0194 ≈ ±465 points.'),
        q('Roughly how often does the index finish outside a 1-sd range?', ['Never', 'About one time in three', 'About one in a hundred', 'Always'], 1, 'A 1-sd range holds about 68% of outcomes in the model.'),
      ],
    }),
  ],
};
