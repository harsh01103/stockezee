import { GreeksPlayground, MoneynessTable } from '@/features/demo/academy/OptionsLessons';
import { PayoffExplorer } from '@/features/demo/academy/Payoff';
import { B, Example, Formula, OL, P, Table, Tip, UL, Warn, type Module } from './types';
import { ContractCalc, DeltaHedge, InsuranceAnalogy, RightsMatrix } from './widgets/Practical';
import { ExpectedMove, GreekCurves, IvSmile, ParityCheck, PricingLab, ThetaCompare, ValueSplit, VegaEvent } from './widgets/Pricing';

export const FOUNDATIONS: Module = {
  id: 'm1',
  title: 'Foundations',
  level: 'Beginner',
  blurb: 'What options are, how a contract is built and what it is worth.',
  lessons: [
    {
      id: 'derivatives',
      title: 'Derivatives and why options exist',
      minutes: 7,
      summary: 'Spot vs derivatives, futures in one minute, and the idea of paying for a right.',
      sections: [
        {
          title: 'Spot markets and derivatives',
          body: () => (
            <>
              <P>When you buy a share in the <B>cash (spot) market</B>, you pay the full price and own the share. A <B>derivative</B> is different: it is a contract whose value is <i>derived</i> from something else, called the <B>underlying</B>. The underlying can be a share, an index like NIFTY 50, a currency or a commodity.</P>
              <P>Derivatives exist because people want to transfer risk. A farmer wants to lock in a price for next month's harvest; a fund manager wants to protect a portfolio before an election; a trader wants exposure to the market without paying the full price upfront.</P>
              <Table head={['Instrument', 'What you get', 'Upfront cash', 'Risk']} rows={[
                ['Shares (spot)', 'Ownership', 'Full price', 'Up to what you paid'],
                ['Futures', 'An obligation to buy/sell later at today\'s agreed price', 'Margin (a fraction)', 'Large, both directions'],
                ['Options (buyer)', 'A right, not an obligation', 'Premium only', 'Limited to the premium'],
                ['Options (seller)', 'An obligation if the buyer exercises', 'Margin', 'Large, can exceed premium many times'],
              ]} />
            </>
          ),
        },
        {
          title: 'Futures in one minute',
          body: () => (
            <>
              <P>A <B>futures contract</B> is an agreement to buy or sell the underlying at a fixed price on a future date. Both sides are <i>obligated</i>. If you buy NIFTY futures at 24,000 and NIFTY ends at 24,300, you gain 300 points × lot size; if it ends at 23,700, you lose 300 points × lot size. The payoff is a straight line.</P>
              <P>Futures are marked to market daily: gains and losses move between accounts every evening, and the exchange's clearing corporation stands in the middle so neither side has to trust the other.</P>
              <Tip title="Why this matters">Options are easiest to understand as "futures with an escape hatch": an option buyer keeps the good side of the straight line and can walk away from the bad side, for a price.</Tip>
            </>
          ),
        },
        {
          title: 'Options: paying for a right',
          body: () => (
            <>
              <P>An <B>option</B> gives its buyer the <i>right but not the obligation</i> to buy or sell the underlying at a fixed price (the <B>strike</B>) until a fixed date (the <B>expiry</B>). The buyer pays the seller a fee for this right, the <B>premium</B>.</P>
              <P>The best analogy is insurance. You pay a small premium every year; if disaster strikes, the policy pays out. If nothing happens, the premium is gone, and that's fine, because you bought peace of mind. A put option on your portfolio works exactly like that.</P>
              <InsuranceAnalogy />
            </>
          ),
        },
        {
          title: 'Who is on the other side?',
          body: () => (
            <>
              <P>Every option has a <B>buyer</B> (holder, "long") and a <B>seller</B> (writer, "short"). The buyer pays the premium and gets the right. The seller receives the premium and takes on the obligation. Their profits and losses mirror each other exactly: every rupee one makes, the other loses (before costs).</P>
              <UL items={[
                <><B>Exchanges</B> (NSE, BSE) list standardised contracts so everyone trades the same thing.</>,
                <><B>The clearing corporation</B> guarantees settlement, collects margin from sellers and removes counterparty risk.</>,
                <><B>Market makers</B> continuously quote buy and sell prices, providing liquidity.</>,
                <><B>Hedgers, speculators and arbitrageurs</B> are the three big groups of participants. You'll meet all three in this course.</>,
              ]} />
            </>
          ),
        },
      ],
      takeaways: ['A derivative\'s value comes from an underlying asset.', 'Futures obligate both sides; options give the buyer a right and the seller an obligation.', 'Option buyers pay a premium, like insurance; sellers collect it and take the risk.'],
      quiz: [
        { q: 'What does an option buyer pay for?', options: ['An obligation to buy', 'A right, without obligation', 'Ownership of the index', 'A guaranteed profit'], answer: 1, why: 'The premium buys a right. The buyer can walk away and lose only the premium.' },
        { q: 'Who carries an obligation in an options contract?', options: ['The buyer', 'The seller (writer)', 'The exchange', 'Nobody'], answer: 1, why: 'The writer must honour the contract if the buyer exercises, which is why writers post margin.' },
        { q: 'A portfolio manager buying puts before an election is acting as a…', options: ['Speculator', 'Arbitrageur', 'Hedger', 'Market maker'], answer: 2, why: 'Buying puts to protect existing holdings is hedging: paying a premium to reduce risk.' },
      ],
    },
    {
      id: 'options-101',
      title: 'Calls, puts and the four basic positions',
      minutes: 8,
      summary: 'Buy call, sell call, buy put, sell put: views, payoffs and the buyer–seller asymmetry.',
      sections: [
        {
          title: 'Calls and puts',
          body: () => (
            <>
              <P>A <B>Call option (CE)</B> is the right to <i>buy</i> the underlying at the strike. It gains value when the market rises. A <B>Put option (PE)</B> is the right to <i>sell</i> at the strike. It gains value when the market falls. (CE and PE come from "European Call" and "European Put", the labels NSE uses.)</P>
              <P>Since each can be bought or sold, there are exactly four basic positions. Every strategy you will ever see, from spreads to iron condors, is a combination of these four building blocks.</P>
              <RightsMatrix />
            </>
          ),
        },
        {
          title: 'Payoff diagrams',
          body: () => (
            <>
              <P>A <B>payoff diagram</B> shows profit or loss at expiry (vertical axis) for every possible index level (horizontal axis). It is the single most useful picture in options. Learn to sketch these four shapes from memory.</P>
              <PayoffExplorer />
              <Formula note="per unit, at expiry">Long call P&L = max(S − K, 0) − premium &nbsp;·&nbsp; Long put P&L = max(K − S, 0) − premium</Formula>
              <Tip>Switch to <i>Sell</i>. The picture flips upside down: the seller's chart is the buyer's chart mirrored across zero.</Tip>
            </>
          ),
        },
        {
          title: 'The buyer–seller asymmetry',
          body: () => (
            <>
              <P>Buyers have <B>limited risk and large potential reward</B>, but they need the market to move far enough, fast enough. Sellers have <B>limited reward and large potential risk</B>, but they win if the market does <i>nothing</i> or moves against the buyer.</P>
              <Table head={['', 'Option buyer', 'Option seller']} rows={[
                ['Pays / receives', 'Pays premium', 'Receives premium'],
                ['Max loss', 'Premium', 'Very large (unlimited for calls)'],
                ['Max profit', 'Large', 'Premium'],
                ['Time passing', 'Hurts', 'Helps'],
                ['Win rate (typical)', 'Lower', 'Higher'],
                ['Capital needed', 'Premium', 'Margin, often much more'],
              ]} />
              <Warn>A high win rate is not the same as making money. Sellers can win 9 trades out of 10 and give it all back in the tenth. Buyers can lose often and still profit if winners are big. You will quantify this in Module 6.</Warn>
            </>
          ),
        },
      ],
      takeaways: ['Calls profit from rises, puts from falls.', 'Four building blocks: long/short call, long/short put.', 'Buyers: limited risk, need movement. Sellers: limited reward, win when nothing happens.'],
      quiz: [
        { q: 'You expect NIFTY to fall sharply but want your risk capped. Which position fits?', options: ['Sell a call', 'Buy a put', 'Sell a put', 'Buy a call'], answer: 1, why: 'A long put profits from a fall and the worst case is losing the premium.' },
        { q: 'Which position has theoretically unlimited loss?', options: ['Long call', 'Long put', 'Short call', 'Short put'], answer: 2, why: 'There is no ceiling on how high the market can go, so a naked short call has no ceiling on losses.' },
        { q: 'Long 24000 CE bought at ₹120. NIFTY expires at 24,200. P&L per unit?', options: ['+₹200', '+₹80', '−₹120', '+₹320'], answer: 1, why: 'Intrinsic value 200 minus premium 120 = +₹80 per unit.' },
      ],
    },
    {
      id: 'contract',
      title: 'Anatomy of an options contract',
      minutes: 7,
      summary: 'Underlying, strike, expiry, lot size, premium, symbols, European style and cash settlement.',
      sections: [
        {
          title: 'Reading a contract name',
          body: () => (
            <>
              <P>A contract like <b className="num font-semibold text-white">NIFTY 30 JUN 24000 CE</b> packs five facts into one line:</P>
              <Table head={['Part', 'Meaning']} rows={[
                ['NIFTY', 'Underlying: the NIFTY 50 index'],
                ['30 JUN', 'Expiry: the last day the contract exists'],
                ['24000', 'Strike: the fixed price in the contract'],
                ['CE', 'Type: Call (CE) or Put (PE)'],
                ['₹ premium', 'The price quoted on screen, per unit'],
              ]} />
              <P>Exchanges list many strikes at fixed intervals (for NIFTY usually 50 points apart) and several expiries. Together they form the <B>option chain</B>.</P>
            </>
          ),
        },
        {
          title: 'Lot size, premium and exposure',
          body: () => (
            <>
              <P>Options trade in <B>lots</B>. The premium is quoted <i>per unit</i>, so the money that changes hands is <B>premium × lot size × lots</B>. In this project NIFTY's lot size is 65 units (NSE revises lot sizes periodically, so always check the current one).</P>
              <ContractCalc />
              <Example>NIFTY at 24,000, a call quoted at ₹120. One lot costs 120 × 65 = <B>₹7,800</B>, but controls 24,000 × 65 = <B>₹15.6 lakh</B> of index exposure. That's leverage of about 200×. A ₹10 move in the option is ₹650 on your screen.</Example>
            </>
          ),
        },
        {
          title: 'Expiry, style and settlement',
          body: () => (
            <>
              <UL items={[
                <><B>Weekly and monthly expiries.</B> Index options have weekly contracts as well as monthly ones. The recorded session in this project uses the NIFTY weekly expiry on a Tuesday.</>,
                <><B>European style.</B> Indian index options can be exercised only at expiry, not before. You can still <i>sell</i> the option to someone else any time before expiry, which is how almost every trade is closed.</>,
                <><B>Cash settlement.</B> Index options settle in cash: at expiry, in-the-money contracts pay their intrinsic value based on the official closing level. No shares change hands. (Single-stock options in India are physically settled: ITM positions turn into delivery of shares, which needs a lot of capital.)</>,
                <><B>Squaring off.</B> Closing a position by taking the opposite trade (sell what you bought, buy back what you sold).</>,
              ]} />
              <Warn>Holding single-stock options into expiry can create a physical delivery obligation worth many lakhs. Most traders square off before expiry day.</Warn>
            </>
          ),
        },
      ],
      takeaways: ['Contract = underlying + expiry + strike + type.', 'Money at stake = premium × lot size × lots.', 'Indian index options are European style and cash-settled; stock options are physically settled.'],
      quiz: [
        { q: 'A NIFTY option is quoted at ₹80 and the lot size is 65. What does 2 lots cost?', options: ['₹160', '₹5,200', '₹10,400', '₹80'], answer: 2, why: '80 × 65 × 2 = ₹10,400.' },
        { q: '"European style" means…', options: ['It trades only in Europe', 'It can be exercised only at expiry', 'It is settled in euros', 'It has no expiry'], answer: 1, why: 'European options are exercisable at expiry only, though you can sell them any time.' },
        { q: 'How does an in-the-money NIFTY option settle at expiry?', options: ['You receive NIFTY shares', 'In cash, at intrinsic value', 'It is rolled to next week', 'It expires worthless'], answer: 1, why: 'Index options are cash-settled at intrinsic value against the closing level.' },
      ],
    },
    {
      id: 'moneyness',
      title: 'Moneyness: intrinsic and time value',
      minutes: 8,
      summary: 'ITM, ATM, OTM and why every premium splits into intrinsic value plus time value.',
      sections: [
        {
          title: 'ITM, ATM and OTM',
          body: () => (
            <>
              <P><B>Moneyness</B> describes where the strike sits relative to the current price:</P>
              <Table head={['', 'Call (CE)', 'Put (PE)']} rows={[
                ['In the money (ITM)', 'Strike below spot', 'Strike above spot'],
                ['At the money (ATM)', 'Strike ≈ spot', 'Strike ≈ spot'],
                ['Out of the money (OTM)', 'Strike above spot', 'Strike below spot'],
              ]} />
              <P>With NIFTY at 24,020, the 23,800 CE is ITM, the 24,000 CE is ATM and the 24,300 CE is OTM. For puts it is reversed: the 24,300 PE is ITM.</P>
            </>
          ),
        },
        {
          title: 'Intrinsic value + time value',
          body: () => (
            <>
              <Formula note="time value is never negative before expiry">Premium = Intrinsic value + Time value</Formula>
              <P><B>Intrinsic value</B> is what the option would be worth if it expired right now: max(spot − strike, 0) for a call, max(strike − spot, 0) for a put. <B>Time value</B> is everything else: the price of the <i>possibility</i> that the option becomes more valuable before expiry.</P>
              <ValueSplit />
              <UL items={['OTM and ATM options are 100% time value.', 'Time value is largest at the money, where the outcome is most uncertain.', 'Time value melts to zero by expiry. Buyers pay it; sellers collect it.']} />
            </>
          ),
        },
        {
          title: 'On the real chain right now',
          body: ({ lab }) => (
            <>
              <P>Here are three calls from the recorded chain at the current replay time. Notice how the OTM option is all time value, and how delta rises as you go deeper in the money.</P>
              <MoneynessTable lab={lab} />
              <Tip>Step the replay forward in the trading terminal and come back: as expiry gets closer, the time value column shrinks.</Tip>
            </>
          ),
        },
      ],
      takeaways: ['ITM calls have strikes below spot; ITM puts have strikes above spot.', 'Premium = intrinsic + time value.', 'ATM options have the most time value; OTM options are all time value.'],
      quiz: [
        { q: 'NIFTY is 24,150. Which option is in the money?', options: ['24,300 CE', '24,000 PE', '24,000 CE', '23,900 PE'], answer: 2, why: 'A call is ITM when the strike is below spot: 24,000 < 24,150.' },
        { q: 'NIFTY 24,150, the 24,000 CE trades at ₹210. Its time value is…', options: ['₹210', '₹150', '₹60', '₹0'], answer: 2, why: 'Intrinsic = 150, so time value = 210 − 150 = ₹60.' },
        { q: 'Where is time value highest?', options: ['Deep ITM', 'At the money', 'Deep OTM', 'It is the same everywhere'], answer: 1, why: 'Uncertainty about finishing ITM is greatest at the money, so time value peaks there.' },
      ],
    },
  ],
};

export const PRICING: Module = {
  id: 'm2',
  title: 'Pricing & volatility',
  level: 'Intermediate',
  blurb: 'What drives premiums, put-call parity, implied volatility and expected moves.',
  lessons: [
    {
      id: 'pricing',
      title: 'What moves an option\'s price',
      minutes: 8,
      summary: 'The five inputs of option pricing and an interactive Black-Scholes lab.',
      sections: [
        {
          title: 'The five dials',
          body: () => (
            <>
              <P>An option's fair price depends on five inputs. Four are visible; one (volatility) has to be estimated, and that one matters most.</P>
              <Table head={['Input goes up', 'Call price', 'Put price', 'Why']} rows={[
                ['Spot price', '↑', '↓', 'Calls gain intrinsic value, puts lose it'],
                ['Strike price', '↓', '↑', 'A higher strike is a worse price to buy at, better to sell at'],
                ['Time to expiry', '↑', '↑ (usually)', 'More time = more chances to move'],
                ['Volatility', '↑', '↑', 'Bigger expected swings make the right more valuable'],
                ['Interest rate', '↑ slightly', '↓ slightly', 'Cost of carry; a small effect for short-dated options'],
              ]} />
            </>
          ),
        },
        {
          title: 'Black-Scholes in plain words',
          body: () => (
            <>
              <P>The <B>Black-Scholes model</B> (1973) computes a theoretical option price from those five inputs, assuming prices move randomly with constant volatility. Its intuition: the call price is the expected value at expiry of max(S − K, 0) over all the paths the market might take, discounted to today.</P>
              <Formula note="N(·) = cumulative normal probability">Call = S·N(d₁) − K·e^(−rT)·N(d₂)</Formula>
              <P>You never need to compute this by hand, and real markets bend its assumptions (crashes happen more than the model expects). But it is the shared language of every options desk, and the Greeks you'll learn next come straight out of it. This simulator uses the same formula.</P>
            </>
          ),
        },
        {
          title: 'Pricing lab',
          body: () => (
            <>
              <P>Turn each dial and watch the price and the curve. Try these experiments:</P>
              <OL items={['Set days to 0: the curve collapses onto the expiry line (intrinsic only).', 'Double the IV: an ATM option roughly doubles in price.', 'Move the rate from 0% to 10%: barely anything happens for a 10-day option.']} />
              <PricingLab />
            </>
          ),
        },
      ],
      takeaways: ['Spot, strike, time, volatility and rates set an option\'s price.', 'Volatility is the only input you cannot observe directly.', 'Black-Scholes is the common language, with known limitations.'],
      quiz: [
        { q: 'Volatility rises while nothing else changes. What happens to call and put prices?', options: ['Calls up, puts down', 'Both rise', 'Both fall', 'No change'], answer: 1, why: 'Higher volatility increases the value of both rights.' },
        { q: 'Which input has the smallest effect on a weekly NIFTY option?', options: ['Spot', 'Volatility', 'Interest rate', 'Time to expiry'], answer: 2, why: 'Over a few days, the carry effect of interest rates is tiny.' },
        { q: 'Which input cannot be directly observed?', options: ['Strike', 'Spot', 'Future volatility', 'Days to expiry'], answer: 2, why: 'Future volatility must be estimated, which is why implied volatility exists.' },
      ],
    },
    {
      id: 'parity',
      title: 'Put-call parity and synthetics',
      minutes: 7,
      summary: 'The no-arbitrage link between calls, puts and the underlying, checked on the real chain.',
      sections: [
        {
          title: 'The parity relationship',
          body: () => (
            <>
              <P>For European options with the same strike and expiry, calls and puts are locked together:</P>
              <Formula note="C = call, P = put, S = spot, K = strike, r = rate, T = years to expiry">C − P = S − K·e^(−rT)</Formula>
              <P>Intuition: owning a call and being short a put at the same strike gives you the full upside and the full downside, exactly like owning the underlying bought at K. If the prices ever disagreed, traders would buy the cheap side and sell the expensive side for a riskless profit, which pushes them back in line within moments.</P>
            </>
          ),
        },
        {
          title: 'Check it on recorded prices',
          body: ({ lab }) => <ParityCheck lab={lab} />,
        },
        {
          title: 'Synthetic positions',
          body: () => (
            <>
              <P>Rearranging parity lets you build any of the three instruments from the other two:</P>
              <Table head={['Synthetic', 'Built from', 'Behaves like']} rows={[
                ['Synthetic long', 'Long call + short put (same strike)', 'Long futures'],
                ['Synthetic short', 'Short call + long put', 'Short futures'],
                ['Synthetic call', 'Long futures + long put', 'Long call (this is a protective put)'],
                ['Synthetic put', 'Short futures + long call', 'Long put'],
              ]} />
              <Tip>Why it matters: a put is just a call plus a short position in the underlying. Understanding parity stops you from thinking puts and calls are fundamentally different bets.</Tip>
            </>
          ),
        },
      ],
      takeaways: ['C − P = S − K·e^(−rT) for same strike/expiry.', 'Arbitrage keeps parity tight.', 'Long call + short put = synthetic long underlying.'],
      quiz: [
        { q: 'Long call + short put at the same strike and expiry behaves like…', options: ['A straddle', 'Long futures', 'A short strangle', 'Cash'], answer: 1, why: 'That combination is a synthetic long: full upside and full downside.' },
        { q: 'What keeps put-call parity in line on a live market?', options: ['SEBI rules', 'Arbitrage traders', 'The Black-Scholes model', 'Lot sizes'], answer: 1, why: 'Any mispricing offers riskless profit, which arbitrageurs remove.' },
        { q: 'Long futures + long put is equivalent to…', options: ['Long call', 'Short call', 'Long put', 'Short futures'], answer: 0, why: 'This "protective put" has the payoff shape of a long call.' },
      ],
    },
    {
      id: 'volatility',
      title: 'Volatility: historical, implied and skew',
      minutes: 9,
      summary: 'HV vs IV, India VIX, IV rank, and the volatility skew on the real chain.',
      sections: [
        {
          title: 'Historical vs implied volatility',
          body: () => (
            <>
              <P><B>Historical volatility (HV)</B> measures how much the underlying actually moved in the past, as the annualised standard deviation of daily returns. <B>Implied volatility (IV)</B> runs the pricing model backwards: given the option's market price, what volatility would make the model agree? IV is the market's <i>forecast</i> of future movement, priced in rupees.</P>
              <Formula note="annualising daily volatility (≈252 trading days)">Annual vol ≈ daily vol × √252</Formula>
              <Example>IV of 16% on NIFTY means the market expects roughly 16% / √252 ≈ <B>1% per day</B> of typical movement. If NIFTY is 24,000, that is about ±240 points on a normal day.</Example>
            </>
          ),
        },
        {
          title: 'India VIX, IV rank and percentile',
          body: () => (
            <>
              <UL items={[
                <><B>India VIX</B> is NSE's volatility index, computed from NIFTY option prices. It is the market's 30-day expected volatility, often called the fear gauge: it tends to jump when the market falls.</>,
                <><B>IV rank</B> places today's IV within its 1-year range: 0% = the lowest of the year, 100% = the highest.</>,
                <><B>IV percentile</B> is the share of days in the past year when IV was lower than today.</>,
              ]} />
              <P>Neither number tells you where the market goes. They tell you whether options are <B>cheap or expensive relative to their own history</B>, which is the input for choosing between buying and selling strategies.</P>
            </>
          ),
        },
        {
          title: 'The volatility skew',
          body: ({ lab }) => (
            <>
              <P>Every strike has its own IV. Plot them and you get the <B>smile</B> or <B>skew</B>. On equity indices the skew usually slopes down to the right: crash protection is in demand, so downside puts trade at higher IV than upside calls.</P>
              <IvSmile lab={lab} />
            </>
          ),
        },
      ],
      takeaways: ['HV looks back; IV is the market\'s forward-looking estimate.', 'India VIX tracks NIFTY implied volatility.', 'IV differs by strike: the skew reflects demand for downside protection.'],
      quiz: [
        { q: 'Implied volatility is…', options: ['The past movement of the index', 'The volatility implied by an option\'s market price', 'Set by the exchange', 'Always equal to India VIX'], answer: 1, why: 'IV is solved from the option price using a pricing model.' },
        { q: 'NIFTY IV is 16%. Roughly what daily move does that imply?', options: ['16%', '4%', '1%', '0.1%'], answer: 2, why: '16% / √252 ≈ 1% per day.' },
        { q: 'Why do downside index puts usually have higher IV than upside calls?', options: ['Puts are bigger contracts', 'Demand for crash protection', 'Rules require it', 'Calls are illiquid'], answer: 1, why: 'Institutions pay up for downside protection, lifting put IVs: the skew.' },
      ],
    },
    {
      id: 'expected-move',
      title: 'Expected move and probabilities',
      minutes: 7,
      summary: 'Turning IV into a price range, the straddle rule of thumb and delta as probability.',
      sections: [
        {
          title: 'From IV to a price range',
          body: () => (
            <>
              <Formula note="T in years; this is one standard deviation">Expected move (1σ) ≈ Spot × IV × √T</Formula>
              <P>Assuming a roughly normal distribution of returns, the market should finish within ±1σ about <B>68%</B> of the time and within ±2σ about <B>95%</B> of the time. Real markets have fatter tails: big moves happen more often than the bell curve suggests.</P>
              <Example>NIFTY 24,000, IV 14%, 7 days left: 24,000 × 0.14 × √(7/365) ≈ <B>±465 points</B>. So 23,535–24,465 is the ~68% range for expiry.</Example>
            </>
          ),
        },
        {
          title: 'Live expected move',
          body: ({ lab }) => <ExpectedMove lab={lab} />,
        },
        {
          title: 'Delta as a probability shortcut',
          body: () => (
            <>
              <P>An option's <B>delta</B> is roughly the probability (as priced by the market) that it finishes in the money. A 0.30-delta call has about a 30% chance of expiring ITM; a 0.10-delta option about 10%.</P>
              <Tip title="Use it">Option sellers often pick strikes by delta (e.g. sell the 0.15-delta strangle) because it directly expresses how likely they are to be tested. Buyers should remember that a 0.10-delta lottery ticket loses about 9 times out of 10.</Tip>
            </>
          ),
        },
      ],
      takeaways: ['1σ move ≈ S × IV × √T.', 'ATM straddle ≈ 0.8 × the 1σ move.', 'Delta approximates the probability of expiring ITM.'],
      quiz: [
        { q: 'Roughly what share of outcomes falls within ±1σ?', options: ['50%', '68%', '95%', '99.7%'], answer: 1, why: 'For a normal distribution, about 68% lies within one standard deviation.' },
        { q: 'A call has delta 0.25. Its approximate chance of expiring ITM is…', options: ['75%', '50%', '25%', '2.5%'], answer: 2, why: 'Delta is a rough risk-neutral probability of finishing ITM.' },
        { q: 'If IV doubles, the expected move…', options: ['Halves', 'Stays the same', 'Doubles', 'Quadruples'], answer: 2, why: 'The expected move is proportional to IV.' },
      ],
    },
    {
      id: 'iv-crush',
      title: 'Events and IV crush',
      minutes: 6,
      summary: 'Why options get expensive before events and collapse after, and how to plan around it.',
      sections: [
        {
          title: 'Event premium',
          body: () => (
            <>
              <P>Before scheduled events (RBI policy, the Union Budget, election results, a company's earnings) uncertainty is high, so <B>IV rises</B> and options get expensive. Once the news is out, uncertainty disappears and IV falls, often sharply. That drop is <B>IV crush</B>.</P>
              <VegaEvent />
            </>
          ),
        },
        {
          title: 'Playing it (carefully)',
          body: () => (
            <>
              <UL items={[
                <><B>Buying before an event</B> means paying peak IV. You need a move larger than the one the market already priced in.</>,
                <><B>Selling before an event</B> collects the inflated premium, but a surprise move can be brutal. Defined-risk structures (iron condors, spreads) cap the damage.</>,
                <><B>Compare the expected move</B> (from the straddle price) with what you think will happen. That comparison, not the direction, is the real trade.</>,
              ]} />
              <Warn>"I was right about the direction and still lost money" is the most common beginner complaint around events. It is almost always IV crush plus theta.</Warn>
            </>
          ),
        },
      ],
      takeaways: ['IV rises into events and drops after them.', 'Long options can lose even when direction is right.', 'Compare the priced-in move with your expectation.'],
      quiz: [
        { q: 'What usually happens to IV right after a major scheduled announcement?', options: ['It rises', 'It falls', 'It becomes zero', 'It is unchanged'], answer: 1, why: 'Uncertainty resolves, so implied volatility typically drops: IV crush.' },
        { q: 'You buy a straddle before results; the stock moves less than the straddle price. Likely outcome?', options: ['Profit', 'Loss', 'Break-even guaranteed', 'Depends only on direction'], answer: 1, why: 'A straddle needs a move bigger than what was priced in; otherwise IV crush and decay produce a loss.' },
        { q: 'Which Greek measures exposure to IV changes?', options: ['Delta', 'Gamma', 'Theta', 'Vega'], answer: 3, why: 'Vega is the sensitivity to a 1-point change in implied volatility.' },
      ],
    },
  ],
};

export const GREEKS: Module = {
  id: 'm3',
  title: 'The Greeks',
  level: 'Intermediate',
  blurb: 'Delta, gamma, theta and vega: the dashboard of every position.',
  lessons: [
    {
      id: 'delta',
      title: 'Delta: direction',
      minutes: 7,
      summary: 'How much an option moves per point of the index, as hedge ratio and probability.',
      sections: [
        {
          title: 'What delta measures',
          body: () => (
            <>
              <P><B>Delta (Δ)</B> is how much the option price changes for a 1-point move in the underlying. Calls have delta between 0 and +1; puts between −1 and 0. ATM options are around ±0.5.</P>
              <Example>A 24,000 CE has delta 0.52. If NIFTY rises 40 points, the call should gain about 0.52 × 40 ≈ ₹21 per unit, or ≈ ₹1,350 per lot of 65.</Example>
              <GreekCurves initial="delta" lock />
            </>
          ),
        },
        {
          title: 'Three ways to read delta',
          body: () => (
            <>
              <OL items={[
                <><B>Sensitivity:</B> rupees per point of index move.</>,
                <><B>Hedge ratio:</B> how much of the underlying offsets the option. 2 lots of a 0.5-delta call ≈ 1 lot of futures.</>,
                <><B>Probability proxy:</B> the rough chance of finishing in the money.</>,
              ]} />
              <Formula note="positive = you gain when the market rises">Position delta = Σ (delta × quantity × ±1)</Formula>
              <Tip>In the trading terminal's Payoff tab, "Net Δ" is exactly this: your whole book expressed as rupees per NIFTY point.</Tip>
            </>
          ),
        },
      ],
      takeaways: ['Delta = price change per 1-point move.', 'ATM ≈ 0.5, deep ITM → 1, deep OTM → 0.', 'Delta is also a hedge ratio and a probability proxy.'],
      quiz: [
        { q: 'A put has delta −0.40. NIFTY rises 50 points. The put price changes by about…', options: ['+₹20', '−₹20', '+₹50', '−₹40'], answer: 1, why: '−0.40 × 50 = −₹20: puts lose value as the market rises.' },
        { q: 'Delta of a deep in-the-money call approaches…', options: ['0', '0.5', '1', '−1'], answer: 2, why: 'Deep ITM calls move almost point-for-point with the underlying.' },
        { q: '4 lots of a 0.25-delta call have roughly the directional exposure of…', options: ['4 lots of futures', '1 lot of futures', '0.25 lots of futures', '16 lots of futures'], answer: 1, why: '4 × 0.25 = 1 lot-equivalent of the underlying.' },
      ],
    },
    {
      id: 'gamma',
      title: 'Gamma: acceleration',
      minutes: 7,
      summary: 'How fast delta changes, why it explodes near expiry, and long vs short gamma.',
      sections: [
        {
          title: 'Gamma is the delta of delta',
          body: () => (
            <>
              <P><B>Gamma (Γ)</B> is how much delta changes for a 1-point move. It is highest for ATM options and grows dramatically as expiry approaches. Option buyers are <B>long gamma</B>: their delta grows when they're right and shrinks when they're wrong. Sellers are <B>short gamma</B>: the opposite.</P>
              <GreekCurves initial="gamma" lock />
            </>
          ),
        },
        {
          title: 'Why gamma matters near expiry',
          body: () => (
            <>
              <P>With a day left, an ATM option's delta can swing from 0.2 to 0.8 on a modest move. A short ATM position that looked safe in the morning can lose many times the premium by afternoon. This is <B>gamma risk</B>, and it is why expiry days are so volatile for option prices.</P>
              <Example>Short 1 lot of an ATM call with gamma 0.004. NIFTY rallies 100 points. Delta changes by about 0.004 × 100 = 0.4, so the position that started with delta −0.5 now has delta −0.9: you lose faster with every point.</Example>
              <Warn>Gamma and theta come together: long gamma pays theta every day; short gamma earns theta every day. There is no free lunch.</Warn>
            </>
          ),
        },
      ],
      takeaways: ['Gamma = change in delta per 1-point move.', 'Peaks ATM and near expiry.', 'Buyers are long gamma (and pay theta); sellers are short gamma (and earn theta).'],
      quiz: [
        { q: 'Where is gamma highest?', options: ['Deep OTM, long-dated', 'ATM, close to expiry', 'Deep ITM, long-dated', 'It is constant'], answer: 1, why: 'Gamma peaks at the money and rises sharply into expiry.' },
        { q: 'You sold an ATM straddle. Your gamma is…', options: ['Positive', 'Negative', 'Zero', 'Undefined'], answer: 1, why: 'Option sellers are short gamma: large moves hurt at an accelerating rate.' },
        { q: 'Delta 0.50, gamma 0.003. NIFTY rises 100 points. New delta ≈', options: ['0.53', '0.80', '0.20', '0.50'], answer: 1, why: '0.50 + 0.003 × 100 = 0.80.' },
      ],
    },
    {
      id: 'theta',
      title: 'Theta: time decay',
      minutes: 7,
      summary: 'Daily decay, why it accelerates, and how it differs across strikes.',
      sections: [
        {
          title: 'The cost of waiting',
          body: () => (
            <>
              <P><B>Theta (Θ)</B> is how much an option loses per day from time passing, all else equal. It is negative for buyers and positive for sellers. Decay is not linear: it accelerates as expiry approaches, roughly in proportion to 1/√(time left).</P>
              <ThetaCompare />
            </>
          ),
        },
        {
          title: 'Practical theta',
          body: () => (
            <>
              <UL items={[
                <><B>Weekly options</B> have small premiums but very high theta as a share of the premium. In the final two days, an ATM option can lose half its value even if the market doesn't move.</>,
                <><B>Weekends and holidays</B> count as calendar time. Prices usually adjust for them ahead of time, on Friday.</>,
                <><B>Theta is the rent buyers pay for gamma.</B> If you buy options, you need movement soon. If you sell options, you are collecting rent and taking on the gamma risk.</>,
              ]} />
              <Tip>In the trading terminal, buy an ATM option, pause the market's direction by stepping slowly, and watch the "Θ / day" column in Positions.</Tip>
            </>
          ),
        },
      ],
      takeaways: ['Theta = value lost per day.', 'Decay accelerates near expiry.', 'ATM options lose the most rupees per day.'],
      quiz: [
        { q: 'A long option has theta −12. After one quiet day it is worth about…', options: ['₹12 more', '₹12 less', 'The same', 'Zero'], answer: 1, why: 'Theta −12 means about ₹12 per unit lost per day from time decay.' },
        { q: 'When does time decay accelerate most?', options: ['30+ days out', 'The final days before expiry', 'Right after listing', 'It is linear'], answer: 1, why: 'Decay is steepest in the last days.' },
        { q: 'Who benefits from theta?', options: ['Option buyers', 'Option sellers', 'Both equally', 'Neither'], answer: 1, why: 'Sellers collect the time value as it decays.' },
      ],
    },
    {
      id: 'vega',
      title: 'Vega: volatility exposure',
      minutes: 6,
      summary: 'Sensitivity to implied volatility, long vs short vega, and which options carry most.',
      sections: [
        {
          title: 'What vega measures',
          body: () => (
            <>
              <P><B>Vega</B> is the price change for a 1-point change in implied volatility. Buyers are <B>long vega</B> (benefit when IV rises); sellers are <B>short vega</B>. Vega is largest at the money and for longer-dated options.</P>
              <GreekCurves initial="vega" lock />
            </>
          ),
        },
        {
          title: 'Trading volatility, not direction',
          body: () => (
            <>
              <P>Because of vega, options let you trade <i>how much</i> the market will move, separately from <i>which way</i>. A long straddle is a bet that realised movement (or IV) will exceed what is priced; a short strangle is a bet that it won't.</P>
              <Example>A 14-day ATM option with vega 9. IV rises from 13% to 16% overnight (+3 points): the option gains ≈ 9 × 3 = ₹27 per unit, even if NIFTY did not move at all.</Example>
              <Tip>Rule of thumb: if IV is high relative to its history, favour strategies that are short vega (selling premium, with protection). If IV is low, favour long-vega strategies (buying, debit spreads, calendars).</Tip>
            </>
          ),
        },
      ],
      takeaways: ['Vega = change per 1-point IV move.', 'Largest ATM and for longer expiries.', 'Long options = long vega; short options = short vega.'],
      quiz: [
        { q: 'Which option has the most vega?', options: ['Deep OTM weekly', 'ATM with 45 days left', 'Deep ITM weekly', 'Any option on expiry day'], answer: 1, why: 'Vega increases with time to expiry and peaks at the money.' },
        { q: 'You are short a strangle and IV spikes. Your P&L from vega is…', options: ['Positive', 'Negative', 'Zero', 'Unrelated'], answer: 1, why: 'Short options are short vega: rising IV makes them more expensive to buy back.' },
        { q: 'Vega 6, IV falls 4 points. Price change?', options: ['+₹24', '−₹24', '−₹6', '+₹1.5'], answer: 1, why: '6 × (−4) = −₹24 per unit.' },
      ],
    },
    {
      id: 'greeks',
      title: 'The Greeks together',
      minutes: 9,
      summary: 'Decompose a real price change into its Greeks, hedge delta, and meet second-order Greeks.',
      sections: [
        {
          title: 'Decomposing a price change',
          body: ({ lab }) => (
            <>
              <P>Any change in an option's price can be approximated as the sum of its Greek effects:</P>
              <Formula note="ΔS = index move, Δt = days, Δσ = IV points">ΔPrice ≈ Δ·ΔS + ½·Γ·ΔS² + Θ·Δt + Vega·Δσ</Formula>
              <GreeksPlayground lab={lab} />
              <Tip><b>Experiment:</b> set NIFTY moves to 0 and days to 3. Nothing happened in the market, yet the price falls. That is theta, and it is the main reason option buyers lose money in a sideways market.</Tip>
            </>
          ),
        },
        {
          title: 'Delta hedging',
          body: () => (
            <>
              <P>Traders who want to profit from volatility rather than direction <B>delta-hedge</B>: they offset the position's delta with futures (or other options) so small moves cancel out. What remains is exposure to gamma, theta and vega.</P>
              <DeltaHedge />
            </>
          ),
        },
        {
          title: 'Second-order Greeks (awareness)',
          body: () => (
            <>
              <Table head={['Greek', 'Measures', 'Why care']} rows={[
                ['Vanna', 'How delta changes when IV changes', 'Your directional exposure shifts when volatility moves'],
                ['Charm', 'How delta changes as time passes', 'OTM deltas drift towards 0 into expiry even if price is flat'],
                ['Vomma (volga)', 'How vega changes when IV changes', 'Matters for big volatility shocks'],
                ['Rho', 'Sensitivity to interest rates', 'Small for short-dated index options'],
              ]} />
              <P>You don't need to trade these, but knowing they exist explains why your hedges drift over time.</P>
            </>
          ),
        },
      ],
      takeaways: ['Price change ≈ delta + gamma + theta + vega effects.', 'Delta hedging isolates volatility exposure.', 'Greeks change constantly; hedges must be maintained.'],
      quiz: [
        { q: 'Which combination describes a long ATM option?', options: ['+Δ (call), +Γ, −Θ, +Vega', '−Γ, +Θ, −Vega', '+Θ, +Γ, +Vega', '0 for every Greek'], answer: 0, why: 'Buying options gives positive gamma and vega and negative theta.' },
        { q: 'After delta-hedging a long straddle, you mainly profit from…', options: ['Direction', 'Large moves / rising IV', 'Time passing', 'Interest rates'], answer: 1, why: 'A delta-neutral long-option book is long gamma and long vega.' },
        { q: 'Why does the Greek decomposition not add up exactly for a 300-point move?', options: ['A bug', 'Greeks are linear approximations; higher-order effects grow with move size', 'Theta is wrong', 'Rates changed'], answer: 1, why: 'Greeks are local approximations; big moves reveal the curvature they miss.' },
      ],
    },
  ],
};
