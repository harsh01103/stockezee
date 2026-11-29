import { CandleAnatomy } from '@/features/demo/academy/Candles';
import { ex, q, sec, tip, warn } from '../build';
import { Table, type Part } from '../types';
import { CandleBuilderPro, PatternExplorer } from '../widgets/CandleTools';
import { ChartStyles } from '../widgets/Misc';
import { CANDLES_ADVANCED } from './part13b-candles';

/** Part 13: the candlestick track. Lessons 1–9 here, 10–19 in part13b-candles.tsx. */
export const PART13: Part = {
  id: 'p13',
  n: 13,
  title: 'Candlestick charting',
  level: 'Intermediate',
  blurb: 'Every major candlestick pattern, from hammers to three mountains, the doji family, confirmation and polarity, Western tools, and using candles to time option trades on real NIFTY data.',
  lessons: [
    {
      id: 'cs-history',
      title: 'Where candlesticks come from, and why traders still use them',
      minutes: 7,
      summary: 'The Japanese rice-market origins, how candles compare with bar and line charts, and choosing a timeframe.',
      terms: ['Candlestick', 'Bar chart', 'Line chart', 'Timeframe'],
      sections: [
        sec('A short history',
          `Candlestick charts grew out of the rice markets of 18th-century Japan, where merchants traded rice and, later, contracts for future delivery at exchanges such as Dojima in Osaka. Traders kept records of each session's opening, highest, lowest and closing prices and gave memorable names to recurring shapes. The method reached Western markets in the late 20th century and is now the default chart on almost every trading screen, including Indian brokers' terminals.

The names are poetic (stars, crows, soldiers, windows), but the idea is practical: a candle shows **who controlled the period** and **how the fight between buyers and sellers ended**.`,
        ),
        sec('Candles, bars and lines',
          `All three chart types can show the same data. A **line chart** keeps only closes. An **OHLC bar** shows open, high, low and close with small ticks. A **candle** shows the same four prices but fills the body between open and close and colours it, so strength and weakness jump out at a glance.`,
          <ChartStyles />,
        ),
        sec('Choosing a timeframe',
          <Table head={['Timeframe', 'Each candle shows', 'Typical use']} rows={[
            ['1-minute', 'One minute of trading', 'Execution timing; very noisy'],
            ['5- and 15-minute', 'A slice of the session', 'Intraday option trades'],
            ['Daily', 'One session', 'Swing trades, weekly options, most classic patterns'],
            ['Weekly', 'One week', 'Trend context, long-dated options'],
          ]} />,
          ex('The same NIFTY afternoon three ways', `On 23 Jun 2026 NIFTY slid from about 24,108 to 23,785 between 11:19 and 15:29. On 30-minute candles the slide is a clean staircase of black candles. On 1-minute candles it is a jagged mix of white and black with many small "patterns". Patterns on longer timeframes carry more weight because more trading went into each candle.`),
          tip('Most classic patterns were described for daily candles. On 1-minute charts they appear constantly and mean much less.'),
        ),
      ],
      mistakes: [
        'Treating pattern names as forecasts; they describe what happened, not what must happen next.',
        'Reading 1-minute patterns with the same weight as daily ones.',
        'Comparing candles across timeframes without noting that each candle covers a different amount of trading.',
      ],
      takeaways: ['Candlesticks come from Japanese rice trading and show the open-close battle clearly.', 'Candles, bars and lines can show the same data; candles make it easiest to read.', 'Longer timeframes give patterns more weight.'],
      quiz: [
        q('Which four prices does a candle show?', ['Open, high, low, close', 'Bid, ask, last, volume', 'Open, close, volume, OI', 'High, low, VWAP, close'], 0, 'Open, high, low and close: OHLC.'),
        q('Compared with a line chart, a candle chart adds…', ['Volume', 'Open, high and low for each period', 'Implied volatility', 'Nothing'], 1, 'A line chart uses closes only.'),
        q('Where should patterns carry the most weight?', ['1-minute charts', 'Daily or longer charts', 'Tick charts', 'All the same'], 1, 'More trading per candle makes the signal more meaningful.'),
        q('A candlestick pattern\'s name tells you…', ['What will happen next', 'The shape of what happened', 'The option price', 'The lot size'], 1, 'It describes; confirmation and context decide its use.'),
      ],
    },
    {
      id: 'cs-construction',
      title: 'Real bodies, shadows and colour',
      minutes: 8,
      summary: 'How a candle is built, what long and short bodies and shadows say, and spinning tops and marubozu.',
      terms: ['Real body', 'Shadow', 'Spinning top', 'Marubozu', 'White candle', 'Black candle'],
      demo: { at: 39, label: 'Open the long black candles during the 11:43–11:58 drop' },
      sections: [
        sec('Anatomy',
          <CandleAnatomy />,
          `The **real body** spans open to close. Many charts colour it green (white) when the close is above the open and red (black) when below. The thin lines are **shadows** (wicks): the upper shadow reaches the high, the lower shadow the low. The body is where the period's battle **ended**; the shadows are territory that was visited and **rejected**.`,
        ),
        sec('What sizes mean',
          <Table head={['Shape', 'Reading']} rows={[
            ['Long white body', 'Buyers controlled most of the period'],
            ['Long black body', 'Sellers controlled most of the period'],
            ['Spinning top (small body, shadows both sides)', 'Neither side won; momentum is fading'],
            ['Marubozu (no or tiny shadows)', 'One side controlled from open to close'],
            ['Long upper shadow', 'Higher prices were rejected'],
            ['Long lower shadow', 'Lower prices were rejected'],
          ]} />,
          <CandleBuilderPro />,
          ex('Recorded long black candles', `Between 11:43 and 11:58 on 23 Jun 2026, NIFTY fell about 103 points. On 5-minute candles that stretch shows long black bodies with short lower shadows: sellers in control and closing near the lows. Later in the afternoon, candles shrink to spinning tops as the decline pauses.`),
        ),
      ],
      mistakes: [
        'Judging a candle by colour alone; a small black body can be less bearish than a long upper shadow on a white body.',
        'Ignoring the size of the candle relative to recent candles.',
        'Assuming the body colour on your broker matches another platform\'s (some use hollow/filled instead of green/red).',
      ],
      takeaways: ['Body = open to close; shadows = extremes visited and rejected.', 'Body size shows conviction; shadows show rejection.', 'Always judge a candle against its neighbours.'],
      quiz: [
        q('A long lower shadow means…', ['Prices closed at the low', 'Lower prices were visited and rejected', 'The market gapped down', 'Volume was high'], 1, 'Buyers pushed price back up from the lows.'),
        q('A marubozu has…', ['A long upper shadow', 'Little or no shadow: one side dominated', 'Equal open and close', 'Three bodies'], 1, 'Open and close are at the extremes.'),
        q('A spinning top suggests…', ['Strong trend continuation', 'Indecision; momentum fading', 'A gap', 'A certain reversal'], 1, 'Small body, shadows both sides.'),
        q('The real body runs from…', ['High to low', 'Open to close', 'Previous close to open', 'VWAP to close'], 1, 'The real body spans the open and the close.'),
      ],
    },
    {
      id: 'cs-hammer',
      title: 'Hammers and hanging men',
      minutes: 8,
      summary: 'The same small-body, long-lower-shadow shape means different things after a fall and after a rise.',
      terms: ['Hammer', 'Hanging man', 'Umbrella line', 'Confirmation'],
      demo: { at: 181, label: 'A 1-minute hammer at 14:20' },
      sections: [
        sec('One shape, two names',
          `Both lines have a **small body near the top of the range** and a **lower shadow at least twice the body**, with little or no upper shadow. After a decline it is a **hammer**: sellers pushed price down, buyers drove it back, a sign the fall may be ending. After a rally it is a **hanging man**: the same shape shows that selling has appeared at the highs; it needs a weak next candle to confirm.`,
          <PatternExplorer ids={['hammer', 'hanging_man']} />,
        ),
        sec('Reading it well',
          `- The **longer the lower shadow** and the smaller the body, the stronger the rejection.
- Body colour matters little; a white hammer is slightly stronger.
- A hammer needs a **prior decline**; the same shape mid-range means little.
- **Confirmation:** for a hammer, a next candle closing above the hammer's body; for a hanging man, a next candle closing below its body.`,
          ex('On the recorded day', `The detector finds a 1-minute **hammer at 14:20** on 23 Jun 2026, after the 14:18 evening star and a quick dip. The bounce that followed was brief: NIFTY kept grinding lower into the close. A single 1-minute hammer in a strong downtrend is a weak signal, which is exactly what the recorded data shows.`),
          warn('The hanging man is one of the least reliable bearish signals on its own; wait for confirmation.'),
        ),
      ],
      mistakes: [
        'Calling any long lower shadow a hammer without a prior decline.',
        'Buying calls on a hammer without waiting for confirmation.',
        'Ignoring the hanging man\'s need for confirmation and shorting every one.',
      ],
      takeaways: ['Small body at the top, lower shadow ≥ 2× body: hammer after a fall, hanging man after a rise.', 'Context decides the name and the meaning.', 'Wait for the next candle to confirm.'],
      quiz: [
        q('The hammer shape appears after a rally. It is called…', ['Hammer', 'Hanging man', 'Shooting star', 'Doji'], 1, 'Same shape, different context.'),
        q('A hammer\'s lower shadow should be at least…', ['Equal to the body', 'Twice the body', 'Half the body', 'Zero'], 1, 'A long lower shadow is the key feature.'),
        q('Confirmation of a hammer is…', ['A close above the hammer\'s body on the next candle', 'Any next candle', 'A gap down', 'Low volume'], 0, 'Buyers following through.'),
        q('A hammer in the middle of a sideways range…', ['Is a strong buy', 'Carries little meaning', 'Is a hanging man', 'Is a doji'], 1, 'It needs a prior decline.'),
      ],
    },
    {
      id: 'cs-engulfing',
      title: 'Engulfing patterns',
      minutes: 8,
      summary: 'A body that swallows the previous body: a two-candle shift in control.',
      terms: ['Bullish engulfing', 'Bearish engulfing', 'Real body'],
      demo: { at: 189, label: 'A 5-minute bearish engulfing ending 14:24' },
      sections: [
        sec('The pattern',
          `A **bullish engulfing** pattern appears after a decline: a black body followed by a larger white body that completely covers it. A **bearish engulfing** appears after a rally: a white body followed by a larger black body that covers it. Only **bodies** need to engulf; shadows can be ignored.`,
          <PatternExplorer ids={['bullish_engulfing', 'bearish_engulfing']} />,
        ),
        sec('Strength factors',
          `- The first body is small and the second very large.
- The second candle engulfs **several** prior bodies.
- It appears at a support or resistance level, or after a long trend.
- It comes with heavy volume (on instruments that have volume).`,
          ex('On the recorded day', `On 5-minute candles, a **bearish engulfing** completed at **14:24** on 23 Jun 2026, swallowing a small bounce. NIFTY then continued lower towards the 23,800 area into the close: a case where the pattern aligned with the prevailing downtrend, which is when engulfing patterns work best.`),
          tip('An engulfing pattern against the main trend is a warning; one in the direction of the trend after a pullback is often the better trade.'),
        ),
      ],
      mistakes: [
        'Counting shadows instead of bodies when checking for engulfing.',
        'Trading engulfing patterns in the middle of a range where they occur constantly.',
        'Ignoring the size of the second candle relative to recent candles.',
      ],
      takeaways: ['Engulfing = second body completely covers the first, opposite colour.', 'It needs a prior trend to be a reversal signal.', 'Bigger second bodies and key levels make it stronger.'],
      quiz: [
        q('In an engulfing pattern, what must engulf?', ['Shadows', 'Real bodies', 'Volumes', 'Ranges'], 1, 'Bodies only.'),
        q('A bearish engulfing appears…', ['After a decline', 'After a rally', 'Anywhere', 'Only at expiry'], 1, 'It is a top reversal.'),
        q('Which makes an engulfing pattern stronger?', ['A tiny second body', 'The second body engulfing several prior bodies', 'No prior trend', 'Low volume'], 1, 'A large shift in control.'),
        q('A bullish engulfing has the first candle…', ['White', 'Black', 'A doji', 'A gap'], 1, 'Black then a larger white.'),
      ],
    },
    {
      id: 'cs-dark-cloud',
      title: 'Dark-cloud cover and piercing pattern',
      minutes: 7,
      summary: 'Partial engulfing: the second candle opens beyond the first and closes past its midpoint.',
      terms: ['Dark-cloud cover', 'Piercing pattern', 'Midpoint'],
      demo: { at: 69, label: 'A 5-minute piercing pattern ending 12:24' },
      sections: [
        sec('The two patterns',
          `**Dark-cloud cover** (top reversal): a strong white candle, then a black candle that opens above the white candle's close (classically above its high) and closes **below the midpoint** of the white body. **Piercing pattern** (bottom reversal): a strong black candle, then a white candle that opens below its close (classically below its low) and closes **above the midpoint** of the black body.

The deeper the penetration, the stronger the signal. Full penetration becomes an engulfing pattern.`,
          <PatternExplorer ids={['dark_cloud_cover', 'piercing']} />,
        ),
        sec('Reading the gap',
          `Classic definitions need the second candle to open beyond the first candle's extreme, a gap on daily charts. Intraday, candles usually open where the last one closed, so the detector here uses the relaxed rule (open beyond the prior close). Treat intraday versions as weaker.`,
          ex('On the recorded day', `A 5-minute **piercing pattern** completed at **12:24** on 23 Jun 2026 during the morning slide. NIFTY bounced for a few candles and then resumed falling. In a strong downtrend, a piercing pattern often marks only a pause; it needs follow-through above the black candle's open to signal more.`),
        ),
      ],
      mistakes: [
        'Accepting a close just under the midpoint as a dark-cloud cover; less than half penetration is weak.',
        'Applying daily-chart rules about gaps to 1-minute candles.',
        'Treating a piercing pattern in a strong downtrend as a buy signal without confirmation.',
      ],
      takeaways: ['Dark-cloud cover: closes below the midpoint of the prior white body after opening higher.', 'Piercing: closes above the midpoint of the prior black body after opening lower.', 'Deeper penetration means a stronger signal.'],
      quiz: [
        q('Dark-cloud cover\'s second candle must close…', ['Above the prior high', 'Below the midpoint of the prior white body', 'At the prior close', 'Above the open'], 1, 'At least half-way into the white body.'),
        q('A piercing pattern appears…', ['After a rally', 'After a decline', 'In a range', 'Only on expiry'], 1, 'It is a bottom reversal.'),
        q('If the second candle closes below the first candle\'s open, the pattern becomes…', ['A harami', 'An engulfing pattern', 'A doji star', 'A window'], 1, 'Full penetration engulfs the body.'),
        q('Why are intraday versions weaker?', ['They have no gaps', 'Candles rarely open away from the prior close, and each covers little trading', 'They are illegal', 'They are identical'], 1, 'The classic gap is missing and samples are small.'),
      ],
    },
    {
      id: 'cs-stars',
      title: 'Stars: morning, evening, doji stars and the abandoned baby',
      minutes: 9,
      summary: 'Three-candle reversals built around a small "star" that separates two strong candles.',
      terms: ['Star', 'Morning star', 'Evening star', 'Doji star', 'Abandoned baby'],
      demo: { at: 179, label: 'A 1-minute evening star at 14:18' },
      sections: [
        sec('The star family',
          `A **star** is a small body that sits beyond the previous long body (a body gap on daily charts). It signals that the prior trend has lost force.

- **Morning star** (bottom): long black, star below, then a white candle closing well into the black body.
- **Evening star** (top): long white, star above, then a black candle closing well into the white body.
- **Doji star** versions use a doji as the star; even more indecision.
- **Abandoned baby**: a doji star with gaps on **both** sides of the doji's full range. Rare and strong.
- A **doji star** on its own (two candles: trend candle plus doji gapping away) is a warning that needs the third candle.`,
          <PatternExplorer ids={['morning_star', 'evening_star', 'morning_doji_star', 'evening_doji_star', 'abandoned_baby_bull', 'abandoned_baby_bear', 'doji_star_bull', 'doji_star_bear']} />,
        ),
        sec('On the recorded day',
          ex('Evening star at 14:18', `On 1-minute candles the detector marks an **evening star completing at 14:18** on 23 Jun 2026: a white candle, a small star above it, then a black candle closing deep into the white body during a minor bounce. NIFTY slipped afterwards. Open it in the Demo Lab to watch how quickly the three candles formed, and notice how small they are compared with 15-minute candles.`),
          tip('The third candle is the confirmation built into the pattern; act after it closes, not when the star appears.'),
        ),
      ],
      mistakes: [
        'Acting on the star alone before the third candle confirms.',
        'Calling any three candles a star pattern without the body gap and deep third-candle close.',
        'Expecting abandoned babies on intraday charts; true gaps are rare there.',
      ],
      takeaways: ['Stars are small bodies that gap away from a long body.', 'Morning star (bottom) and evening star (top) need a third candle closing deep into the first.', 'Doji stars and abandoned babies are stronger, rarer variants.'],
      quiz: [
        q('An evening star\'s third candle should…', ['Gap up', 'Close well into the first (white) candle\'s body', 'Be a doji', 'Have no body'], 1, 'That confirms the reversal.'),
        q('An abandoned baby needs…', ['Gaps on both sides of the doji\'s whole range', 'Three white candles', 'A long upper shadow', 'High volume only'], 0, 'The doji is isolated.'),
        q('A morning star appears…', ['At tops', 'At bottoms, after a decline', 'In ranges', 'Only weekly'], 1, 'It is a bottom reversal.'),
        q('When should a trader act on a star pattern?', ['When the star forms', 'After the third candle closes', 'Before the first candle', 'Never'], 1, 'The third candle confirms.'),
      ],
    },
    {
      id: 'cs-shooting-star',
      title: 'Shooting stars and inverted hammers',
      minutes: 7,
      summary: 'Small body at the bottom, long upper shadow: rejection of higher prices at a top, or a tentative attempt at a bottom.',
      terms: ['Shooting star', 'Inverted hammer', 'Upper shadow', 'Confirmation'],
      demo: { at: 122, label: 'A 1-minute shooting star at 13:21' },
      sections: [
        sec('The shapes',
          `Both have a **small body near the low** and a **long upper shadow** (at least twice the body) with little lower shadow. After a rally it is a **shooting star**: buyers pushed higher and sellers threw the price back down. After a decline it is an **inverted hammer**: a first attempt by buyers that needs a strong next candle to matter.`,
          <PatternExplorer ids={['shooting_star', 'inverted_hammer']} />,
        ),
        sec('Using them',
          ex('On the recorded day', `A 1-minute **shooting star at 13:21** on 23 Jun 2026 capped a small rebound, and an **inverted hammer** on 5-minute candles ending 11:59 appeared after the sharp 11:43–11:58 drop. The shooting star fitted the day's downtrend; the inverted hammer produced only a short pause. Shapes that agree with the larger trend tend to work better.`),
          `For option traders, a confirmed shooting star near resistance can time a bear call spread or a put purchase, with a stop just above the shadow's high.`,
        ),
      ],
      mistakes: [
        'Confusing a shooting star with an inverted hammer by ignoring the prior trend.',
        'Shorting a shooting star whose next candle closes above its high.',
        'Placing the stop inside the upper shadow instead of above it.',
      ],
      takeaways: ['Long upper shadow, small body at the low: shooting star after a rise, inverted hammer after a fall.', 'The shadow shows rejected prices.', 'Stops belong beyond the shadow\'s extreme.'],
      quiz: [
        q('A shooting star appears…', ['After a decline', 'After a rally', 'Only at the open', 'Anywhere'], 1, 'It is a top signal.'),
        q('Its key feature is…', ['A long lower shadow', 'A long upper shadow and small body at the low', 'No body', 'A gap'], 1, 'Rejected highs.'),
        q('An inverted hammer needs…', ['No confirmation', 'A strong next candle to confirm', 'A prior rally', 'A long lower shadow'], 1, 'It is tentative on its own.'),
        q('A sensible stop for a trade based on a shooting star sits…', ['Below the body', 'Just above the shadow\'s high', 'At the prior low', 'Nowhere'], 1, 'If price exceeds the rejected high, the signal failed.'),
      ],
    },
    {
      id: 'cs-harami',
      title: 'Harami and harami cross',
      minutes: 7,
      summary: 'A small body inside a large one: the trend suddenly loses energy.',
      terms: ['Harami', 'Harami cross', 'Inside bar'],
      demo: { at: 132, label: 'A 1-minute bullish harami at 13:31' },
      sections: [
        sec('The pattern',
          `A **harami** is a long body followed by a small body that sits **entirely inside** it. The name comes from the Japanese word for pregnant. It says the previous move has run out of momentum. A **harami cross** has a doji as the second candle and is considered more important. Unlike engulfing patterns, a harami is often a sign of a pause rather than an immediate reversal.`,
          <PatternExplorer ids={['bullish_harami', 'bearish_harami', 'bullish_harami_cross', 'bearish_harami_cross']} />,
        ),
        sec('On the recorded day',
          ex('Bullish harami at 13:31', `On 1-minute candles the detector found a **bullish harami at 13:31** on 23 Jun 2026: a long black candle followed by a small white one inside it. NIFTY steadied for several minutes, an example of a harami meaning "pause", before the slide resumed later in the afternoon.`),
          tip('Option sellers can use a harami as a hint that a trend is pausing: a time to take profits on directional longs or to consider range trades, not to reverse.'),
        ),
      ],
      mistakes: [
        'Treating a harami as a strong reversal like an engulfing pattern.',
        'Ignoring whether the first body is genuinely long.',
        'Missing the harami cross because the doji looks insignificant.',
      ],
      takeaways: ['Harami = small body inside the prior long body.', 'Harami cross (doji inside) is the stronger version.', 'Often signals a pause in the trend.'],
      quiz: [
        q('In a harami, the second body is…', ['Larger than the first', 'Inside the first body', 'A gap away', 'Identical'], 1, 'It is contained by the first body.'),
        q('A harami cross has a second candle that is…', ['A marubozu', 'A doji', 'A hammer', 'Black'], 1, 'Doji = cross.'),
        q('A harami most often signals…', ['A guaranteed reversal', 'Loss of momentum or a pause', 'A gap', 'Nothing'], 1, 'Energy has drained from the move.'),
        q('Which is generally stronger as a reversal?', ['Harami', 'Engulfing pattern', 'They are identical', 'Neither'], 1, 'Engulfing shows a full shift in control.'),
      ],
    },
    {
      id: 'cs-tweezers-belt',
      title: 'Tweezers and belt-hold lines',
      minutes: 7,
      summary: 'Matching highs or lows that mark a ceiling or floor, and long candles that open at their extreme.',
      terms: ['Tweezers top', 'Tweezers bottom', 'Belt-hold line', 'Support', 'Resistance'],
      demo: { at: 44, label: '5-minute tweezers bottom ending 11:59' },
      sections: [
        sec('Tweezers',
          `**Tweezers** are two or more candles with matching highs (**tweezers top**) or matching lows (**tweezers bottom**), not necessarily consecutive. They show a level that held twice. They matter most when combined with another signal, such as a hanging man followed by a candle with the same high.`,
          <PatternExplorer ids={['tweezers_top', 'tweezers_bottom']} />,
        ),
        sec('Belt-hold lines',
          `A **bullish belt-hold** is a long white candle that opens at (or very near) its low after a decline and rallies all period. A **bearish belt-hold** is a long black candle that opens at its high after a rally. A close beyond the belt-hold's opposite end cancels it.`,
          <PatternExplorer ids={['belt_hold_bull', 'belt_hold_bear']} />,
          ex('On the recorded day', `5-minute **tweezers bottoms** appear several times on 23 Jun 2026 (for example ending 11:59 and 12:34), each holding briefly before NIFTY made new lows. On a strong trend day, floors keep breaking. That is a useful lesson: a level that holds twice can still fail on the third test.`),
        ),
      ],
      mistakes: [
        'Seeing tweezers in every pair of candles with nearly equal extremes on a 1-minute chart.',
        'Treating a tweezers bottom as support after it has been broken.',
        'Ignoring that a belt-hold is cancelled by a close beyond its opening level.',
      ],
      takeaways: ['Tweezers = matching highs or lows; a level tested twice.', 'Belt-hold = long candle opening at its extreme against the trend.', 'Both need context and confirmation.'],
      quiz: [
        q('A tweezers top has…', ['Matching lows', 'Matching highs', 'Two dojis', 'A gap'], 1, 'The same ceiling twice.'),
        q('A bullish belt-hold opens…', ['At its high', 'At or near its low', 'With a gap up', 'Anywhere'], 1, 'Then rallies all period.'),
        q('A bearish belt-hold is cancelled when…', ['Price closes above its opening (high)', 'Volume falls', 'The next candle is small', 'It never is'], 0, 'Closing above its high voids the signal.'),
        q('On the recorded trend day, tweezers bottoms…', ['Held all day', 'Held briefly and then broke', 'Never formed', 'Became tops'], 1, 'Strong trends break floors.'),
      ],
    },
    ...CANDLES_ADVANCED,
  ],
};
