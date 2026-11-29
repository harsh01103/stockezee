import { ex, formula, q, sec, tip, warn } from '../build';
import { Table, type Part } from '../types';
import { ScenarioGrid } from '../widgets/Scenario';
import { StrategyBuilder } from '../widgets/StrategyBuilder';

export const PART4: Part = {
  id: 'p4',
  n: 4,
  title: 'Call spreads',
  level: 'Intermediate',
  blurb: 'Bull and bear call spreads, calendars, butterflies, ratio spreads, backspreads, diagonals and how to combine them.',
  lessons: [
    {
      id: 'bull-call-spread',
      title: 'Bull call spreads',
      minutes: 9,
      summary: 'Buy a call, sell a higher one: a cheaper, defined-risk bullish trade with a capped upside.',
      terms: ['Bull call spread', 'Debit spread', 'Vertical spread', 'Breakeven', 'Max profit'],
      demo: { at: 0, label: 'Price a 24,100/24,300 call spread at the 11:19 open' },
      sections: [
        sec('The structure',
          `A **bull call spread** buys a call at a lower strike and sells a call at a higher strike, same expiry. The short call pays for part of the long call. You give up gains above the upper strike in exchange for a lower cost, a lower breakeven and less exposure to time decay and volatility.`,
          formula('Max loss = Net debit · Max profit = Strike width − Net debit · Breakeven = Lower strike + Net debit'),
          <StrategyBuilder compact presets={['bull-call', 'long-call']} initial="bull-call" spot={24100} />,
        ),
        sec('Indian example',
          ex('NIFTY weekly spread (illustrative prices)', `NIFTY 24,100, a week to expiry. Buy the **24,100 CE at ₹157**, sell the **24,300 CE at ₹70**. Net debit **₹87** (₹5,655 per lot of 65).

- Max loss ₹87 × 65 = **₹5,655** if NIFTY is at or below 24,100 at expiry.
- Max profit (200 − 87) × 65 = **₹7,345** at or above 24,300.
- Breakeven **24,187**, against 24,257 for the call alone.

Margin: because the short call is covered by the long call, the spread needs roughly the net debit plus a small amount, not the large naked-short margin.`),
        ),
        sec('Choosing strikes',
          <Table head={['Choice', 'Effect']} rows={[
            ['Long strike ITM, short ATM', 'High probability, small reward; behaves like a cheap synthetic long'],
            ['Long ATM, short one or two strikes OTM', 'Balanced: the usual starting point'],
            ['Both OTM', 'Cheap lottery-style spread; needs a decent rally'],
            ['Wider strikes', 'More reward and more cost, closer to a plain long call'],
          ]} />,
          tip('Put the short strike where you think the rally will stall, for example just below a resistance level or at the expected move.'),
        ),
      ],
      mistakes: [
        'Closing the long call and leaving the short call open: you are now naked short.',
        'Expecting the spread to reach full value long before expiry: with time left, the short call still has value and caps the gain.',
        'Choosing strikes so wide that the spread costs almost as much as the single call, losing the point of spreading.',
        'Placing the short leg first, which leaves you briefly naked and margin-heavy.',
      ],
      takeaways: ['Bull call spread = long lower call + short higher call.', 'Risk and reward are both capped; breakeven is lower than the plain call\'s.', 'Put the short strike where you expect the move to stall.'],
      quiz: [
        q('Long 24,000 CE at ₹180, short 24,200 CE at ₹90. Max profit per unit is…', ['₹90', '₹110', '₹200', 'Unlimited'], 1, 'Width 200 − debit 90 = ₹110.'),
        q('The breakeven of that spread at expiry is…', ['24,090', '24,180', '24,200', '24,000'], 0, 'Lower strike + net debit = 24,090.'),
        q('Compared with the long call alone, the spread has…', ['More vega', 'Less cost and a capped upside', 'Unlimited loss', 'Higher breakeven'], 1, 'The sold call reduces cost and caps profit.'),
        q('Why does a bull call spread need little margin?', ['It is free', 'The short call is covered by the long call', 'SEBI exempts spreads', 'Margins apply only to puts'], 1, 'The long call caps the short call\'s risk.'),
        q('Mid-way through the week NIFTY is above the upper strike. The spread is usually worth…', ['Exactly the full width', 'Less than the full width, because the short call still has time value', 'Zero', 'More than the width'], 1, 'Full value is reached only near expiry.'),
      ],
    },
    {
      id: 'bear-call-spread',
      title: 'Bear call spreads',
      minutes: 8,
      summary: 'Sell a call and buy a higher one for protection: a credit trade that wins if NIFTY stays below the short strike.',
      terms: ['Bear call spread', 'Credit spread', 'Max loss', 'Margin'],
      sections: [
        sec('The structure',
          `A **bear call spread** sells a lower-strike call and buys a higher-strike call. You receive a **net credit**. You keep it all if the index finishes below the short strike; the long call caps the loss if the market rallies.`,
          formula('Max profit = Net credit · Max loss = Strike width − Net credit · Breakeven = Short strike + Net credit'),
          <StrategyBuilder compact presets={['bear-call', 'short-call']} initial="bear-call" />,
        ),
        sec('On the recorded day',
          ex('A spread that would have worked', `On 23 Jun 2026 NIFTY drifted from about 24,107 at 11:19 to 23,785 at the close. A trader who at 12:19 (NIFTY ≈ 23,965) sold the **24,050 CE at ₹133.10** and bought a call 200 points higher for roughly ₹55 (illustrative) took in about **₹78**. By the close the 24,050 CE had fallen to around ₹81 at 15:19, so the spread could have been bought back for well under the credit with six days of time value still left in it.`),
          tip('A credit spread profits from three things at once: the index not rising, time passing and IV falling. That is why it suits a mildly bearish or neutral view when options are expensive.'),
        ),
        sec('Managing it',
          `- Close early when most of the credit is earned (many traders take 50–70%) instead of waiting for the last few rupees.
- If NIFTY reaches the short strike, decide in advance: close, roll up and out, or accept the defined loss.
- Keep the width modest: wide spreads bring larger losses when wrong.`,
          warn('Win rates on credit spreads look high because the loss is larger than the gain. Judge them on average profit per trade after costs, not on how often they win.'),
        ),
      ],
      mistakes: [
        'Collecting a tiny credit for a wide spread: one bad week erases months of wins.',
        'Holding to expiry for the last few rupees and getting caught by an expiry-day rally.',
        'Forgetting that the long leg is what limits margin and risk; never leave the short leg alone.',
      ],
      takeaways: ['Bear call spread = short lower call + long higher call, for a credit.', 'It wins if the index stays below the short strike; the loss is capped.', 'Take profits early and judge by average profit, not win rate.'],
      quiz: [
        q('Short 24,100 CE at ₹120, long 24,300 CE at ₹50. Max loss per unit is…', ['₹70', '₹130', '₹200', 'Unlimited'], 1, 'Width 200 − credit 70 = ₹130.'),
        q('That spread breaks even at expiry at…', ['24,170', '24,100', '24,230', '24,300'], 0, 'Short strike + credit = 24,170.'),
        q('Which helps a bear call spread?', ['A sharp rally', 'Rising IV', 'Time passing with NIFTY below the short strike', 'A gap up'], 2, 'It is short theta and short vega below the short strike.'),
        q('Why do many traders close credit spreads at 50–70% of max profit?', ['Exchange rules', 'The remaining profit is small compared with the risk still carried', 'Margin doubles at 50%', 'Taxes'], 1, 'The last part of the credit carries most of the remaining risk.'),
      ],
    },
    {
      id: 'calendar-spreads',
      title: 'Calendar spreads',
      minutes: 9,
      summary: 'Sell a near-dated option and buy a later one at the same strike: profit from faster decay of the near leg.',
      terms: ['Calendar spread', 'Time spread', 'Term structure', 'Vega', 'Theta'],
      sections: [
        sec('Why a calendar works',
          `Time value does not decay evenly: a weekly option loses value much faster than a monthly one. A **calendar spread** sells the fast-decaying near expiry and buys the slower-decaying far expiry at the same strike. If the index sits near the strike, the near option collapses while the far one keeps most of its value.

A calendar is **long vega**: a rise in implied volatility helps, mostly through the longer-dated leg.`,
          <StrategyBuilder compact presets={['calendar', 'put-calendar']} initial="calendar" />,
          tip('Move the index away from the strike and the calendar loses: both legs head towards zero (far OTM) or towards intrinsic (deep ITM), and the time-value gap disappears.'),
        ),
        sec('Indian example',
          ex('Weekly versus monthly (illustrative)', `NIFTY at 24,000. Sell the weekly **24,000 CE** (7 days) for ₹160 and buy the monthly **24,000 CE** (28 days) for ₹310. Net debit **₹150**. If NIFTY is still near 24,000 when the weekly expires, the weekly is worth almost nothing and the monthly, now 21 days from expiry, is worth roughly ₹275 at the same IV. The spread has gained about ₹125 per unit.`),
          `The trade is hurt by a large move in either direction and by a fall in IV. Before events, the near expiry often carries extra IV that drops right after; the term structure (Part 9) tells you whether the near leg is unusually rich.`,
        ),
      ],
      mistakes: [
        'Treating a calendar as a "safe" theta trade: a big move in either direction loses most of the debit.',
        'Ignoring IV: a drop in implied volatility hurts the long far-dated leg more than it helps the short near one.',
        'Forgetting that after the near leg expires you hold a naked long option and need a plan for it.',
      ],
      takeaways: ['Calendar = short near expiry + long far expiry, same strike.', 'It profits when the index stays near the strike and from rising IV.', 'Large moves and falling IV are its enemies.'],
      quiz: [
        q('A calendar spread profits mainly from…', ['A big move', 'The near option decaying faster than the far one', 'Falling IV', 'Dividends'], 1, 'That decay difference is the engine of the trade.'),
        q('A calendar spread is usually…', ['Short vega', 'Long vega', 'Vega neutral', 'Long gamma'], 1, 'The far leg has more vega than the near one.'),
        q('Where is a call calendar\'s maximum profit at the near expiry?', ['Far below the strike', 'Near the strike', 'Far above the strike', 'Anywhere'], 1, 'At the strike the near option is worthless and the far one keeps the most time value.'),
        q('After the near leg expires, you are left with…', ['Nothing', 'A long option in the far expiry', 'A short future', 'A box spread'], 1, 'The far option remains.'),
      ],
    },
    {
      id: 'butterfly',
      title: 'Butterfly spreads',
      minutes: 9,
      summary: 'Buy one, sell two, buy one: a cheap, defined-risk bet that the index finishes near a target.',
      terms: ['Butterfly spread', 'Wings', 'Body', 'Pin'],
      sections: [
        sec('The shape',
          `A **long call butterfly** buys one lower call, sells two middle calls and buys one upper call, equally spaced. It costs a small debit and pays the most if the index finishes exactly at the middle strike (the **body**). Losses are limited to the debit if the index finishes outside the **wings**.

Built from puts, the same strikes give the same shape. Think of a butterfly as a bull call spread plus a bear call spread that share the middle strike.`,
          <StrategyBuilder compact presets={['butterfly', 'put-butterfly', 'iron-fly']} initial="butterfly" />,
        ),
        sec('Indian example',
          ex('Targeting an expiry level (illustrative)', `NIFTY 24,000 on Monday; you expect a quiet week ending near 24,000. Buy **23,900 CE** at ₹180, sell two **24,000 CE** at ₹120 each, buy **24,100 CE** at ₹75. Net debit 180 − 240 + 75 = **₹15** (₹975 a lot). At expiry exactly 24,000 the spread is worth 100: profit **₹85 × 65 = ₹5,525**. Outside 23,900–24,100 you lose the ₹975.`),
          `Butterflies gain little until close to expiry, because the short options keep their time value. They are expiry trades, and a good use of a view on where the index will settle.`,
          warn('Four legs mean four bid-ask spreads. On a ₹15 butterfly, poor fills can double the cost. Use limit orders on the whole combination where your broker allows it.'),
        ),
      ],
      mistakes: [
        'Expecting a butterfly to gain much before the last few days: it mostly gains late.',
        'Ignoring transaction costs on four legs relative to a tiny debit.',
        'Centring the body far from the current price and calling it a "cheap" trade: it is cheap because it is unlikely.',
      ],
      takeaways: ['Long butterfly = long 1 lower, short 2 middle, long 1 upper.', 'Max profit at the middle strike at expiry; max loss is the small debit.', 'It is an expiry trade with high costs relative to its price.'],
      quiz: [
        q('Max profit of a 23,900/24,000/24,100 call butterfly bought for ₹15 is…', ['₹15', '₹85', '₹100', 'Unlimited'], 1, 'Width 100 − debit 15 = ₹85 at exactly 24,000.'),
        q('A long butterfly is made of…', ['Two straddles', 'A bull call spread and a bear call spread sharing the middle strike', 'A covered call and a put', 'Four long calls'], 1, 'Long 1 lower + short 1 middle, and short 1 middle + long 1 upper.'),
        q('When does a butterfly gain most of its value?', ['Right after entry', 'Close to expiry if the index is near the body', 'When IV rises sharply', 'Never'], 1, 'The short options lose their time value near expiry.'),
        q('Where is the max loss of a long butterfly realised?', ['At the body', 'Outside the wings', 'Only above the upper wing', 'Only below the lower wing'], 1, 'Outside the wings all options are either worthless or offset each other.'),
      ],
    },
    {
      id: 'ratio-call-spread',
      title: 'Ratio call spreads',
      minutes: 8,
      summary: 'Buy one call, sell two higher: a cheap or credit trade that likes a mild rise and fears a big one.',
      terms: ['Ratio spread', 'Naked option', 'Breakeven'],
      sections: [
        sec('The structure',
          `A **1×2 call ratio spread** buys one call and sells two calls at a higher strike. The extra short call often makes the trade free or even a credit. Profit peaks if the index finishes at the short strike. Above the upper breakeven, the extra short call loses a point for every point.`,
          <StrategyBuilder compact presets={['call-ratio', 'bull-call']} initial="call-ratio" />,
          formula('Upper breakeven = Short strike + (Width − Net debit), or + (Width + Net credit)'),
        ),
        sec('Indian example',
          ex('A free ratio spread (illustrative)', `NIFTY 24,000. Buy one **24,000 CE** at ₹160, sell two **24,200 CE** at ₹80. Net cost **₹0**. At expiry:

- Below 24,000: you lose nothing (before costs).
- At 24,200: profit 200 × 65 = **₹13,000**.
- Upper breakeven 24,200 + 200 = **24,400**; every point above costs ₹65 per lot.

Margin is close to a naked short call's, because one call is uncovered.`),
          <ScenarioGrid initial="call-ratio" />,
        ),
      ],
      mistakes: [
        'Calling a zero-cost ratio spread "free": its risk sits above the upper breakeven and is open-ended.',
        'Running it through a scheduled event when a gap could jump past the upper breakeven.',
        'Not planning a repair (buying back one short call) before the index nears the upper breakeven.',
      ],
      takeaways: ['1×2 ratio = long one call, short two higher calls.', 'Best result at the short strike; open-ended risk above the upper breakeven.', 'It needs naked-style margin and a planned exit.'],
      quiz: [
        q('Long 1 × 24,000 CE, short 2 × 24,200 CE for zero cost. Max profit per unit is…', ['₹0', '₹200', '₹400', 'Unlimited'], 1, 'At 24,200: the long call is worth 200 and the short calls expire worthless.'),
        q('Its upper breakeven at expiry is…', ['24,200', '24,400', '24,600', 'None'], 1, '24,200 + 200 of maximum profit cushion = 24,400.'),
        q('The main risk of a call ratio spread is…', ['A fall', 'A big rally', 'Low IV', 'Time decay'], 1, 'Above the upper breakeven the extra short call loses without limit.'),
        q('Why does a ratio spread need large margin?', ['Because it is long options', 'One short call is uncovered', 'SEBI rules for spreads', 'It does not'], 1, 'The naked call carries open-ended risk.'),
      ],
    },
    {
      id: 'call-backspread',
      title: 'Call backspreads',
      minutes: 8,
      summary: 'The reverse ratio: sell one call, buy two higher. Little to lose if wrong, a lot to gain in a big rally.',
      terms: ['Backspread', 'Reverse ratio spread', 'Long gamma'],
      sections: [
        sec('The structure',
          `A **call backspread** sells one lower-strike call and buys two higher-strike calls, usually for a small credit or debit. If the index falls, all calls expire and you keep the credit (or lose the small debit). If it rallies hard, the two long calls outrun the one short call. The worst place to finish is exactly at the upper strike.`,
          <StrategyBuilder compact presets={['call-backspread', 'long-call']} initial="call-backspread" />,
        ),
        sec('When to use it',
          `Backspreads suit a view that a **big** upward move is possible but not certain, especially when implied volatility is low. They are long gamma and long vega, so they also gain if volatility rises.`,
          ex('Before a policy decision (illustrative)', `NIFTY 24,000, a policy announcement next week. Sell one **24,000 CE** at ₹160, buy two **24,150 CE** at ₹85. Net credit **₹−10** (a ₹10 debit). If NIFTY falls, you lose ₹650 a lot. If NIFTY finishes at 24,150 the loss is largest: (150 + 10) × 65 = **₹10,400**. At 24,600, profit is (450 × 2 − 600 − 10) × 65 = **₹18,850**, and it keeps growing.`),
          warn('The "valley" of the backspread sits exactly where a modest rally would leave the index. Use it only if you really expect a large move.'),
        ),
      ],
      mistakes: [
        'Using a backspread for a mild bullish view; a small rally lands in the loss valley.',
        'Holding it into expiry with the index near the long strike, where the loss is largest.',
        'Ignoring that it is long vega: a post-event IV collapse hurts.',
      ],
      takeaways: ['Call backspread = short one lower call, long two higher calls.', 'It profits from big rallies, loses most at the upper strike.', 'Best entered when IV is low and a large move is plausible.'],
      quiz: [
        q('Where does a call backspread lose the most at expiry?', ['Far below the strikes', 'At the upper (long) strike', 'Far above', 'At the lower strike'], 1, 'There the short call has lost the most while the long calls are worth nothing.'),
        q('A call backspread is…', ['Short gamma', 'Long gamma and long vega', 'Delta neutral always', 'A credit spread with capped profit'], 1, 'Owning more options than you sell makes you long gamma and vega.'),
        q('Which view fits a call backspread?', ['NIFTY stays flat', 'NIFTY drifts up 0.5%', 'NIFTY may jump sharply higher', 'NIFTY falls slowly'], 2, 'It needs a large move to beat the valley.'),
        q('If NIFTY falls sharply, a backspread opened for a small credit…', ['Loses heavily', 'Keeps the small credit', 'Gains without limit', 'Is assigned'], 1, 'All calls expire worthless.'),
      ],
    },
    {
      id: 'diagonal-spreads',
      title: 'Diagonal spreads',
      minutes: 8,
      summary: 'Different strikes and different expiries: a calendar with a directional tilt.',
      terms: ['Diagonal spread', 'Calendar spread', 'Roll'],
      sections: [
        sec('The structure',
          `A **diagonal** buys a longer-dated option and sells a shorter-dated one at a different strike. The common bullish version buys a longer-dated call at or below the money and sells near-dated calls above the money, again and again, each expiry. It combines the calendar's time-decay edge with a bull spread's direction.`,
          <StrategyBuilder compact presets={['diagonal', 'calendar', 'bull-call']} initial="diagonal" />,
        ),
        sec('Indian example',
          ex('Monthly long, weekly short (illustrative)', `NIFTY 24,000. Buy the **monthly 23,950 CE** (28 days) for ₹360 and sell the **weekly 24,100 CE** (7 days) for ₹95. Net debit **₹265**. If NIFTY drifts up but stays under 24,100 by Tuesday, the weekly expires worthless and you sell next week's call again. Four successful weekly sales of about ₹90 each would recover more than the original debit.`),
          tip('Treat a diagonal as a series of trades: each week decide whether to sell another short call, at which strike, or to close the long call.'),
        ),
      ],
      mistakes: [
        'Selling the short leg too close to the money; a rally then forces costly buybacks.',
        'Assuming the long leg is safe: if the index falls, it loses value too.',
        'Forgetting that weekly rolls cost spreads and charges every time.',
      ],
      takeaways: ['Diagonal = long far-dated option + short near-dated option at another strike.', 'It mixes a calendar\'s decay edge with a spread\'s direction.', 'It is managed weekly: each short leg is a new decision.'],
      quiz: [
        q('A diagonal spread differs from a calendar because…', ['It uses puts only', 'The two legs have different strikes as well as different expiries', 'It has no expiry', 'It has three legs'], 1, 'Calendar = same strike; diagonal = different strikes.'),
        q('The bullish call diagonal sells…', ['Far-dated ITM calls', 'Near-dated calls above the money', 'Puts', 'Futures'], 1, 'Near-dated OTM calls are sold against the long-dated call.'),
        q('If the index falls sharply, a call diagonal…', ['Profits fully', 'Loses as the long call falls', 'Is unaffected', 'Becomes a box'], 1, 'The long-dated call loses value.'),
        q('Why might a diagonal recover its cost over several weeks?', ['Dividends', 'Repeatedly selling near-dated calls that expire worthless', 'Rising interest rates', 'It cannot'], 1, 'Each expired short call keeps its premium.'),
      ],
    },
    {
      id: 'spread-combinations',
      title: 'Combining calendars, ratios and spreads',
      minutes: 9,
      summary: 'Ratio calendars and how to choose between all the call spreads you have learned.',
      terms: ['Ratio calendar', 'Calendar spread', 'Ratio spread', 'Vertical spread'],
      sections: [
        sec('Ratio calendars',
          `A **ratio calendar** buys one longer-dated call and sells two shorter-dated calls at a higher strike. It earns more decay than a plain calendar and costs less, but the extra short call is naked if the index rallies hard before the near expiry.`,
          <StrategyBuilder compact presets={['ratio-calendar', 'calendar', 'diagonal']} initial="ratio-calendar" />,
        ),
        sec('Choosing a call spread',
          <Table head={['View', 'IV', 'Spread', 'Main risk']} rows={[
            ['Moderately bullish', 'Normal/high', 'Bull call spread', 'Index stays below the long strike'],
            ['Neutral to bearish', 'High', 'Bear call spread', 'Rally through the short strike'],
            ['Quiet, near a level', 'Low/normal', 'Calendar or butterfly', 'Large move either way'],
            ['Mildly bullish, wants cheap', 'High', 'Call ratio spread', 'Big rally beyond the upper breakeven'],
            ['Explosive move possible', 'Low', 'Call backspread', 'Modest rise into the valley'],
            ['Slow grind higher', 'Normal', 'Diagonal', 'Fall in the index; repeated roll costs'],
          ]} />,
          ex('Same view, three spreads', `You think NIFTY (24,000) will be near 24,200 next week. A **bull call spread** 24,000/24,200 profits from any rise up to 24,200. A **butterfly** centred at 24,200 pays more if you are precisely right, less if not. A **ratio spread** 24,000/2×24,200 costs nothing but punishes a run past 24,400. The best one is the one whose losing scenario you can accept.`),
          <ScenarioGrid initial="bull-call" />,
        ),
      ],
      mistakes: [
        'Choosing the spread with the best-looking maximum profit instead of the one whose worst case fits your plan.',
        'Layering ratio structures on top of each other and losing track of how many naked options you hold.',
        'Ignoring IV when choosing between a debit spread and a credit spread.',
      ],
      takeaways: ['Ratio calendars add income to a calendar at the cost of naked risk.', 'Pick a spread from your view, the IV level and the losing scenario you can accept.', 'Always count naked legs across combined positions.'],
      quiz: [
        q('A ratio calendar sells…', ['One far-dated call', 'Two near-dated calls against one far-dated call', 'Two far-dated calls', 'Only puts'], 1, 'One long far-dated, two short near-dated.'),
        q('You expect an explosive move higher and IV is low. Which call spread fits?', ['Bear call spread', 'Call backspread', 'Call ratio spread', 'Calendar'], 1, 'Backspreads buy more options than they sell and like big moves and rising IV.'),
        q('A quiet market expected near the current level suggests…', ['Calendar or butterfly', 'Call backspread', 'Naked long call', 'Long strangle'], 0, 'Both profit from little movement.'),
        q('The best way to choose between spreads with the same view is to compare…', ['Maximum profit only', 'Their losing scenarios and whether you can accept them', 'Number of legs', 'Brokerage only'], 1, 'Pick the trade whose bad outcome you can live with.'),
      ],
    },
  ],
};
