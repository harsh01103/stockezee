import { ex, formula, q, sec, tip, warn } from '../build';
import { Table, type Lesson, type Part } from '../types';
import { ScenarioGrid } from '../widgets/Scenario';
import { StrategyBuilder } from '../widgets/StrategyBuilder';

export const PART5: Part = {
  id: 'p5',
  n: 5,
  title: 'Put strategies',
  level: 'Intermediate',
  blurb: 'Buying puts, protective puts, selling cash-secured puts, bear and bull put spreads, put calendars, ratios and backspreads.',
  lessons: [
    {
      id: 'buying-puts',
      title: 'Buying puts and managing them',
      minutes: 10,
      summary: 'Profiting from a fall with limited risk: strike and expiry choice, puts versus short futures, and what to do once the trade moves.',
      terms: ['Put option', 'Long put', 'Short futures', 'Roll down', 'Bear put spread'],
      demo: { at: 39, label: 'Watch put prices during the 11:43–11:58 drop' },
      sections: [
        sec('Why a put',
          `A **long put** gains as the index falls below the strike, with the loss limited to the premium. The alternative bearish trade, selling futures, gains point for point on the way down but loses point for point on the way up, without limit. The put costs premium; the future costs open-ended risk and margin.`,
          formula('Breakeven at expiry = Strike − Premium paid'),
          <StrategyBuilder compact presets={['long-put', 'bear-put', 'synthetic-put']} initial="long-put" />,
        ),
        sec('On the recorded day',
          ex('A falling afternoon', `On 23 Jun 2026 NIFTY slid from about **24,107** at 11:19 to **23,785** by 15:29. The **24,050 PE** traded at **₹98.45** at 11:19 and about **₹286.75** at 15:19: almost three times its price in four hours, because it moved from out of the money to in the money. One lot bought at 11:19 would have gained about (286.75 − 98.45) × 65 ≈ **₹12,240** before costs.

Notice the fall did not come in a straight line: between 11:43 and 11:58 NIFTY dropped about 103 points, then spent long stretches going sideways. A put holder needed patience through those pauses.`),
        ),
        sec('After you buy',
          `- **Winning:** take profits, or **roll down** (sell the put, buy a lower strike) to take money off the table and keep some downside exposure, or sell a lower put against it to make a **bear put spread** and lock in part of the gain.
- **Losing:** if the reason is gone, exit. Do not keep buying cheaper and cheaper puts to "average down".
- **Holding a stock:** a put can turn into protection for shares you own (next lesson).`,
          tip('Puts on NIFTY are usually priced with more implied volatility than equidistant calls (the skew). You are paying for crash insurance, so you need a real fall to profit.'),
        ),
      ],
      mistakes: [
        'Buying puts after a big fall when IV has already jumped: the bounce plus the IV drop can hurt even if the fall resumes later.',
        'Choosing very far OTM puts for "cheap protection" that rarely pays.',
        'Treating a long put like short futures: the put also needs the fall to be large and timely enough to beat time decay.',
        'Forgetting that put deltas are negative when adding up a position\'s exposure.',
      ],
      takeaways: ['Long put: gains as the index falls, loss limited to premium.', 'Puts versus short futures: premium cost versus open-ended risk.', 'Winners can be rolled down or turned into spreads; losers should be cut when the reason is gone.'],
      quiz: [
        q('A 23,900 PE bought at ₹140. Breakeven at expiry is…', ['23,900', '24,040', '23,760', '23,800'], 2, 'Strike minus premium: 23,760.'),
        q('Compared with selling NIFTY futures, buying a put…', ['Has unlimited loss', 'Has loss limited to the premium', 'Needs no fall to profit', 'Is always cheaper overall'], 1, 'The put\'s worst case is losing its premium.'),
        q('"Rolling down" a winning long put means…', ['Buying a higher put', 'Selling it and buying a lower strike', 'Exercising it', 'Selling calls'], 1, 'It takes profit and keeps some downside exposure.'),
        q('Why do NIFTY puts often look expensive relative to calls?', ['Exchange fees', 'Skew: demand for crash protection lifts put IV', 'Puts have larger lots', 'Interest rates'], 1, 'Downside protection is in demand, so OTM puts carry higher IV.'),
        q('On 23 Jun 2026 the 24,050 PE went from ₹98.45 to about ₹286.75. The main reason was…', ['IV tripled', 'NIFTY fell through the strike, adding intrinsic value', 'Expiry passed', 'A dividend'], 1, 'NIFTY fell about 300 points, making the put ITM.'),
      ],
    },
    protectivePuts(),
    {
      id: 'cash-secured-puts',
      title: 'Selling puts: cash-secured and naked',
      minutes: 9,
      summary: 'Getting paid to agree to buy shares at a lower price, and why the same trade without the cash behind it is dangerous.',
      terms: ['Cash-secured put', 'Naked put', 'Assignment', 'Physical settlement'],
      sections: [
        sec('The idea',
          `Selling a put means agreeing to buy the underlying at the strike if it finishes below it. If you **keep cash aside** to buy the shares (strike × lot size), the trade is **cash-secured**: the worst case is owning shares you were happy to buy, at a price below today's, reduced further by the premium.`,
          <StrategyBuilder compact presets={['naked-put', 'bull-put', 'short-put']} initial="naked-put" />,
          formula('Effective purchase price if assigned = Strike − Premium'),
        ),
        sec('Indian example',
          ex('Buying a bank stock at a discount', `A bank stock trades at **₹1,600**; its lot is 550 shares (illustrative). You would happily own it at ₹1,500. Sell the next-month **₹1,500 put** for **₹18**, collecting **₹9,900**.

- Stock above ₹1,500 at expiry: keep ₹9,900, no shares.
- Stock at ₹1,450: you buy 550 shares at ₹1,500 (₹8.25 lakh) through physical settlement. Your effective price is ₹1,482, and the shares are now worth ₹7.98 lakh.

You must have the full ₹8.25 lakh available, or your broker will close the position before expiry.`),
        ),
        sec('Naked puts on the index',
          `A short NIFTY put has nothing to deliver; it settles in cash. Without the cash behind it, it is just a leveraged long-market bet with capped profit and a large loss in a crash. A 10% fall in NIFTY is about 2,400 points: on one lot that is roughly ₹1.5 lakh minus the premium.`,
          <ScenarioGrid initial="short-put" />,
          warn('Selling OTM puts is sometimes described as "picking up coins". The coins are real, but so is the steamroller: falls are faster than rallies, and IV jumps exactly when you are losing.'),
        ),
      ],
      mistakes: [
        'Selling puts on a stock you would not want to own, just for the premium.',
        'Selling more puts than your cash could cover if all were assigned.',
        'Selling index puts with high leverage before events, when gap risk is highest.',
        'Forgetting that assignment on stock puts means paying the full strike value, not just the margin.',
      ],
      takeaways: ['A cash-secured put is an agreement to buy at the strike, paid for in advance.', 'Effective buy price = strike − premium; you need the full cash.', 'Naked index puts are leveraged market bets with crash risk.'],
      quiz: [
        q('You sell a ₹1,500 put for ₹18 and are assigned. Your effective purchase price is…', ['₹1,500', '₹1,518', '₹1,482', '₹1,600'], 2, 'Strike minus premium.'),
        q('A put is "cash-secured" when…', ['You own the shares', 'You keep the strike value in cash to buy if assigned', 'It is far OTM', 'You also sell a call'], 1, 'The cash covers the purchase obligation.'),
        q('The biggest risk of naked index put selling is…', ['A slow rally', 'A sharp market fall', 'Low IV', 'Dividends'], 1, 'Losses grow quickly in a crash.'),
        q('When is selling a stock put a sensible trade?', ['When you would happily buy the stock at the strike', 'Whenever premium is high', 'Before results with no cash', 'Never'], 0, 'Only sell puts on shares you are willing to own at that price.'),
      ],
    },
    {
      id: 'bear-put-spread',
      title: 'Bear put spreads',
      minutes: 8,
      summary: 'Buy a put, sell a lower one: a cheaper bearish trade with a defined loss and a capped gain.',
      terms: ['Bear put spread', 'Debit spread', 'Vertical spread'],
      sections: [
        sec('The structure',
          `A **bear put spread** buys a higher-strike put and sells a lower-strike put. The short put lowers the cost and the breakeven, and reduces exposure to put skew and time decay, at the price of capping profit at the lower strike.`,
          formula('Max loss = Net debit · Max profit = Width − Net debit · Breakeven = Upper strike − Net debit'),
          <StrategyBuilder compact presets={['bear-put', 'long-put']} initial="bear-put" />,
        ),
        sec('Indian example',
          ex('A measured bearish view (illustrative)', `NIFTY 24,000, you expect a dip towards 23,700 this week. Buy the **24,000 PE** at ₹130, sell the **23,700 PE** at ₹40. Debit **₹90** (₹5,850 a lot). Max profit (300 − 90) × 65 = **₹13,650** at or below 23,700. Breakeven **23,910**, compared with 23,870 for the put alone.`),
          tip('The sold put is usually priced at a higher IV than the bought put because of skew, so bear put spreads often recover some of the skew cost.'),
        ),
      ],
      mistakes: [
        'Setting the short strike too close, leaving little reward for a correct view.',
        'Closing the long put and leaving the short put open.',
        'Using a bear put spread for a crash view: the profit is capped exactly where a crash would pay most.',
      ],
      takeaways: ['Bear put spread = long higher put + short lower put.', 'Cheaper than a put alone, with capped profit.', 'Put the short strike at your downside target.'],
      quiz: [
        q('Long 24,000 PE ₹130, short 23,700 PE ₹40. Max profit per unit is…', ['₹90', '₹210', '₹300', '₹130'], 1, 'Width 300 − debit 90 = ₹210.'),
        q('Its breakeven is…', ['23,910', '23,870', '23,700', '24,090'], 0, 'Upper strike − debit = 23,910.'),
        q('Which view suits a bear put spread better than a long put?', ['A crash', 'A measured fall to a target', 'A big rally', 'A flat market'], 1, 'The profit is capped at the target; you pay less for it.'),
        q('How does skew help a bear put spread?', ['It does not', 'The lower put you sell is priced at a higher IV, recovering cost', 'It removes margin', 'It doubles delta'], 1, 'Lower strikes usually carry richer IV.'),
      ],
    },
    {
      id: 'bull-put-spread',
      title: 'Bull put spreads',
      minutes: 8,
      summary: 'Sell a put, buy a lower one: a credit trade that wins if the index holds above the short strike.',
      terms: ['Bull put spread', 'Credit spread', 'Max loss'],
      sections: [
        sec('The structure',
          `A **bull put spread** sells a higher-strike put and buys a lower one for a net credit. You keep the credit if the index stays above the short strike; the long put caps the loss in a fall. It is the put-side twin of the bear call spread and a defined-risk replacement for a naked short put.`,
          formula('Max profit = Credit · Max loss = Width − Credit · Breakeven = Short strike − Credit'),
          <StrategyBuilder compact presets={['bull-put', 'naked-put']} initial="bull-put" />,
        ),
        sec('Indian example',
          ex('Support you trust (illustrative)', `NIFTY 24,000 with buyers repeatedly stepping in near 23,800. Sell the **23,800 PE** at ₹60, buy the **23,600 PE** at ₹25. Credit **₹35** (₹2,275 a lot). Max loss (200 − 35) × 65 = **₹10,725** below 23,600. Breakeven **23,765**.

The trade wins in three of four scenarios (up, flat, small fall) and loses in the fourth. That is why the loss is larger than the gain.`),
          <ScenarioGrid initial="bull-put" />,
        ),
      ],
      mistakes: [
        'Placing the short strike just above an obvious support level that everyone else sees too; stops cluster below it.',
        'Holding through an event when a gap could jump the whole spread.',
        'Comparing it with a long call by win rate rather than by expected value after costs.',
      ],
      takeaways: ['Bull put spread = short higher put + long lower put, for a credit.', 'It wins if the index holds above the short strike.', 'Defined risk makes it safer than a naked short put.'],
      quiz: [
        q('Short 23,800 PE ₹60, long 23,600 PE ₹25. Max loss per unit is…', ['₹35', '₹165', '₹200', 'Unlimited'], 1, 'Width 200 − credit 35 = ₹165.'),
        q('Its breakeven is…', ['23,765', '23,835', '23,600', '23,800'], 0, 'Short strike − credit.'),
        q('A bull put spread is…', ['Long vega', 'Short theta', 'Long theta and short vega above the short strike', 'Delta negative'], 2, 'It earns decay and gains if IV falls while the index holds up.'),
        q('Which is the defined-risk version of a naked short put?', ['Bear put spread', 'Bull put spread', 'Long straddle', 'Protective put'], 1, 'Adding a lower long put caps the loss.'),
      ],
    },
    {
      id: 'put-calendars-ratios',
      title: 'Put calendars, ratios and backspreads',
      minutes: 9,
      summary: 'The put versions of time spreads and ratio spreads, and why skew makes them behave a little differently.',
      terms: ['Put calendar', 'Put ratio spread', 'Put backspread', 'Skew'],
      sections: [
        sec('Three structures',
          <Table head={['Structure', 'Legs', 'Best outcome', 'Danger']} rows={[
            ['Put calendar', 'Short near put, long far put, same strike', 'Index near the strike at near expiry', 'A big move; falling IV'],
            ['Put ratio spread (1×2)', 'Long one put, short two lower puts', 'Index finishes at the lower strike', 'A crash below the lower breakeven'],
            ['Put backspread (1×2)', 'Short one put, long two lower puts', 'A crash', 'A modest fall into the valley'],
          ]} />,
          <StrategyBuilder compact presets={['put-calendar', 'put-ratio', 'put-backspread']} initial="put-ratio" />,
        ),
        sec('Skew matters here',
          `Because lower-strike puts carry higher IV, the two puts you sell in a put ratio spread are relatively expensive: the trade often comes for a credit. That same richness makes a put backspread costlier. Crashes also tend to come with IV spikes, which help the backspread and hurt the ratio spread even more.`,
          ex('Put ratio before a quiet expiry (illustrative)', `NIFTY 24,000. Buy one **23,900 PE** at ₹95, sell two **23,700 PE** at ₹48. Net credit **₹1**. Best case at 23,700: profit about **₹13,065** a lot. Below the lower breakeven of about 23,500, the extra short put loses ₹65 for each point; a 1,500-point crash to 22,500 costs about ₹65,000.`),
          warn('A put ratio spread is a short put underneath. Use one only with a plan to buy back the extra put if the index heads for the lower strike.'),
        ),
      ],
      mistakes: [
        'Running a put ratio spread into a crash-prone period (elections, budget) without protection.',
        'Using a put backspread for a mild bearish view: the valley sits right where a mild fall ends.',
        'Ignoring that IV tends to rise in falls, which changes the value of all three structures before expiry.',
      ],
      takeaways: ['Put calendar, ratio and backspread mirror their call versions.', 'Skew makes sold lower puts rich and bought lower puts expensive.', 'Put ratio spreads carry crash risk; backspreads want crashes.'],
      quiz: [
        q('Long one 23,900 PE, short two 23,700 PE. The danger is…', ['A rally', 'A crash below the lower breakeven', 'Flat markets', 'Time decay'], 1, 'The extra short put loses in a large fall.'),
        q('A put backspread is designed for…', ['Quiet markets', 'A sharp fall', 'A slow rise', 'Collecting dividends'], 1, 'It owns more puts than it sells.'),
        q('Why do put ratio spreads often open for a credit on NIFTY?', ['Lower-strike puts carry higher IV (skew)', 'Exchange rebates', 'Puts have no time value', 'Interest rates'], 0, 'The rich lower puts pay for the upper put.'),
        q('In a sharp fall, implied volatility usually…', ['Falls', 'Rises', 'Stays the same', 'Goes to zero'], 1, 'Fear lifts IV, especially on puts.'),
      ],
    },
  ],
};

function protectivePuts(): Lesson {
  return {
    id: 'protective-puts',
    title: 'Protective puts: insurance for shares and portfolios',
    minutes: 9,
    summary: 'Owning shares or the index plus a put: what the insurance costs, how to choose the deductible, and when it is worth it.',
    terms: ['Protective put', 'Married put', 'Hedge', 'Deductible'],
    sections: [
      sec('Insurance with a deductible',
        `A **protective put** (or married put) is a long put held against shares or the index you own. Below the strike, losses on the holding are offset by the put; above it, you keep the upside minus the premium. The distance between the current price and the strike is your **deductible**: the loss you accept before the insurance pays.`,
        formula('Worst case at expiry = (Purchase price − Strike) + Premium'),
        <StrategyBuilder compact presets={['protective-put', 'collar']} initial="protective-put" />,
      ),
      sec('Indian examples',
        ex('A stock you will not sell', `You hold 500 shares of a ₹1,420 stock ahead of results and do not want to sell for tax reasons. Buy the **₹1,360 put** for **₹14** (₹7,000). If results disappoint and the stock falls to ₹1,200, the put is worth ₹160: your loss is capped at (1,420 − 1,360 + 14) × 500 = **₹37,000** instead of ₹1.1 lakh.`),
        ex('Insuring a portfolio with NIFTY puts', `A ₹30 lakh portfolio that moves roughly with NIFTY (beta ≈ 1) can be protected with NIFTY puts covering ₹30 lakh of index exposure, about **two lots** at NIFTY 24,000 (₹15.6 lakh each). Part 8 shows how beta changes the number of lots.`),
      ),
      sec('Is it worth it?',
        `Puts cost money every month. Rolling 3%-OTM monthly NIFTY puts all year can cost several percent of the portfolio, a big drag on returns. Many investors protect only around specific risks (events, a large gain they want to lock in) or use collars (sell a call to pay for the put).`,
        <Table head={['Strike', 'Premium', 'Deductible', 'Use']} rows={[
          ['ATM', 'High', 'None', 'Short, specific risk; you want no downside'],
          ['3–5% OTM', 'Moderate', 'Moderate', 'The usual compromise'],
          ['10% OTM', 'Low', 'Large', 'Disaster protection only'],
        ]} />,
      ),
    ],
    mistakes: [
      'Buying protection after a fall, when puts are most expensive.',
      'Rolling expensive near-the-money puts every month and wondering why returns lag.',
      'Insuring a portfolio with the wrong number of lots by ignoring beta.',
      'Letting the put expire just before the event it was bought for.',
    ],
    takeaways: ['Protective put = holding + long put; the strike sets the deductible.', 'Losses below the strike are offset; upside is kept minus the premium.', 'Protection costs money: target specific risks or use collars.'],
    quiz: [
      q('Shares bought at ₹1,420, ₹1,360 put bought for ₹14. Worst loss per share at expiry is…', ['₹14', '₹60', '₹74', 'Unlimited'], 2, '(1,420 − 1,360) + 14 = ₹74.'),
      q('The "deductible" of a protective put is…', ['The premium', 'The gap between the current price and the strike', 'The lot size', 'The tax'], 1, 'The loss you accept before the put starts paying.'),
      q('Why is buying puts right after a crash expensive?', ['Lot sizes rise', 'Implied volatility has jumped', 'Puts are not traded then', 'Brokerage doubles'], 1, 'Fear lifts IV and premiums.'),
      q('A cheaper alternative that sells upside to pay for protection is…', ['A straddle', 'A collar', 'A ratio write', 'A box'], 1, 'Collar = protective put + covered call.'),
    ],
  };
}
