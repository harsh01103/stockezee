import { ex, formula, q, sec, tip, warn } from '../build';
import { Table, type Part } from '../types';
import { CoveredCallCalc, RollSimulator } from '../widgets/CoveredCall';
import { ScenarioGrid } from '../widgets/Scenario';
import { StrategyBuilder } from '../widgets/StrategyBuilder';

export const PART3: Part = {
  id: 'p3',
  n: 3,
  title: 'Call strategies',
  level: 'Intermediate',
  blurb: 'Buying calls and managing them, covered calls from strike choice to rolling, naked call selling and ratio writing.',
  lessons: [
    {
      id: 'buying-calls',
      title: 'Buying calls: strike, expiry and leverage',
      minutes: 10,
      summary: 'When a long call beats buying the index, and how strike and expiry choice change the odds and the payoff.',
      terms: ['Call option', 'Leverage', 'Breakeven', 'Delta', 'Time value'],
      demo: { at: 120, label: 'Price the 23,900 and 24,050 calls at 13:19' },
      sections: [
        sec('Why buy a call at all',
          `A long call gives you the upside of NIFTY above the strike for a fixed, known cost. Compared with buying NIFTY futures, it trades **unlimited downside for a premium**. Compared with doing nothing, it lets a small amount of capital control a large exposure.

That leverage cuts both ways. The call needs the index to rise **far enough** (past the breakeven) and **soon enough** (before time value melts). Being right about direction but late is still a loss.`,
          formula('Breakeven at expiry = Strike + Premium paid'),
        ),
        sec('Choosing the strike',
          <Table head={['Strike', 'Cost', 'Delta', 'Needs', 'Character']} rows={[
            ['In the money', 'High', '0.6–0.9', 'A modest rise', 'Behaves like the index with less capital; less leverage'],
            ['At the money', 'Medium', '≈0.5', 'A normal rise', 'Most time value; the balanced choice'],
            ['Out of the money', 'Low', '0.1–0.4', 'A large, fast rise', 'Cheap and leveraged, usually expires worthless'],
          ]} />,
          ex('Two calls on the recorded day', `At **13:19** on 23 Jun 2026, NIFTY ≈ **23,920**, weekly expiry 7.1 days away:

- **23,900 CE** at **₹189.50**: breakeven 24,089.50 at expiry, a rise of about 0.7%.
- **24,050 CE** at **₹116.90**: breakeven 24,166.90, a rise of about 1.0%.

The OTM call is cheaper per lot (₹7,598 vs ₹12,318) but needs a bigger move. That afternoon NIFTY fell to about 23,785, so both lost; the cheaper call lost less in rupees but a larger share of what was paid.`),
        ),
        sec('Choosing the expiry',
          `Weekly options are cheap because they have little time; they also decay fastest and leave no room for being early. Monthly and longer options cost more but give the idea time to work and lose value more slowly each day. A useful habit: pick an expiry at least **twice as long** as the time you expect the move to take.`,
          <StrategyBuilder compact presets={['long-call', 'bull-call']} initial="long-call" spot={23900} />,
          tip('Slide "Days pass" and watch the dashed curve sink towards the expiry line even with NIFTY unchanged. That gap is what you pay for waiting.'),
        ),
      ],
      mistakes: [
        'Buying far-OTM weeklies because they are cheap: most expire worthless, and the few winners rarely cover the losers.',
        'Ignoring implied volatility: buying calls when IV is high means you need an even bigger move.',
        'Choosing an expiry that only just covers the expected move, then losing to time decay while waiting.',
        'Sizing by number of lots instead of rupees at risk: ten cheap lots can lose more than one expensive lot.',
      ],
      takeaways: ['A long call buys upside above the strike for a fixed premium.', 'ITM calls behave like the index; OTM calls are cheap leverage with low odds.', 'Give the trade more time than you think it needs.'],
      quiz: [
        q('A 24,000 CE bought at ₹150. The breakeven at expiry is…', ['24,000', '24,150', '23,850', '24,300'], 1, 'Strike plus premium paid.'),
        q('Which call has the highest delta?', ['Deep OTM', 'ATM', 'Deep ITM', 'All the same'], 2, 'Deep ITM calls move almost one-for-one with the index.'),
        q('You expect NIFTY to rise over three weeks. Which expiry fits best?', ['This week\'s weekly', 'An expiry about six weeks out', 'Any expiry', 'Expiry today'], 1, 'Allow more time than the move needs so decay does not eat the idea.'),
        q('Why can a correct directional view still lose money with a long call?', ['Calls cannot rise', 'The move came too late or too small to beat the premium and decay', 'Brokers cancel winning trades', 'Calls only pay on expiry'], 1, 'The call needs enough move, soon enough, to beat its time value.'),
        q('IV is unusually high. Buying calls is…', ['Cheaper than usual', 'More expensive: you need a bigger move to profit', 'Unaffected', 'Not allowed'], 1, 'High IV inflates premiums and raises the breakeven.'),
      ],
    },
    {
      id: 'managing-long-calls',
      title: 'Managing a winning or losing call',
      minutes: 8,
      summary: 'What to do after you buy: take profits, roll up, turn the call into a spread, or cut it.',
      terms: ['Roll up', 'Bull call spread', 'Stop-loss', 'Take profit'],
      sections: [
        sec('When the call is winning',
          `A profitable call gives you choices beyond "sell" or "hold":

- **Sell and walk away.** The simplest and often the best.
- **Roll up.** Sell your call and buy a higher strike. You take money off the table and keep some upside with less at risk.
- **Turn it into a spread.** Sell a higher-strike call against the one you own. You lock in part of the gain and cap the upside; the extra premium covers most of the original cost.
- **Hold with a mental floor.** Decide the price at which you will sell if the market reverses, and place it as an order.`,
          ex('Turning a winner into a spread', `You bought the **23,900 CE at ₹189.50**. NIFTY rallies to 24,150 and your call is now ₹330. Selling the **24,200 CE at ₹160** creates a 23,900/24,200 bull call spread whose net cost is 189.50 − 160 = **₹29.50**. At expiry it is worth between 0 and 300 points, so the worst case is now a ₹29.50 loss per unit instead of ₹189.50, and the best case is ₹270.50.`),
          <StrategyBuilder compact presets={['long-call', 'bull-call']} initial="bull-call" spot={24150} />,
        ),
        sec('When the call is losing',
          `Ask one question: **is the reason I bought this still true?** If not, sell, even at a loss. If it is, the usual mistakes are averaging down (buying more of a decaying asset) and rolling to a cheaper OTM strike to "get back to breakeven", which simply buys a lower-probability bet.

A defined exit before entry helps: a rupee stop (for example half the premium), a time stop (exit if nothing happens in N days), or an index level that would prove the idea wrong.`,
          warn('Long calls lose value every day the index sits still. "Hoping" is a position that bleeds theta.'),
        ),
      ],
      mistakes: [
        'Letting a winning call expire worthless after a reversal because there was no plan to take profits.',
        'Averaging down on a losing call without a new reason, just because it is cheaper.',
        'Rolling to far-OTM strikes to "reduce the loss" and ending up with a lottery ticket.',
      ],
      takeaways: ['Winners can be sold, rolled up or turned into spreads to lock in gains.', 'Losers should be judged on whether the original reason still holds.', 'Decide exits before entry and place them as orders.'],
      quiz: [
        q('Selling a higher call against a long call you own creates…', ['A straddle', 'A bull call spread', 'A covered call', 'A naked call'], 1, 'Long lower call + short higher call = bull call spread.'),
        q('"Rolling up" a long call means…', ['Buying more of the same strike', 'Selling it and buying a higher strike', 'Moving to a later expiry', 'Exercising it'], 1, 'You take profit and re-establish upside at a higher strike.'),
        q('Your reason for the trade no longer holds. The best action is usually…', ['Hold until expiry', 'Average down', 'Exit', 'Roll to a far OTM strike'], 2, 'Without a reason, holding is just hoping.'),
        q('A time stop on a long option protects against…', ['Rising IV', 'Losing value to decay while the index goes nowhere', 'Exchange holidays', 'Higher margins'], 1, 'Time stops cap how long you pay theta for an idea that is not working.'),
      ],
    },
    {
      id: 'covered-call-basics',
      title: 'Covered calls: income on shares you own',
      minutes: 9,
      summary: 'Own the shares, sell a call against them: what you gain, what you give up, and how it works with physically settled NSE stock options.',
      terms: ['Covered call', 'Physical settlement', 'Assignment', 'Lot size', 'Upside cap'],
      sections: [
        sec('The idea',
          `A **covered call** is shares you already own plus a call sold on those shares. The premium is yours to keep. In exchange you agree to sell the shares at the strike if the stock finishes above it at expiry.

The trade turns some of your upside into cash today. It works best when you expect the stock to drift, rise a little or stay flat. It is not a hedge against a crash: the premium only cushions a small fall.`,
          <StrategyBuilder compact presets={['covered-call', 'collar']} initial="covered-call" />,
        ),
        sec('How it works on NSE',
          `Stock options in India are physically settled and trade in lots, so a covered call needs **exactly one lot of shares per call sold**. If the stock finishes above the strike, your shares are delivered at the strike at expiry: you keep the premium and receive strike × lot size in cash.

Index covered calls are usually built with NIFTY futures (or an index ETF plus a short NIFTY call); the call settles in cash, so nothing is delivered.`,
          ex('A covered call on an Indian large-cap', `You hold **500 shares** of a stock at **₹1,420** (its lot size is 500). You sell the next-month **₹1,480 call** for **₹21**, collecting 21 × 500 = **₹10,500**.

- Stock at **₹1,400** at expiry: the call expires; you keep ₹10,500 and the shares (down ₹10,000 on the shares, up ₹500 overall).
- Stock at **₹1,600**: your shares go at ₹1,480. Profit = (1,480 − 1,420 + 21) × 500 = **₹40,500**, but you give up the ₹60,000 the shares gained above ₹1,480.`),
          warn('If you sell more calls than you hold lots of shares, the extra calls are naked: unlimited risk and much bigger margin.'),
        ),
      ],
      mistakes: [
        'Writing calls on a stock you would hate to sell at the strike, then buying the call back at a loss to keep the shares.',
        'Treating the premium as protection against a big fall: it covers only a small move.',
        'Selling calls just before results or a big event when the stock could gap far above the strike.',
        'Forgetting that shares pledged as margin or held in the wrong account may not count as covering the call; check with your broker.',
      ],
      takeaways: ['Covered call = owned shares + short call; premium in exchange for capped upside.', 'In India one lot of shares covers one stock call; ITM calls lead to delivery at expiry.', 'It suits flat-to-slightly-bullish views, not crash protection.'],
      quiz: [
        q('A covered call\'s maximum profit is reached when the stock finishes…', ['Far below the strike', 'At or above the strike', 'Exactly at the purchase price', 'It is unlimited'], 1, 'Above the strike the shares are called away; profit is capped.'),
        q('How many shares cover one stock call with a lot size of 500?', ['100', '250', '500', '1,000'], 2, 'One call covers one lot.'),
        q('The stock falls 15%. The covered call…', ['Is fully protected', 'Loses almost as much as the shares, less the premium', 'Makes money', 'Is automatically closed'], 1, 'The premium cushions only a little.'),
        q('Which view suits a covered call best?', ['Expect a crash', 'Expect a huge rally', 'Expect flat to modestly higher prices', 'Expect high volatility'], 2, 'You keep the premium and most of a modest rise.'),
      ],
    },
    {
      id: 'covered-call-returns',
      title: 'Covered-call return calculations',
      minutes: 9,
      summary: 'Return if called, return if unchanged, breakeven and downside protection: the four numbers to compute before every write.',
      terms: ['Return if called', 'Return if unchanged', 'Net investment', 'Downside protection', 'Annualised return'],
      sections: [
        sec('The four numbers',
          `Work out these four before selling the call (cash basis, ignoring margin):`,
          formula('Net investment = (Stock price − Premium) × Shares + Costs'),
          `- **Return if called**: profit if the stock finishes at or above the strike, divided by net investment.
- **Return if unchanged**: profit if the stock finishes where you bought it.
- **Breakeven**: stock price − premium (− dividend) + costs per share.
- **Downside protection**: how far the stock can fall before you lose, as a % of the price.

Annualising helps compare a 30-day write with a 60-day one, but it quietly assumes you can repeat the trade on the same terms all year, which is rarely true.`,
        ),
        sec('Calculator',
          <CoveredCallCalc />,
          ex('Reading the defaults', `With the stock at **₹1,420**, the **1,480** call at **₹21**, 500 shares, 30 days and ₹400 costs: net investment ≈ **₹6.9 lakh**, return if called ≈ **5.8%** (about 70% annualised on paper), return if unchanged ≈ **1.5%**, breakeven ≈ **₹1,400**. Change the strike to 1,440 and watch return if called fall while protection rises.`),
        ),
        sec('In-the-money versus out-of-the-money writes',
          `An **ITM write** (strike below the price) brings a large premium, much of it intrinsic value. Its return if called equals its return if unchanged, and its protection is high, but the upside is small. An **OTM write** keeps more upside but less protection. Neither is better; they fit different views.`,
          tip('Compare a 1,400 strike (ITM) and a 1,500 strike (OTM) in the calculator: note how "if called" and "if unchanged" converge for the ITM write.'),
        ),
      ],
      mistakes: [
        'Quoting the annualised return as if it were what you will earn this year.',
        'Ignoring costs and taxes: on small premiums they can take a third of the return.',
        'Comparing writes on different stocks by premium in rupees instead of return and protection in %.',
        'Forgetting to include dividends that fall before expiry in both the return and the breakeven.',
      ],
      takeaways: ['Compute return if called, return if unchanged, breakeven and protection before every write.', 'Annualised numbers are for comparison, not promises.', 'ITM writes trade upside for protection; OTM writes do the reverse.'],
      quiz: [
        q('Stock ₹1,000, call strike ₹1,050 sold for ₹20. The breakeven (no costs) is…', ['₹1,050', '₹1,020', '₹980', '₹1,000'], 2, 'Stock price minus premium: 1,000 − 20 = ₹980.'),
        q('For an ITM covered call, return if called and return if unchanged are…', ['Very different', 'Equal', 'Always zero', 'Undefined'], 1, 'If the stock is unchanged it is still above the strike, so it is called away either way.'),
        q('Why is annualised return misleading on its own?', ['It ignores the strike', 'It assumes you can repeat the same trade all year', 'It double-counts the premium', 'It ignores the lot size'], 1, 'Premiums and opportunities change; annualising assumes they do not.'),
        q('Net investment in a covered call on a cash basis is…', ['Stock cost plus premium', 'Stock cost minus premium received, plus costs', 'Only the premium', 'The margin requirement'], 1, 'The premium you receive reduces the cash you have at risk.'),
        q('Which write gives the most downside protection?', ['Far OTM strike', 'ATM strike', 'ITM strike', 'All the same'], 2, 'The ITM call\'s large premium lowers the breakeven the most.'),
      ],
    },
    {
      id: 'covered-call-strikes',
      title: 'Choosing strike and expiry for covered calls',
      minutes: 8,
      summary: 'Matching the write to your view, the total-return mindset, and why the highest premium is not the best choice.',
      terms: ['Covered call', 'Implied volatility', 'Total return', 'Ex-dividend date'],
      sections: [
        sec('Match the strike to the view',
          <Table head={['Your view on the stock', 'Strike', 'Why']} rows={[
            ['Flat or slightly down', 'ATM or slightly ITM', 'Maximum premium and protection; happy to be called'],
            ['Modestly higher', 'One or two strikes OTM', 'Some upside plus income'],
            ['Strongly higher', 'Do not write, or write far OTM', 'A covered call caps exactly the move you expect'],
            ['Worried about a fall', 'A collar or a protective put', 'Covered calls do not hedge big falls'],
          ]} />,
          `Think in **total return**: dividends + premium + price change together. A strike that brings in the most premium today but gets called away just before a big rally can produce a worse total return than a smaller premium.`,
        ),
        sec('Expiry and volatility',
          `Indian stock options are monthly, so the choice is usually the near month or the next. Near-month calls decay fastest per day and let you re-set the strike more often; next-month calls bring more premium per trade but commit you for longer. Higher implied volatility means richer premiums, usually because the market expects bigger moves, so the cap is more likely to bite.`,
          ex('Results season', `A bank stock reports results in two weeks. Its near-month calls carry high IV, so a ₹20 OTM call premium looks generous. But a strong result can gap the stock 6–8% through your strike, and you give up most of that. Many writers wait until after results, when IV falls, or choose a strike beyond the expected move.`),
          <ScenarioGrid initial="covered-call" />,
        ),
      ],
      mistakes: [
        'Always selling the strike with the highest premium regardless of your view on the stock.',
        'Writing calls through an ex-dividend date without checking how the dividend affects the call price.',
        'Writing near-the-money calls just before results, then regretting the capped gap.',
      ],
      takeaways: ['Pick the strike from your view on the stock, not from the premium alone.', 'Think in total return: dividends, premium and price change.', 'High IV means richer premiums and a higher chance the cap matters.'],
      quiz: [
        q('You are strongly bullish on a stock you own. The covered call strategy…', ['Is ideal', 'Caps the very move you expect', 'Hedges your risk', 'Doubles your upside'], 1, 'If you expect a big rise, selling the upside makes little sense.'),
        q('Why are premiums high before results?', ['Exchanges add a fee', 'The market expects bigger moves, so IV is high', 'Stocks always fall after results', 'Lot sizes change'], 1, 'Event risk lifts implied volatility.'),
        q('"Total return" for a covered call includes…', ['Only the premium', 'Premium, dividends and the price change of the shares', 'Only dividends', 'Only the strike'], 1, 'All three sources of return count.'),
        q('Indian stock options mostly offer…', ['Weekly expiries', 'Monthly expiries (near, next, far)', 'Daily expiries', 'Only yearly expiries'], 1, 'Stock options are monthly contracts.'),
      ],
    },
    {
      id: 'covered-call-rolling',
      title: 'Rolling covered calls: up, down and out',
      minutes: 9,
      summary: 'How to adjust a covered call when the stock moves: rolling up for more upside, down for more income, out for more time.',
      terms: ['Roll', 'Roll up', 'Roll down', 'Roll out', 'Buy back'],
      sections: [
        sec('Three kinds of roll',
          `A **roll** is two trades together: buy back the call you are short and sell a different one.

- **Roll up** (higher strike): when the stock has risen and you want to keep more upside. Usually costs money (a debit).
- **Roll down** (lower strike): when the stock has fallen and the old call is nearly worthless. Brings in more premium and lowers the breakeven, but caps the shares lower.
- **Roll out** (later expiry, same strike): to buy time. Usually brings in a credit.

Rolls are often combined: up-and-out pays for the higher strike with the extra time value of a later month.`,
        ),
        sec('Roll simulator',
          <RollSimulator />,
          ex('Stock rallies through the strike', `Bought at **₹1,420**, sold the **1,480** call for **₹21**. Twenty days later the stock is **₹1,500** and the call is worth about ₹27. Rolling **up and out** to the **1,540** call 38 days away (about ₹27) costs little or nothing in premium terms but costs two bid-ask spreads and two sets of charges. In return the shares can now be called at ₹1,540 instead of ₹1,480.`),
        ),
        sec('When not to roll',
          `Rolling can become a habit of never accepting assignment, paying debits month after month to chase a rising stock. If the stock is above your strike and you are content to sell there, letting it be called is the trade working as planned. And rolling down after a fall locks in a lower cap; if the stock recovers, you may be forced to sell below what you paid.`,
          warn('Every roll has a cost: two spreads and two sets of charges. On a ₹20 premium those costs are a large share of the income.'),
        ),
      ],
      mistakes: [
        'Rolling up repeatedly for debits and turning a profitable covered call into a loss.',
        'Rolling down after a sharp fall and then being called away below your purchase price on the rebound.',
        'Ignoring the bid-ask spread on both legs of the roll.',
        'Rolling to avoid admitting the stock has broken your view: sometimes the right roll is to close everything.',
      ],
      takeaways: ['Roll up for upside (debit), down for income (credit), out for time (credit).', 'Each roll changes the breakeven and the cap; recompute both.', 'Letting shares be called at your strike is a success, not a failure.'],
      quiz: [
        q('The stock has fallen and your short call is nearly worthless. Rolling down means…', ['Buying a lower strike call', 'Buying back the call and selling a lower strike', 'Selling more shares', 'Buying puts'], 1, 'Roll down = close the old call, sell a lower strike for more premium.'),
        q('Rolling up usually results in…', ['A credit', 'A debit', 'No cash flow', 'Assignment'], 1, 'The higher strike is cheaper than the call you buy back.'),
        q('What is the hidden cost of every roll?', ['Higher strike', 'Two bid-ask spreads and two sets of charges', 'Extra margin only', 'None'], 1, 'Each roll is two trades.'),
        q('Rolling down after a fall risks…', ['Unlimited loss', 'Being called away below your purchase price if the stock rebounds', 'Losing the dividend', 'Nothing'], 1, 'A lower strike caps the shares lower.'),
      ],
    },
    {
      id: 'naked-calls',
      title: 'Naked call selling',
      minutes: 9,
      summary: 'Selling calls you do not cover: why the risk is open-ended, how margin works, and how professionals manage it.',
      terms: ['Naked option', 'Short call', 'Margin', 'Gap risk', 'Stop-loss'],
      sections: [
        sec('What you sign up for',
          `A **naked** (uncovered) short call collects premium with nothing to deliver if the market rises. Profit is capped at the premium; loss grows with every point above the breakeven. Because the risk is open-ended, the exchange demands large margin.

Selling OTM calls wins often, because most finish worthless, and that high win rate can hide the shape of the risk: many small gains, occasional very large losses.`,
          formula('Loss at expiry = max(0, Index − Strike) − Premium', 'per unit; × lot size × lots for rupees'),
        ),
        sec('Gap risk in Indian markets',
          ex('A gap through the strike', `You sell one lot of a NIFTY call 400 points out of the money for ₹30 (₹1,950 per lot). Overnight, a policy surprise gaps NIFTY up 600 points. The call opens near ₹230; buying it back costs about 230 × 65 = **₹14,950**, a loss of about **₹13,000**, roughly seven times the premium. A stop-loss order at ₹90 would not have helped: the market opened far beyond it.`),
          <ScenarioGrid initial="short-call" />,
          warn('A stop-loss does not protect against gaps. The only hard cap on a naked short is a long option further out, which turns it into a spread.'),
        ),
        sec('How professionals handle it',
          `- Size from the **gap scenario**, not from the margin.
- Prefer **spreads** (bear call spreads) so the worst case is known.
- Avoid holding naked shorts through scheduled events (policy, budget, big results, elections).
- Buy back cheaply: a short call at ₹2 has almost nothing left to earn and still carries the tail risk.`,
        ),
      ],
      mistakes: [
        'Judging a naked call strategy by its win rate rather than its worst loss.',
        'Assuming a stop-loss order caps the loss on an overnight gap.',
        'Selling more lots because margin allows it, not because the gap scenario is affordable.',
        'Holding the last ₹2 of premium into an event day.',
      ],
      takeaways: ['A naked short call has capped profit and open-ended loss.', 'Gaps go straight past stop-losses; only a long option caps the risk.', 'Size from the worst realistic gap, not from available margin.'],
      quiz: [
        q('Maximum profit on a naked short call is…', ['Unlimited', 'The premium received', 'The strike', 'The margin'], 1, 'The best case is that the call expires worthless.'),
        q('What reliably caps the loss on a short call?', ['A stop-loss order', 'Buying a higher strike call (a spread)', 'Selling more calls', 'Waiting'], 1, 'Only a long call limits the risk in a gap.'),
        q('Why can a naked call strategy with a 90% win rate still lose money?', ['Brokerage', 'The 10% of losses can be far larger than the 90% of small gains', 'Taxes', 'It cannot'], 1, 'Many small wins can be wiped out by one large loss.'),
        q('A sensible way to size naked short calls is…', ['Use all the margin available', 'From the loss in a realistic gap scenario', 'From the premium received', 'From the win rate'], 1, 'Gap scenarios show the real risk.'),
      ],
    },
    {
      id: 'ratio-call-writing',
      title: 'Ratio call writing',
      minutes: 8,
      summary: 'Own the shares and sell more calls than you cover: more income and a wider profit zone, with naked risk on top.',
      terms: ['Ratio write', 'Naked option', 'Breakeven'],
      sections: [
        sec('The structure',
          `A **ratio write** owns one unit of the underlying and sells two (or more) calls against it. Half the calls are covered, half are naked. The extra premium widens the zone in which the position profits on both sides: more cushion below, but now there is a ceiling **above** which losses grow again.`,
          <StrategyBuilder compact presets={['ratio-write', 'covered-call']} initial="ratio-write" />,
        ),
        sec('Two breakevens',
          `- **Downside breakeven** = purchase price − total premium per unit owned.
- **Upside breakeven** = strike + maximum profit per naked call (the point where losses on the uncovered calls eat all the gains).

Writers who use this structure usually plan an adjustment in advance, such as buying back one call if the price reaches the strike, so the naked part never runs far.`,
          ex('NIFTY futures ratio write', `Long one lot of NIFTY futures at **24,000**, sell two lots of the **24,100 CE** at **₹110** each (₹220 total). Downside breakeven ≈ **23,780**. At expiry the best case is NIFTY at 24,100: (100 + 220) × 65 = **₹20,800**. Above 24,100 the second call loses a point for every point; the upside breakeven is 24,100 + 320 = **24,420**.`),
        ),
      ],
      mistakes: [
        'Forgetting that half the calls are naked and need naked margin.',
        'Running a ratio write through an event without a plan for a gap up.',
        'Calling it "low risk" because the downside cushion is wider: the upside risk is open-ended.',
      ],
      takeaways: ['A ratio write owns one unit and sells two or more calls against it.', 'It has two breakevens: a cushion below and a ceiling above.', 'The uncovered calls bring naked risk and margin.'],
      quiz: [
        q('In a 2:1 ratio write, how many calls are naked?', ['None', 'Half of them', 'All of them', 'One in three'], 1, 'One unit owned covers one call; the other is naked.'),
        q('Compared with a covered call, a ratio write has…', ['Less downside cushion', 'More downside cushion but upside risk', 'No breakevens', 'Unlimited downside only'], 1, 'Extra premium cushions falls; the naked call exposes rallies.'),
        q('Long futures at 24,000, short two 24,100 CE at ₹110. Maximum profit per unit at expiry is…', ['110', '220', '320', 'Unlimited'], 2, '100 points on the futures up to the strike + 220 of premium.'),
        q('A common risk control for ratio writes is…', ['Selling more calls on a rally', 'Pre-planned buyback of one call if the price reaches the strike', 'Ignoring it until expiry', 'Doubling the shares'], 1, 'Closing the naked call early caps the upside risk.'),
      ],
    },
  ],
};
