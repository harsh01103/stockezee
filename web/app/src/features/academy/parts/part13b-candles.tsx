import { ex, q, sec, tip, warn } from '../build';
import { Table, type Lesson } from '../types';
import { CandleBuilderPro, PatternExplorer, PatternStats, SpotThePattern, WesternTools } from '../widgets/CandleTools';
import { StrategyBuilder } from '../widgets/StrategyBuilder';

/** Candlestick lessons 10–19 (Part 13 continues from part13-candles.tsx). */
export const CANDLES_ADVANCED: Lesson[] = [
  {
    id: 'cs-crows-soldiers',
    title: 'Crows, soldiers, advance blocks and stalled rallies',
    minutes: 9,
    summary: 'Three-candle runs that start or end trends, and the shrinking candles that warn a rally is tiring.',
    terms: ['Three black crows', 'Three advancing white soldiers', 'Advance block', 'Stalled pattern', 'Upside-gap two crows'],
    sections: [
      sec('Strength in threes',
        `- **Three advancing white soldiers:** three long white candles, each opening inside the previous body and closing near a new high. After a decline or a base, a sign of steady buying.
- **Three black crows:** the bearish mirror: three long black candles closing lower, near their lows, after a rally.
- **Upside-gap two crows:** after a white candle, a small black candle opens higher, then a bigger black candle swallows it but still closes above the white candle's close. A warning at a top.`,
        <PatternExplorer ids={['three_white_soldiers', 'three_black_crows', 'upside_gap_two_crows']} />,
      ),
      sec('When the soldiers get tired',
        `Two variations of the soldiers warn that the rally is weakening:

- **Advance block:** three rising white candles whose bodies shrink and upper shadows grow.
- **Stalled (deliberation):** two strong white candles followed by a small one at the top.

Neither is an immediate reversal; they are reasons to tighten stops or take profits on long calls.`,
        <PatternExplorer ids={['advance_block', 'stalled']} />,
        ex('Applying it to options', `You hold a NIFTY call from a breakout. Three 15-minute candles form an advance block near a prior high. A sensible response is to sell part of the call or sell a higher call against it (a bull spread), rather than to buy puts.`),
      ),
    ],
    mistakes: [
      'Buying after the third white soldier when the move is already extended; risk is far from a stop.',
      'Treating advance blocks as short signals rather than warnings.',
      'Ignoring how long the candles are relative to recent ones.',
    ],
    takeaways: ['White soldiers and black crows show steady one-sided control.', 'Advance block and stalled patterns warn of tiring rallies.', 'Use warnings to protect profits, not necessarily to reverse.'],
    quiz: [
      q('Three black crows appear…', ['After a decline', 'After a rally', 'In a range', 'At the open only'], 1, 'A top reversal.'),
      q('An advance block shows…', ['Growing bodies', 'Shrinking bodies and growing upper shadows', 'Three dojis', 'A gap down'], 1, 'Buying power weakens.'),
      q('The best use of a stalled pattern for a call holder is…', ['Buy more calls', 'Take some profit or tighten the stop', 'Sell naked calls', 'Ignore it'], 1, 'It is a warning.'),
      q('Upside-gap two crows finishes with the second black candle closing…', ['Below the white candle\'s open', 'Above the white candle\'s close', 'At the high', 'Exactly at the open'], 1, 'The gap is not yet filled.'),
    ],
  },
  {
    id: 'cs-multi-session',
    title: 'Counterattacks, three mountains, dumplings and towers',
    minutes: 10,
    summary: 'Patterns that take many candles to form: matching-close counterattacks, triple tops and bottoms, rounded tops and bottoms, and towers.',
    terms: ['Counterattack lines', 'Three mountains', 'Three rivers', 'Dumpling top', 'Fry-pan bottom', 'Tower top', 'Tower bottom'],
    demo: { at: 116, label: 'A 1-minute three-mountains break at 13:15' },
    sections: [
      sec('Counterattack lines',
        `A **counterattack** is a long candle followed by a long opposite-colour candle that opens far beyond the first close but **closes at the same level**. The second side fought all the way back. It is weaker than a piercing pattern or dark-cloud cover because the second candle does not penetrate the first body.`,
        <PatternExplorer ids={['counterattack_bull', 'counterattack_bear']} />,
      ),
      sec('Multi-session tops and bottoms',
        <Table head={['Pattern', 'Shape', 'Confirmation']} rows={[
          ['Three mountains (triple top)', 'Three rallies stall at about the same high', 'Close below the lows between them'],
          ['Three rivers (triple bottom)', 'Three falls stop at about the same low', 'Close above the highs between them'],
          ['Dumpling top', 'A rounded, flattening top', 'A falling window (gap down)'],
          ['Fry-pan bottom', 'A rounded, flattening bottom', 'A rising window (gap up)'],
          ['Tower top', 'Tall white candle, small candles at the high, tall black candle', 'The tall black candle itself'],
          ['Tower bottom', 'Tall black candle, small candles at the low, tall white candle', 'The tall white candle'],
        ]} />,
        <PatternExplorer ids={['three_mountains', 'three_rivers', 'dumpling_top', 'fry_pan_bottom', 'tower_top', 'tower_bottom']} />,
        ex('On the recorded day', `The 1-minute data for 23 Jun 2026 shows a **three-mountains** break at **13:15** (three small rallies stalling at the same level, then a break of the dips between them) and a **tower top** at 12:40. Both came inside the day's larger downtrend. Multi-session patterns on 1-minute data are miniature versions; on daily charts the same shapes take weeks to form and carry far more weight.`),
        warn('Several of these patterns (dumplings, fry pans, gapping plays) depend on windows. On the bundled day the index was rebuilt from option prices, so many tiny 1-minute "gaps" are reconstruction noise rather than real windows.'),
      ),
    ],
    mistakes: [
      'Calling a triple top before the break of the lows between the peaks.',
      'Treating counterattack lines as strong as engulfing patterns.',
      'Reading rounded tops on 1-minute data with daily-chart importance.',
    ],
    takeaways: ['Counterattack: same close, opposite colour, after an opposite open.', 'Three mountains and rivers need a break of the intervening lows or highs.', 'Dumplings and fry pans are confirmed by windows; towers by the tall opposite candle.'],
    quiz: [
      q('A bullish counterattack line closes…', ['Above the prior open', 'At about the same level as the prior close', 'Below the prior low', 'At the high'], 1, 'It returns to the prior close.'),
      q('A three-mountains top is confirmed when…', ['The third peak forms', 'Price closes below the lows between the peaks', 'Volume rises', 'A doji appears'], 1, 'The break is the confirmation.'),
      q('A fry-pan bottom is confirmed by…', ['A falling window', 'A rising window', 'A doji', 'A hanging man'], 1, 'A gap up out of the rounded bottom.'),
      q('A tower top ends with…', ['A tall black candle after small candles at the high', 'A doji', 'A gap up', 'A hammer'], 0, 'The tall black candle completes it.'),
    ],
  },
  {
    id: 'cs-windows',
    title: 'Windows (gaps) and gapping plays',
    minutes: 8,
    summary: 'Gaps between candles, how they turn into support and resistance, and the high- and low-price gapping plays.',
    terms: ['Window', 'Rising window', 'Falling window', 'Gapping play', 'Support', 'Resistance'],
    sections: [
      sec('Windows',
        `A **rising window** is a gap where today's low is above yesterday's high; a **falling window** is the reverse. Windows are continuation signals: a rising window often becomes **support** on later pullbacks, a falling window **resistance**. A common saying is that corrections go back to the window; a close that fills the window cancels its meaning.`,
        <PatternExplorer ids={['rising_window', 'falling_window']} />,
      ),
      sec('Gapping plays',
        `- **High-price gapping play:** after a rally, the market pauses in a tight band of small candles near the high, then gaps up out of the band: a continuation.
- **Low-price gapping play:** after a fall, a tight band near the low, then a gap down.`,
        <PatternExplorer ids={['high_price_gapping_play', 'low_price_gapping_play']} />,
        ex('NIFTY gaps in practice', `On daily NIFTY charts, overnight news (US markets, policy, results of index heavyweights) often produces opening gaps. A gap up that holds above the prior day's high through the first hour frequently acts as support for days. Intraday, between consecutive 1-minute candles, true windows are rare, so most daily-chart gap lessons do not transfer to minute charts.`),
        tip('For option sellers, an unfilled rising window below the market is a natural place for the short strike of a bull put spread to sit beneath.'),
      ),
    ],
    mistakes: [
      'Treating every opening gap as a window; it must clear the prior high or low, not just the close.',
      'Ignoring a close that fills the window, which cancels the signal.',
      'Applying daily gap logic to 1-minute charts.',
    ],
    takeaways: ['Windows are gaps between candles\' ranges; they tend to act as support or resistance.', 'A close through the window cancels it.', 'Gapping plays are continuation breakouts from tight bands.'],
    quiz: [
      q('A rising window requires…', ['Today\'s open above yesterday\'s close', 'Today\'s low above yesterday\'s high', 'A white candle', 'High volume'], 1, 'No overlap of ranges.'),
      q('A rising window often later acts as…', ['Resistance', 'Support', 'Nothing', 'A reversal'], 1, 'Pullbacks tend to hold at the window.'),
      q('A high-price gapping play is…', ['A reversal', 'A continuation: gap up from a tight band near the highs', 'A doji pattern', 'A bear signal'], 1, 'The trend resumes.'),
      q('What cancels a falling window\'s bearish meaning?', ['A small candle', 'A close above the top of the window', 'A doji', 'Time passing'], 1, 'Filling the window removes the resistance.'),
    ],
  },
  {
    id: 'cs-continuation',
    title: 'Continuation patterns: tasuki, three methods, side-by-side and separating lines',
    minutes: 9,
    summary: 'Patterns that say the trend is resting, not reversing.',
    terms: ['Tasuki gap', 'Rising three methods', 'Falling three methods', 'Side-by-side white lines', 'Separating lines'],
    sections: [
      sec('Tasuki gaps and side-by-side white lines',
        `- **Upside-gap tasuki:** two white candles with a rising window between them, then a black candle that opens in the second body and closes **inside the window without filling it**. The gap still holds, so the uptrend remains intact. **Downside-gap tasuki** is the bearish mirror.
- **Gapping side-by-side white lines:** after a window, two similar white candles opening at about the same level. In an uptrend, continuation; in a downtrend (after a falling window), weak bounces that tend to fail.`,
        <PatternExplorer ids={['upside_gap_tasuki', 'downside_gap_tasuki', 'side_by_side_white_up', 'side_by_side_white_down']} />,
      ),
      sec('Three methods and separating lines',
        `- **Rising three methods:** a long white candle, then a few small candles that drift lower but stay within its range, then a long white candle to a new closing high. A rest inside an uptrend.
- **Falling three methods:** the bearish mirror.
- **Separating lines:** in a trend, an opposite-colour candle followed by a candle that opens at the **same price** and moves strongly in the trend's direction.`,
        <PatternExplorer ids={['rising_three_methods', 'falling_three_methods', 'separating_lines_bull', 'separating_lines_bear']} />,
        ex('Trading a rest', `NIFTY rallies on a 15-minute chart; a long white candle is followed by three small candles that drift lower but stay above its low. When a fifth candle closes above the first candle's close, a rising three methods is complete. An option trader might buy a call spread with the stop below the pattern's low.`),
      ),
    ],
    mistakes: [
      'Treating the small candles in a three-methods pattern as a reversal.',
      'Calling a tasuki valid after the window has been filled.',
      'Reading side-by-side white lines in a downtrend as bullish.',
    ],
    takeaways: ['Continuation patterns mark pauses inside trends.', 'Tasuki and three methods stay within limits (window or first candle\'s range).', 'Context decides whether side-by-side lines are bullish or bearish.'],
    quiz: [
      q('In an upside-gap tasuki, the black candle…', ['Fills the window', 'Closes inside the window without filling it', 'Gaps down', 'Is a doji'], 1, 'The gap must hold.'),
      q('Rising three methods\' middle candles stay…', ['Above the first candle\'s high', 'Within the first candle\'s range', 'Below its low', 'Anywhere'], 1, 'Containment shows a rest.'),
      q('Separating lines open…', ['At the same price as the previous candle\'s open', 'At the previous close', 'With a gap', 'At the low'], 0, 'Same open, opposite direction.'),
      q('Gapping side-by-side white lines after a falling window suggest…', ['A strong rally', 'Weak bounces in a downtrend', 'A doji', 'Nothing'], 1, 'In a downtrend they are bearish continuation.'),
    ],
  },
  {
    id: 'cs-doji',
    title: 'The doji family',
    minutes: 9,
    summary: 'Open equals close: long-legged, gravestone, dragonfly, rickshaw man, tri-star, and why a doji means more at a top than at a bottom.',
    terms: ['Doji', 'Long-legged doji', 'Gravestone doji', 'Dragonfly doji', 'Rickshaw man', 'Tri-star', 'Northern doji', 'Southern doji'],
    sections: [
      sec('Members of the family',
        <Table head={['Doji', 'Shape', 'Reading']} rows={[
          ['Doji', 'Open ≈ close', 'Balance between buyers and sellers'],
          ['Long-legged doji', 'Long shadows both ways', 'A wide fight that ended level'],
          ['Rickshaw man', 'Long-legged with the body in the middle', 'Complete indecision'],
          ['Gravestone doji', 'Open and close at the low, long upper shadow', 'The day\'s rally fully rejected; bearish at tops'],
          ['Dragonfly doji', 'Open and close at the high, long lower shadow', 'The day\'s drop fully rejected; bullish at bottoms'],
          ['Tri-star', 'Three doji, the middle one beyond the others', 'Rare, strong reversal'],
        ]} />,
        <PatternExplorer family="doji" />,
      ),
      sec('Northern and southern doji',
        `A doji after a rally (**northern doji**) matters more than a doji after a fall (**southern doji**). A rally needs fresh buyers to keep going; indecision at a high suggests they are missing. A decline can continue simply through lack of buyers, so indecision at a low is a weaker signal and usually needs confirmation.

How small must the body be? It depends on the instrument and timeframe: compare it with recent candles. On NIFTY 1-minute charts, near-doji candles are everywhere during quiet minutes; filter them by size.`,
        <CandleBuilderPro />,
        tip('In the builder, choose "After a rise", make one candle with open and close almost equal and long shadows: the detector reports both the doji type and "northern doji".'),
      ),
    ],
    mistakes: [
      'Treating every small-body candle on a quiet 1-minute chart as a meaningful doji.',
      'Giving a southern doji the same weight as a northern doji.',
      'Acting on a doji before the next candle shows which side won.',
    ],
    takeaways: ['A doji shows balance; its shadows show where the fight happened.', 'Gravestone and dragonfly doji show full rejection of one side.', 'Northern doji (after rallies) matter more than southern doji.'],
    quiz: [
      q('A gravestone doji has…', ['A long lower shadow', 'Open and close at the low with a long upper shadow', 'No shadows', 'A large body'], 1, 'The rally was rejected.'),
      q('Why is a doji after a rally more significant?', ['Rallies need continued buying; indecision suggests buyers are fading', 'Doji only form at tops', 'Volume is higher', 'It is not'], 0, 'Lack of new buyers can end a rally.'),
      q('A rickshaw man is…', ['A long-legged doji with the body in the middle', 'A hammer', 'A marubozu', 'Three doji'], 0, 'Long shadows both sides, centred body.'),
      q('How do you judge whether a body is small enough to be a doji?', ['Fixed ₹ amount', 'Relative to recent candles and the instrument', 'Always zero', 'By volume'], 1, 'Context sets the scale.'),
    ],
  },
  {
    id: 'cs-confirmation',
    title: 'Putting it together: context, confirmation and change of polarity',
    minutes: 9,
    summary: 'Why the same pattern works in one place and fails in another, and how old support becomes new resistance.',
    terms: ['Confirmation', 'Context', 'Change of polarity', 'Support', 'Resistance'],
    sections: [
      sec('Context first',
        `A pattern's meaning depends on **where** it appears:

1. **Trend:** reversal patterns need something to reverse.
2. **Location:** at support, resistance, a prior high or low, or a window.
3. **Size:** relative to recent candles.
4. **Timeframe:** daily patterns outweigh minute patterns.

**Confirmation** means waiting for the next candle (or a close beyond a key level) to agree. It costs some of the move but removes many false signals.`,
      ),
      sec('Change of polarity',
        `When support breaks, it often becomes resistance; when resistance breaks, it often becomes support. This **change of polarity** is one of the most useful ideas to combine with candles: a bearish candle pattern right at old support that has turned into resistance is far more meaningful than the same pattern in empty space.`,
        <WesternTools />,
        ex('On the recorded day', `Switch on "Swing levels" in the chart above. On 23 Jun 2026 several early-afternoon swing lows were broken as NIFTY fell, and later bounces stalled near those same levels: old floors acting as new ceilings. Bearish patterns that formed at those levels lined up with the downtrend; bullish ones in mid-air did not last.`),
        warn('Confirmation reduces false signals but does not remove them. Every pattern trade still needs a stop.'),
      ),
    ],
    mistakes: [
      'Trading patterns without asking what trend they are reversing.',
      'Ignoring nearby support and resistance.',
      'Skipping confirmation to get a better price, then holding a failed signal.',
    ],
    takeaways: ['Trend, location, size and timeframe decide a pattern\'s weight.', 'Confirmation trades a little profit for fewer false signals.', 'Broken support becomes resistance and vice versa (change of polarity).'],
    quiz: [
      q('Change of polarity means…', ['Candles change colour', 'Broken support tends to act as resistance (and vice versa)', 'Trends never reverse', 'IV changes sign'], 1, 'Old levels switch roles.'),
      q('Which pattern location is strongest for a bearish signal?', ['Mid-range', 'At resistance or broken support', 'After a fall', 'Anywhere'], 1, 'Location adds weight.'),
      q('The cost of waiting for confirmation is…', ['Nothing', 'Part of the move', 'Higher margin', 'More patterns'], 1, 'You enter later.'),
      q('A bullish engulfing in the middle of a strong downtrend, away from support, is…', ['Strong', 'Weak without confirmation', 'Impossible', 'A guaranteed reversal'], 1, 'Context is missing.'),
    ],
  },
  {
    id: 'cs-western',
    title: 'Candles with trend lines, retracements and moving averages',
    minutes: 9,
    summary: 'Combining candle signals with classic Western tools to find the places where a pattern really matters.',
    terms: ['Trend line', 'Retracement', 'Fibonacci levels', 'Moving average', 'Support', 'Resistance'],
    sections: [
      sec('Three tools',
        `- **Trend lines** connect rising lows (uptrend) or falling highs (downtrend). A reversal candle that forms on a trend line test is stronger; a break of the line plus a reversal candle is stronger still.
- **Retracements** measure how far a pullback has gone. The 38.2%, 50% and 61.8% levels of the prior move are common turning areas; a hammer at a 50% retracement in an uptrend is a classic setup.
- **Moving averages** smooth price. A short average (such as a 9-period EMA) above a longer one (a 20-period SMA) describes an uptrend; prices often bounce off a rising average.`,
        <WesternTools />,
      ),
      sec('Combining them',
        ex('Recorded confluence', `On the 5-minute chart of 23 Jun 2026 the 9-EMA stayed below the 20-SMA for most of the afternoon: a downtrend. Bounces that reached the averages or a retracement level and printed bearish candles (for example the bearish engulfing ending 14:24) were followed by further falls. Bullish patterns that formed below falling averages mostly failed.`),
        tip('Look for confluence: a candle signal at a retracement level that also touches a moving average or trend line. The more reasons a level matters, the more weight the candle has.'),
      ),
    ],
    mistakes: [
      'Drawing trend lines through candle bodies on one chart and shadows on another; be consistent.',
      'Treating retracement levels as exact prices rather than zones.',
      'Fighting the direction of the moving averages with reversal candles that have no other support.',
    ],
    takeaways: ['Trend lines, retracements and moving averages show where candles matter.', 'Confluence of several tools at one level strengthens a candle signal.', 'Trade candles in the direction of the averages unless there is strong evidence otherwise.'],
    quiz: [
      q('A hammer at a 50% retracement of a prior rally, inside an uptrend, is…', ['Meaningless', 'A classic setup with added weight from the level', 'A sell signal', 'A gap'], 1, 'Pattern plus location.'),
      q('The 9-EMA below the 20-SMA usually describes…', ['An uptrend', 'A downtrend', 'A range', 'A gap'], 1, 'Short average below long average.'),
      q('Retracement levels are best treated as…', ['Exact prices', 'Zones', 'Guarantees', 'Irrelevant'], 1, 'Markets turn near, not exactly at, them.'),
      q('Confluence means…', ['Several tools pointing to the same level', 'Two charts', 'High volume', 'A doji'], 0, 'Agreement between tools.'),
    ],
  },
  {
    id: 'cs-oscillators',
    title: 'Candles with RSI, stochastics, MACD, volume and measured moves',
    minutes: 9,
    summary: 'Using momentum oscillators and volume to judge candle signals, and measuring targets after a breakout.',
    terms: ['RSI', 'Stochastic oscillator', 'MACD', 'Divergence', 'Volume', 'Measured move'],
    sections: [
      sec('Oscillators',
        `- **RSI** (0–100) compares recent gains with losses. Above about 70 is overbought, below about 30 oversold. A bearish candle with RSI above 70 or with **bearish divergence** (price makes a new high, RSI does not) carries more weight.
- **Stochastics** compare the close with the recent high-low range; %K crossing %D in overbought or oversold zones is a timing signal.
- **MACD** is the difference between two moving averages with a signal line; crosses and divergences describe momentum shifts.`,
        <WesternTools initialOsc="rsi" />,
      ),
      sec('Volume and measured moves',
        `**Volume** confirms candles: a breakout or reversal candle on heavy volume shows commitment. Index values have no volume of their own; for NIFTY, traders read volume from NIFTY futures or from option open interest changes.

A **measured move** sets a target after a breakout: add the height of the range (or flag pole) to the breakout level. It gives an option trader a sensible short strike for a spread.`,
        ex('Measured move to a strike', `NIFTY ranges between 23,800 and 24,000 for a day, then breaks above 24,000 with a long white candle. The measured target is 24,000 + 200 = **24,200**. A 24,000/24,200 bull call spread matches the target: full value if the measured move completes.`),
        tip('Oscillators work best for timing inside the trend you already identified, not for calling tops and bottoms on their own.'),
      ),
    ],
    mistakes: [
      'Selling every RSI reading above 70 in a strong uptrend.',
      'Using oscillator signals on their own without candle or level confirmation.',
      'Expecting index volume data: use futures volume or option OI instead.',
    ],
    takeaways: ['Oscillators add momentum context; divergences strengthen reversal candles.', 'Volume confirms commitment (use futures for NIFTY).', 'Measured moves turn breakouts into price targets and strike choices.'],
    quiz: [
      q('Bearish divergence means…', ['Price and RSI both make new highs', 'Price makes a new high but RSI does not', 'RSI is below 30', 'Volume is low'], 1, 'Momentum is not confirming price.'),
      q('Where can NIFTY traders read volume?', ['From the index itself', 'From NIFTY futures or option activity', 'From India VIX', 'Nowhere'], 1, 'The index has no traded volume.'),
      q('A range of 23,800–24,000 breaks up. The measured target is…', ['24,100', '24,200', '24,400', '23,900'], 1, 'Add the 200-point height to 24,000.'),
      q('MACD is built from…', ['Two moving averages and a signal line', 'Volume only', 'Implied volatility', 'Open interest'], 0, 'Difference of EMAs plus its own average.'),
    ],
  },
  {
    id: 'cs-options',
    title: 'Trading candles with options',
    minutes: 10,
    summary: 'Turning a candle signal into an option trade: timing the entry, choosing strike and expiry, and placing stops on the chart, not on the premium.',
    terms: ['Risk/reward', 'Stop-loss', 'Strike selection', 'Bull call spread', 'Bear call spread'],
    sections: [
      sec('From signal to structure',
        <Table head={['Signal and context', 'Option structure', 'Why']} rows={[
          ['Confirmed bullish reversal at support, IV normal', 'Bull call spread to the next resistance', 'Defined risk; short strike at the target'],
          ['Bearish reversal at resistance, IV high', 'Bear call spread above the pattern high', 'Sells rich premium; the pattern high is your stop level'],
          ['Continuation pattern in a strong trend', 'ITM call or put (high delta)', 'Behaves like the index with capped loss'],
          ['Indecision (doji) after a long move, event ahead', 'Avoid or use small defined-risk trades', 'Direction is unclear and IV may be rich'],
        ]} />,
        <StrategyBuilder compact presets={['bull-call', 'bear-call', 'long-call', 'long-put']} initial="bull-call" />,
      ),
      sec('Stops and risk/reward',
        `Place the stop on the **chart**: below the hammer's low, above the shooting star's high. Then translate it into the option's price using delta, and size the trade so that the loss at the stop fits your risk per trade. Look for a target at least 1.5–2 times the distance to the stop.`,
        ex('A hammer trade worked through', `NIFTY falls to 23,800 support on a 15-minute chart and prints a hammer with a low of 23,770; the next candle closes above the hammer at 23,830. You buy a 23,800/24,000 call spread for ₹85 with delta about 0.3. Chart stop: below 23,770, 60 points away, so the spread should lose about 60 × 0.3 ≈ ₹18. Target: 24,000 resistance, where the spread is worth roughly ₹140 before expiry. Reward ≈ ₹55 versus risk ≈ ₹18: about 3 to 1.`),
        warn('Candle patterns tell you where you are wrong more reliably than where the market is going. Use them mainly to define the stop.'),
      ),
      sec('What the recorded data says',
        <PatternStats />,
        `Measured honestly, single patterns on minute charts follow through only a little more (or less) often than a coin flip, and the sample sizes are small. Their value lies in **timing and stop placement** within a plan that has an edge from elsewhere: trend, levels, volatility.`,
      ),
    ],
    mistakes: [
      'Setting the stop on the option premium (e.g. "50% loss") instead of on the chart level that invalidates the pattern.',
      'Buying far-OTM options on a candle signal: right direction, still a loss to time decay.',
      'Ignoring IV: a perfect bullish pattern bought at high IV can still lose after an IV drop.',
    ],
    takeaways: ['Match the structure to the signal, the target and the IV level.', 'Put stops at chart levels; convert them to option prices with delta.', 'Candles are best for timing and stop placement, not prediction.'],
    quiz: [
      q('Where should a stop for a hammer-based call trade usually sit?', ['50% of premium', 'Below the hammer\'s low', 'At the strike', 'Nowhere'], 1, 'If price breaks the hammer\'s low, the pattern failed.'),
      q('A bearish reversal at resistance with high IV suggests…', ['Buying puts at any price', 'A bear call spread above the pattern high', 'A long straddle', 'A calendar'], 1, 'Sell rich premium with the pattern high as the risk line.'),
      q('Option delta 0.3, chart stop 60 points away. Expected option loss at the stop is about…', ['₹60', '₹18', '₹6', '₹180'], 1, '60 × 0.3.'),
      q('The recorded pattern statistics suggest candle patterns are best used for…', ['Predicting exact targets', 'Timing entries and placing stops', 'Replacing a trading plan', 'Choosing lot size'], 1, 'Their predictive edge alone is small.'),
    ],
  },
  {
    id: 'cs-lab',
    title: 'Pattern lab: statistics, drills and the full catalogue',
    minutes: 12,
    summary: 'Every pattern in one place, drills on real recorded NIFTY candles, and honest statistics on how often each followed through.',
    terms: ['Follow-through', 'Sample size', 'Confidence interval', 'Candlestick'],
    demo: { at: 181, label: 'Open the Demo Lab at the 14:20 hammer' },
    sections: [
      sec('Spot the pattern',
        `These charts are real NIFTY candles from the recorded days, cut so that a pattern completes on the last candle. Choose the name, then see the answer highlighted with the candles that followed.`,
        <SpotThePattern />,
      ),
      sec('Statistics, honestly',
        <PatternStats />,
        `How to read the table: a rate near 50% means no better than chance. The 95% range shows how uncertain the estimate is; with fewer than about 30 signals it is very wide. Load all recorded days for a larger sample. Even then this is weeks of data, not years.`,
        warn('A pattern that "worked 70% of the time" on twelve examples has a true rate that could easily be anywhere from about 40% to 90%. Small samples mislead.'),
      ),
      sec('The full catalogue',
        (ctx) => <PatternExplorer onJump={ctx.jumpTo} />,
      ),
    ],
    mistakes: [
      'Trusting a high follow-through rate built on a handful of examples.',
      'Practising only on textbook drawings, then failing to recognise messy real patterns.',
      'Forgetting that costs and time decay reduce the value of a small directional edge in options.',
    ],
    takeaways: ['Real patterns are messier than drawings; practise on recorded data.', 'Follow-through rates need sample sizes and confidence ranges.', 'Use candles within a plan, not as a stand-alone system.'],
    quiz: [
      q('A follow-through rate of 55% on 20 signals is…', ['Strong evidence of an edge', 'Not distinguishable from chance with that sample', 'A guarantee', 'Impossible'], 1, 'The confidence range easily includes 50%.'),
      q('Why practise on recorded charts?', ['They are prettier', 'Real patterns are irregular; drills build recognition', 'They are guaranteed to work', 'They have no noise'], 1, 'Real shapes differ from textbook ones.'),
      q('Which is part of an honest pattern statistic?', ['Only the hit rate', 'The hit rate, sample size and a confidence range', 'Only the best example', 'The pattern\'s name'], 1, 'Without sample size the rate means little.'),
      q('Even a real edge in pattern direction may not profit with options because…', ['Of time decay, spreads and costs', 'Options cannot be bought', 'Patterns change colour', 'Of lot size only'], 0, 'Small directional edges can be eaten by decay and costs.'),
    ],
  },
];
