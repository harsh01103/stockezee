import { ex, q, sec, tip, warn } from '../build';
import { legacy } from './legacy';
import { Table, type Part } from '../types';
import { LotSizeCheck, TurnoverCalc } from '../widgets/Misc';
import { ChargesCalc, OrderTypesSim, PlanChecklist } from '../widgets/Practical';

export const PART12: Part = {
  id: 'p12',
  n: 12,
  title: 'Real-world trading in India',
  level: 'Capstone',
  blurb: 'Costs and margins, the tax treatment of F&O, SEBI\'s rules, execution in practice, your trading plan and the psychology that decides results.',
  lessons: [
    legacy('costs', {
      title: 'Costs, charges and margins in practice',
      terms: ['Brokerage', 'STT', 'Exchange transaction charges', 'GST', 'Stamp duty', 'SEBI turnover fee'],
      mistakes: [
        'Ignoring costs on small-premium trades where they can be a large share of the profit.',
        'Forgetting that STT on exercised options is charged on intrinsic value.',
        'Comparing brokers on brokerage alone, not on all charges and execution quality.',
      ],
      quiz: [
        q('Which charge is levied by the government on the sell side of an option trade?', ['GST', 'STT', 'Stamp duty on sale', 'SEBI fee'], 1, 'Securities Transaction Tax is charged on the premium when you sell an option.'),
        q('Which tool shows the full cost of a round trip in this lesson?', ['Payoff diagram', 'The charges calculator', 'The VIX translator', 'Scenario grid'], 1, 'It adds brokerage, STT, exchange fees, GST and stamp duty.'),
      ],
      more: [sec('Calculate a round trip', <ChargesCalc />)],
    }),
    {
      id: 'tax',
      title: 'How F&O is taxed in India',
      minutes: 10,
      summary: 'Business income, the ITR form, turnover and tax audits, losses and carry-forward, deductible expenses and advance tax.',
      terms: ['Non-speculative business income', 'ITR-3', 'Turnover', 'Tax audit', 'Carry forward', 'Advance tax'],
      sections: [
        sec('The basic treatment',
          `In India, profits and losses from trading futures and options on a recognised exchange are treated as **non-speculative business income**, not capital gains. In practice:

- The net result is added to your other income and taxed at your **slab rate**.
- You file **ITR-3** (business income), keeping books of the trades.
- **Expenses** linked to trading (brokerage, charges, internet, advisory subscriptions, a share of computer costs) can be deducted; STT is allowed as an expense when the income is business income.
- If your tax for the year will exceed ₹10,000, **advance tax** instalments apply.`,
          warn('Tax rules, rates and thresholds change with Budgets and circulars. This lesson explains the structure; confirm current rules and your own case with a chartered accountant before filing.'),
        ),
        sec('Turnover and tax audit',
          `For F&O, "turnover" is not the value of contracts traded. Under the guidance commonly followed (ICAI's guidance note on tax audit), it is the **sum of the absolute profits and losses** of each trade. That number decides whether a **tax audit** under Section 44AB applies: broadly above ₹1 crore of turnover, or ₹10 crore if nearly all your receipts and payments are digital. Separate audit rules can apply if you use the presumptive scheme and declare low profits.`,
          <TurnoverCalc />,
          ex('Turnover, not income', `Seven trades: +12,500, −8,200, +4,300, −15,600, +2,100, −900, +7,600. Net result **+₹1,800**, but turnover is the sum of absolute values: **₹51,200**. A trader with many trades can reach audit thresholds while making a small profit or a loss.`),
        ),
        sec('Losses',
          `A net F&O loss can be **set off** against other income in the same year, **except salary**. What remains can be **carried forward for eight years** and set off against future business income, but only if the return is filed by the due date. Many first-year traders lose this benefit by filing late.`,
          tip('Keep a trade-by-trade record (your broker\'s tax P&L report helps) and file on time even in a loss year, so the loss can be carried forward.'),
        ),
      ],
      mistakes: [
        'Treating F&O profits as capital gains and filing the wrong ITR form.',
        'Calculating turnover as contract value and panicking about audits, or as net profit and missing them.',
        'Filing late in a loss year and losing the right to carry the loss forward.',
        'Not paying advance tax on a profitable year and facing interest.',
      ],
      takeaways: ['F&O results are non-speculative business income, taxed at slab rates, filed in ITR-3.', 'Turnover = sum of absolute trade results; it decides audit applicability.', 'Losses carry forward eight years only if the return is filed on time.'],
      quiz: [
        q('F&O trading profits in India are generally taxed as…', ['Short-term capital gains at 20%', 'Non-speculative business income at slab rates', 'Tax-free', 'Speculative income'], 1, 'They are business income.'),
        q('Trades of +₹10,000 and −₹6,000. Turnover for audit purposes is…', ['₹4,000', '₹16,000', '₹10,000', 'The contract value'], 1, 'Sum of absolute results.'),
        q('An F&O loss cannot be set off against…', ['Rental income', 'Salary income', 'Interest income', 'Other business income'], 1, 'Business losses cannot be set off against salary.'),
        q('To carry an F&O loss forward you must…', ['File the return by the due date', 'Pay advance tax', 'Hold positions for a year', 'Nothing'], 0, 'Late returns lose the carry-forward.'),
        q('Which ITR form typically applies to F&O traders?', ['ITR-1', 'ITR-2', 'ITR-3', 'No return needed'], 2, 'ITR-3 covers business income.'),
      ],
    },
    {
      id: 'sebi-rules',
      title: 'SEBI rules for F&O traders',
      minutes: 9,
      summary: 'The 2024 framework that reshaped index derivatives, margin and premium rules, position limits, and what SEBI\'s own studies say about retail results.',
      terms: ['SEBI', 'Contract value', 'Extreme loss margin', 'Upfront premium', 'Position limit', 'Weekly expiry'],
      sections: [
        sec('The 2024 framework',
          `In October 2024 SEBI announced measures to curb speculation in index derivatives, phased in from late 2024 into 2025:`,
          <Table head={['Measure', 'What changed']} rows={[
            ['Minimum contract value', 'Index derivative contracts sized at ₹15 lakh or more when introduced or revised (lot sizes went up)'],
            ['Weekly expiries', 'Only one benchmark index per exchange keeps a weekly expiry'],
            ['Expiry-day margin', 'An extra extreme-loss margin on short options on expiry day'],
            ['Upfront premium', 'Brokers must collect option premium from buyers upfront'],
            ['Calendar-spread benefit', 'No margin offset for spreads across expiries on the expiry day'],
            ['Position limits', 'Monitored during the day, not only at the close'],
          ]} />,
          <LotSizeCheck />,
          tip('Exchanges and SEBI continue to adjust these rules (for example the weekday on which expiries fall). Read the latest NSE circulars rather than relying on any summary, including this one.'),
        ),
        sec('What SEBI\'s studies found',
          `SEBI has published studies of individual F&O traders. Its 2024 study of the three years FY22–FY24 found that about **93%** of more than one crore individual traders lost money, with average losses of around ₹2 lakh per person including costs, while a small share of traders earned most of the profits. A later update for FY25 found a similar picture of about nine in ten losing.`,
          ex('What that means for you', `If you start trading options without an edge, the base rate says you are likely to lose. The useful response is not despair but discipline: small size, defined risk, low costs, a written plan, a journal, and paper trading (like this site's Demo Lab) until your results justify real money.`),
          warn('No course, tool or signal changes the base rate on its own. Treat any promise of easy option income as a red flag.'),
        ),
      ],
      mistakes: [
        'Relying on old lot sizes or expiry days from videos or notes.',
        'Assuming margin rules on expiry day are the same as other days.',
        'Ignoring SEBI\'s loss statistics because "I am different" without evidence from a trading record.',
      ],
      takeaways: ['SEBI\'s 2024 framework raised contract sizes, limited weekly expiries and tightened expiry-day margins.', 'Premium is collected upfront; spread benefits vanish on expiry day.', 'SEBI\'s data: roughly nine in ten individual F&O traders lose money.'],
      quiz: [
        q('Under SEBI\'s 2024 framework, how many benchmark indices per exchange keep a weekly expiry?', ['All of them', 'One', 'None', 'Three'], 1, 'Weekly expiries were limited to one benchmark index per exchange.'),
        q('The minimum value of a new index derivative contract is set at about…', ['₹1 lakh', '₹5 lakh', '₹15 lakh', '₹1 crore'], 2, 'Contracts are sized at ₹15 lakh or more.'),
        q('On expiry day, short options attract…', ['Lower margin', 'An additional extreme-loss margin', 'No margin', 'A trading ban'], 1, 'Extra margin applies on expiry day.'),
        q('SEBI\'s studies found that individual F&O traders…', ['Mostly profited', 'Mostly lost money: roughly nine in ten', 'Broke even', 'Were not studied'], 1, 'Around 90% or more lost money in the periods studied.'),
      ],
    },
    {
      id: 'execution-reality',
      title: 'Execution in the real world',
      minutes: 8,
      summary: 'Slippage, order size limits, illiquid strikes, technology and broker risk: the frictions that separate a backtest from a bank balance.',
      terms: ['Slippage', 'Freeze quantity', 'Bid-ask spread', 'Limit order', 'Iceberg order'],
      sections: [
        sec('Frictions you will meet',
          <Table head={['Friction', 'What to do']} rows={[
            ['Bid-ask spread', 'Trade liquid strikes; use limit orders near the mid'],
            ['Slippage on fast moves', 'Size smaller; avoid market orders in thin books'],
            ['Freeze quantity (max order size)', 'Split large orders; brokers offer automatic slicing or iceberg orders'],
            ['Multi-leg risk', 'Use basket or spread orders where available; place the protective leg first'],
            ['Technology and connectivity', 'Have a backup way to exit (second device, broker phone line)'],
            ['Broker risk', 'Check margin pledges, account statements and that funds are where they should be'],
          ]} />,
          <OrderTypesSim />,
        ),
        sec('From backtest to live',
          ex('Costs in a backtest', `A weekly NIFTY strategy that averages ₹6 per unit gross profit per trade looks good in a backtest. Add about ₹1 per unit in charges and ₹2–3 per unit of slippage on four legs, and the average falls to ₹2–3. One bad gap a year can remove what is left. Always backtest with realistic fills (buy at the ask, sell at the bid) and full charges, as the project's own backtester does.`),
          tip('Paper trade with the Demo Lab using limit orders at realistic prices before risking money; compare your fills with the mid-price to measure your own slippage.'),
        ),
      ],
      mistakes: [
        'Backtesting at mid or last prices and trading live at the ask and bid.',
        'Placing large orders without checking the freeze quantity or depth.',
        'Having no backup plan for a broker or internet outage with open short options.',
      ],
      takeaways: ['Spreads, slippage and order limits cut real results below backtests.', 'Use limit and basket orders; place protective legs first.', 'Plan for technology and broker failures before they happen.'],
      quiz: [
        q('Why do live results usually trail backtests?', ['Markets change daily', 'Real fills pay spreads, slippage and charges', 'Brokers hide profits', 'They do not'], 1, 'Execution costs are often underestimated.'),
        q('An order larger than the exchange\'s freeze quantity…', ['Fills normally', 'Must be split into smaller orders', 'Gets a discount', 'Is converted to futures'], 1, 'Exchanges cap single-order size.'),
        q('When entering a credit spread, the safer order of legs is…', ['Short leg first', 'Long (protective) leg first', 'Simultaneous market orders', 'It does not matter'], 1, 'Avoid being naked even briefly.'),
        q('A sensible backtest assumption is…', ['Fills at the last price', 'Buys at the ask, sells at the bid, plus charges', 'No costs', 'Fills at the day\'s best price'], 1, 'Model executable prices.'),
      ],
    },
    {
      id: 'trading-plan',
      title: 'Writing your trading plan',
      minutes: 8,
      summary: 'What goes in a plan, how to journal, and how to review results honestly.',
      terms: ['Trading plan', 'Journal', 'Expectancy', 'Drawdown', 'Risk per trade'],
      sections: [
        sec('The plan on one page',
          `A useful plan answers, in writing:

1. **What** you trade (instruments, expiries, strategies) and what you never trade.
2. **When** you enter (setup, IV conditions, events you avoid).
3. **How much** you risk per trade, per day and per month.
4. **How** you exit: profit target, loss limit, time stop, expiry handling.
5. **How** you review: journal fields, weekly and monthly review, what would make you stop.`,
          <PlanChecklist />,
        ),
        sec('Journal and review',
          ex('A journal entry', `**Date:** 23 Jun 2026, 12:19. **Trade:** bear call spread 24,050/24,250, 1 lot, credit ₹78. **Reason:** NIFTY below VWAP, falling since the open, IV at the top of the week's range. **Plan:** exit at ₹35 or if NIFTY closes a 5-minute candle above 24,050. **Exit:** 15:19 at about ₹50: the ₹35 target was not reached, and the position was closed before the close to avoid holding a short call overnight. **Result:** about ₹28 per unit before costs. **Lesson:** followed the plan; costs of about ₹6 per unit took over a fifth of the profit.`),
          `Review with numbers: win rate, average win, average loss, expectancy, largest loss, maximum drawdown and costs as a share of gross profit. Expect at least 50–100 trades before drawing conclusions.`,
          tip('Use the Demo Lab to build a paper record with the same plan you intend to use with real money.'),
        ),
      ],
      mistakes: [
        'Keeping the plan in your head, where it changes after every loss.',
        'Journalling only the outcome, not the reason and the plan.',
        'Changing the strategy after a handful of trades.',
      ],
      takeaways: ['Write what, when, how much and how you exit, before trading.', 'Journal reasons and plans, not just results.', 'Review expectancy and drawdown over a meaningful number of trades.'],
      quiz: [
        q('Which belongs in a trading plan?', ['Only entry signals', 'Risk per trade, exits and review process as well as entries', 'Only the broker\'s name', 'Market predictions'], 1, 'A plan covers the whole trade life-cycle.'),
        q('A useful journal records…', ['Only P&L', 'Reason, plan, execution and lesson', 'Only the strike', 'Nothing'], 1, 'Reasons and plans make the review possible.'),
        q('How many trades before judging a strategy?', ['3', '10', '50–100 or more', '1'], 2, 'Small samples are noise.'),
        q('Which metric combines win rate and win/loss size?', ['Theta', 'Expectancy', 'Delta', 'IV'], 1, 'Expectancy = average result per trade.'),
      ],
    },
    legacy('psychology', {
      title: 'Trading psychology',
      terms: ['Loss aversion', 'Overconfidence', 'Revenge trading', 'Trading plan'],
      mistakes: [
        'Increasing size after a loss to win it back (revenge trading).',
        'Taking profits too early and letting losses run (loss aversion).',
        'Trading out of boredom on quiet days.',
      ],
      quiz: [
        q('Revenge trading means…', ['Following the plan', 'Trading bigger or more often to recover a loss', 'Hedging', 'Paper trading'], 1, 'An emotional reaction that usually deepens losses.'),
        q('Loss aversion leads traders to…', ['Cut losses quickly', 'Hold losers too long and sell winners too early', 'Avoid all trades', 'Use stop orders'], 1, 'Losses feel worse than equal gains feel good.'),
      ],
    }),
  ],
};
