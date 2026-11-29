/** Candle helpers: aggregation + classic pattern detection used by the lessons and the replay chart. */

export interface Candle {
  /** Minute index inside the replayed session (0 = first candle). */
  i: number;
  /** "HH:MM" IST label. */
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

export type PatternKey =
  | 'doji'
  | 'hammer'
  | 'shooting_star'
  | 'bullish_engulfing'
  | 'bearish_engulfing'
  | 'marubozu_bull'
  | 'marubozu_bear';

export interface PatternHit {
  key: PatternKey;
  /** Index into the candle array passed to detectPatterns. */
  at: number;
  bias: 'bullish' | 'bearish' | 'neutral';
  title: string;
  explain: string;
}

export const PATTERN_INFO: Record<PatternKey, { title: string; bias: PatternHit['bias']; explain: string }> = {
  doji: {
    title: 'Doji',
    bias: 'neutral',
    explain: 'Open and close are almost equal: buyers and sellers fought to a draw. Often signals indecision or a pause before a move.',
  },
  hammer: {
    title: 'Hammer',
    bias: 'bullish',
    explain: 'Small body at the top, long lower wick. Sellers pushed price down but buyers rejected the lows. More meaningful after a fall.',
  },
  shooting_star: {
    title: 'Shooting star',
    bias: 'bearish',
    explain: 'Small body at the bottom, long upper wick. Buyers pushed up but sellers rejected the highs. More meaningful after a rise.',
  },
  bullish_engulfing: {
    title: 'Bullish engulfing',
    bias: 'bullish',
    explain: 'A green candle whose body fully covers the previous red body: buyers took control from sellers.',
  },
  bearish_engulfing: {
    title: 'Bearish engulfing',
    bias: 'bearish',
    explain: 'A red candle whose body fully covers the previous green body: sellers took control from buyers.',
  },
  marubozu_bull: {
    title: 'Bullish marubozu',
    bias: 'bullish',
    explain: 'A big green body with almost no wicks: buyers dominated from open to close.',
  },
  marubozu_bear: {
    title: 'Bearish marubozu',
    bias: 'bearish',
    explain: 'A big red body with almost no wicks: sellers dominated from open to close.',
  },
};

export function body(c: Candle): number {
  return Math.abs(c.close - c.open);
}
export function range(c: Candle): number {
  return c.high - c.low;
}
export function upperWick(c: Candle): number {
  return c.high - Math.max(c.open, c.close);
}
export function lowerWick(c: Candle): number {
  return Math.min(c.open, c.close) - c.low;
}
export function isBullish(c: Candle): boolean {
  return c.close > c.open;
}

/** Merge 1-minute candles into `size`-minute candles (open of first, close of last, extremes between). */
export function aggregate(candles: Candle[], size: number): Candle[] {
  if (size <= 1) return candles;
  const out: Candle[] = [];
  for (let start = 0; start < candles.length; start += size) {
    const chunk = candles.slice(start, start + size);
    out.push({
      i: chunk[0].i,
      label: chunk[0].label,
      open: chunk[0].open,
      high: Math.max(...chunk.map((c) => c.high)),
      low: Math.min(...chunk.map((c) => c.low)),
      close: chunk[chunk.length - 1].close,
    });
  }
  return out;
}

/** Classify a single candle at `idx` (uses the previous candle for engulfing patterns). */
export function classify(candles: Candle[], idx: number): PatternKey | null {
  const c = candles[idx];
  const r = range(c);
  if (!c || r <= 0) return null;
  const b = body(c);
  const prev = idx > 0 ? candles[idx - 1] : null;

  if (b / r >= 0.85) return isBullish(c) ? 'marubozu_bull' : 'marubozu_bear';

  if (prev && body(prev) > 0 && b > 0) {
    const prevTop = Math.max(prev.open, prev.close);
    const prevBot = Math.min(prev.open, prev.close);
    const top = Math.max(c.open, c.close);
    const bot = Math.min(c.open, c.close);
    if (isBullish(c) && !isBullish(prev) && top >= prevTop && bot <= prevBot && b > body(prev)) return 'bullish_engulfing';
    if (!isBullish(c) && isBullish(prev) && top >= prevTop && bot <= prevBot && b > body(prev)) return 'bearish_engulfing';
  }

  // Long single wick, small body, almost no wick on the other side.
  if (b / r <= 0.3 && lowerWick(c) / r >= 0.6 && upperWick(c) / r <= 0.15) return 'hammer';
  if (b / r <= 0.3 && upperWick(c) / r >= 0.6 && lowerWick(c) / r <= 0.15) return 'shooting_star';
  if (b / r <= 0.1) return 'doji';
  return null;
}

/**
 * Find all patterns. `minRange` filters out tiny candles that only look like patterns
 * because the market barely moved.
 */
export function detectPatterns(candles: Candle[], minRange = 0): PatternHit[] {
  const hits: PatternHit[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (range(candles[i]) < minRange) continue;
    const key = classify(candles, i);
    if (!key) continue;
    const info = PATTERN_INFO[key];
    hits.push({ key, at: i, bias: info.bias, title: info.title, explain: info.explain });
  }
  return hits;
}

/* ======================================================================== */
/* Full candlestick pattern library (Academy Part 13).                        */
/* The legacy `classify`/`detectPatterns` above stay unchanged for the        */
/* Demo Lab; `scanCandles` below adds every pattern taught in the Academy.    */
/* ======================================================================== */

export type CandleSignalId =
  | 'hammer' | 'hanging_man' | 'shooting_star' | 'inverted_hammer'
  | 'bullish_engulfing' | 'bearish_engulfing' | 'dark_cloud_cover' | 'piercing'
  | 'morning_star' | 'evening_star' | 'morning_doji_star' | 'evening_doji_star'
  | 'abandoned_baby_bull' | 'abandoned_baby_bear' | 'doji_star_bull' | 'doji_star_bear'
  | 'bullish_harami' | 'bearish_harami' | 'bullish_harami_cross' | 'bearish_harami_cross'
  | 'tweezers_top' | 'tweezers_bottom' | 'belt_hold_bull' | 'belt_hold_bear'
  | 'upside_gap_two_crows' | 'three_black_crows' | 'three_white_soldiers' | 'advance_block' | 'stalled'
  | 'counterattack_bull' | 'counterattack_bear'
  | 'three_mountains' | 'three_rivers' | 'dumpling_top' | 'fry_pan_bottom' | 'tower_top' | 'tower_bottom'
  | 'rising_window' | 'falling_window' | 'upside_gap_tasuki' | 'downside_gap_tasuki'
  | 'high_price_gapping_play' | 'low_price_gapping_play'
  | 'side_by_side_white_up' | 'side_by_side_white_down'
  | 'rising_three_methods' | 'falling_three_methods' | 'separating_lines_bull' | 'separating_lines_bear'
  | 'doji' | 'long_legged_doji' | 'gravestone_doji' | 'dragonfly_doji' | 'rickshaw_man'
  | 'tri_star_bull' | 'tri_star_bear' | 'northern_doji' | 'southern_doji';

export type SignalFamily = 'reversal' | 'continuation' | 'doji';

export interface CandlePatternDef {
  id: CandleSignalId;
  name: string;
  bias: 'bullish' | 'bearish' | 'neutral';
  family: SignalFamily;
  /** Number of candles in the pattern (multi-session patterns use their typical length). */
  bars: number;
  /** Trend the pattern needs before it to mean anything. */
  needs: 'uptrend' | 'downtrend' | 'any';
  /** One-line plain-English description (original wording). */
  summary: string;
}

const def = (id: CandleSignalId, name: string, bias: CandlePatternDef['bias'], family: SignalFamily, bars: number, needs: CandlePatternDef['needs'], summary: string): CandlePatternDef => ({ id, name, bias, family, bars, needs, summary });

export const CANDLE_PATTERNS: Record<CandleSignalId, CandlePatternDef> = {
  hammer: def('hammer', 'Hammer', 'bullish', 'reversal', 1, 'downtrend', 'After a fall, a small body near the top of the range with a long lower shadow: sellers drove price down and were pushed back.'),
  hanging_man: def('hanging_man', 'Hanging man', 'bearish', 'reversal', 1, 'uptrend', 'The hammer shape after a rise. The long lower shadow shows selling appeared; it needs a weak next candle to count.'),
  shooting_star: def('shooting_star', 'Shooting star', 'bearish', 'reversal', 1, 'uptrend', 'After a rise, a small body near the low with a long upper shadow: buyers reached higher and were rejected.'),
  inverted_hammer: def('inverted_hammer', 'Inverted hammer', 'bullish', 'reversal', 1, 'downtrend', 'The shooting-star shape after a fall. Buyers tested higher prices; it needs a strong next candle to confirm.'),
  bullish_engulfing: def('bullish_engulfing', 'Bullish engulfing', 'bullish', 'reversal', 2, 'downtrend', 'In a fall, a white body that completely covers the previous black body.'),
  bearish_engulfing: def('bearish_engulfing', 'Bearish engulfing', 'bearish', 'reversal', 2, 'uptrend', 'In a rise, a black body that completely covers the previous white body.'),
  dark_cloud_cover: def('dark_cloud_cover', 'Dark-cloud cover', 'bearish', 'reversal', 2, 'uptrend', 'A strong white candle, then a black candle that opens above its close and finishes below the middle of its body.'),
  piercing: def('piercing', 'Piercing pattern', 'bullish', 'reversal', 2, 'downtrend', 'A strong black candle, then a white candle that opens below its close and finishes above the middle of its body.'),
  morning_star: def('morning_star', 'Morning star', 'bullish', 'reversal', 3, 'downtrend', 'Long black candle, a small "star" whose body sits below it, then a white candle that closes well into the first body.'),
  evening_star: def('evening_star', 'Evening star', 'bearish', 'reversal', 3, 'uptrend', 'Long white candle, a small star whose body sits above it, then a black candle that closes well into the first body.'),
  morning_doji_star: def('morning_doji_star', 'Morning doji star', 'bullish', 'reversal', 3, 'downtrend', 'A morning star whose middle candle is a doji: indecision at the low, then buyers take over.'),
  evening_doji_star: def('evening_doji_star', 'Evening doji star', 'bearish', 'reversal', 3, 'uptrend', 'An evening star whose middle candle is a doji: indecision at the high, then sellers take over.'),
  abandoned_baby_bull: def('abandoned_baby_bull', 'Bullish abandoned baby', 'bullish', 'reversal', 3, 'downtrend', 'A morning doji star where the doji’s whole range is cut off by gaps on both sides. Rare.'),
  abandoned_baby_bear: def('abandoned_baby_bear', 'Bearish abandoned baby', 'bearish', 'reversal', 3, 'uptrend', 'An evening doji star where the doji’s whole range is cut off by gaps on both sides. Rare.'),
  doji_star_bull: def('doji_star_bull', 'Bullish doji star', 'bullish', 'reversal', 2, 'downtrend', 'A long black candle followed by a doji whose body sits below it: the fall may be losing force.'),
  doji_star_bear: def('doji_star_bear', 'Bearish doji star', 'bearish', 'reversal', 2, 'uptrend', 'A long white candle followed by a doji whose body sits above it: the rise may be losing force.'),
  bullish_harami: def('bullish_harami', 'Bullish harami', 'bullish', 'reversal', 2, 'downtrend', 'A long black body followed by a small body that fits entirely inside it: selling pressure suddenly shrinks.'),
  bearish_harami: def('bearish_harami', 'Bearish harami', 'bearish', 'reversal', 2, 'uptrend', 'A long white body followed by a small body inside it: buying pressure suddenly shrinks.'),
  bullish_harami_cross: def('bullish_harami_cross', 'Bullish harami cross', 'bullish', 'reversal', 2, 'downtrend', 'A harami whose second candle is a doji: a clearer sign that the fall has stalled.'),
  bearish_harami_cross: def('bearish_harami_cross', 'Bearish harami cross', 'bearish', 'reversal', 2, 'uptrend', 'A harami whose second candle is a doji: a clearer sign that the rise has stalled.'),
  tweezers_top: def('tweezers_top', 'Tweezers top', 'bearish', 'reversal', 2, 'uptrend', 'Two candles in a rise with matching highs: the same ceiling held twice.'),
  tweezers_bottom: def('tweezers_bottom', 'Tweezers bottom', 'bullish', 'reversal', 2, 'downtrend', 'Two candles in a fall with matching lows: the same floor held twice.'),
  belt_hold_bull: def('belt_hold_bull', 'Bullish belt-hold', 'bullish', 'reversal', 1, 'downtrend', 'In a fall, a long white candle that opens at its low and climbs all period.'),
  belt_hold_bear: def('belt_hold_bear', 'Bearish belt-hold', 'bearish', 'reversal', 1, 'uptrend', 'In a rise, a long black candle that opens at its high and slides all period.'),
  upside_gap_two_crows: def('upside_gap_two_crows', 'Upside-gap two crows', 'bearish', 'reversal', 3, 'uptrend', 'After a white candle, a small black candle opens higher, then a bigger black candle swallows it but stays above the first candle’s close.'),
  three_black_crows: def('three_black_crows', 'Three black crows', 'bearish', 'reversal', 3, 'uptrend', 'Three long black candles in a row, each closing lower and near its low.'),
  three_white_soldiers: def('three_white_soldiers', 'Three advancing white soldiers', 'bullish', 'reversal', 3, 'any', 'Three long white candles in a row, each opening inside the previous body and closing near a new high.'),
  advance_block: def('advance_block', 'Advance block', 'bearish', 'reversal', 3, 'uptrend', 'Three rising white candles whose bodies shrink and upper shadows grow: the rally is running out of breath.'),
  stalled: def('stalled', 'Stalled (deliberation)', 'bearish', 'reversal', 3, 'uptrend', 'Two strong white candles followed by a small white one at the top: buyers pause.'),
  counterattack_bull: def('counterattack_bull', 'Bullish counterattack', 'bullish', 'reversal', 2, 'downtrend', 'A long black candle, then a long white candle that opens far lower but closes right back at the previous close.'),
  counterattack_bear: def('counterattack_bear', 'Bearish counterattack', 'bearish', 'reversal', 2, 'uptrend', 'A long white candle, then a long black candle that opens far higher but closes right back at the previous close.'),
  three_mountains: def('three_mountains', 'Three mountains (triple top)', 'bearish', 'reversal', 20, 'any', 'Three separate rallies stall at about the same high. Confirmed when price closes under the dips between them.'),
  three_rivers: def('three_rivers', 'Three rivers (triple bottom)', 'bullish', 'reversal', 20, 'any', 'Three separate declines stop at about the same low. Confirmed when price closes above the bounces between them.'),
  dumpling_top: def('dumpling_top', 'Dumpling top', 'bearish', 'reversal', 10, 'any', 'A rounded, flattening top followed by a falling window (gap down).'),
  fry_pan_bottom: def('fry_pan_bottom', 'Fry-pan bottom', 'bullish', 'reversal', 10, 'any', 'A rounded, flattening bottom followed by a rising window (gap up).'),
  tower_top: def('tower_top', 'Tower top', 'bearish', 'reversal', 5, 'uptrend', 'A tall white candle, a pause of small candles at the high, then a tall black candle back down.'),
  tower_bottom: def('tower_bottom', 'Tower bottom', 'bullish', 'reversal', 5, 'downtrend', 'A tall black candle, a pause of small candles at the low, then a tall white candle back up.'),
  rising_window: def('rising_window', 'Rising window (gap up)', 'bullish', 'continuation', 2, 'any', 'The low is above the previous high. The gap often acts as support later.'),
  falling_window: def('falling_window', 'Falling window (gap down)', 'bearish', 'continuation', 2, 'any', 'The high is below the previous low. The gap often acts as resistance later.'),
  upside_gap_tasuki: def('upside_gap_tasuki', 'Upside-gap tasuki', 'bullish', 'continuation', 3, 'uptrend', 'A rising window between two white candles, then a black candle that dips into the gap without closing it.'),
  downside_gap_tasuki: def('downside_gap_tasuki', 'Downside-gap tasuki', 'bearish', 'continuation', 3, 'downtrend', 'A falling window between two black candles, then a white candle that pokes into the gap without closing it.'),
  high_price_gapping_play: def('high_price_gapping_play', 'High-price gapping play', 'bullish', 'continuation', 6, 'uptrend', 'After a rally, a tight band of small candles near the high, then a gap up out of the band.'),
  low_price_gapping_play: def('low_price_gapping_play', 'Low-price gapping play', 'bearish', 'continuation', 6, 'downtrend', 'After a fall, a tight band of small candles near the low, then a gap down out of the band.'),
  side_by_side_white_up: def('side_by_side_white_up', 'Gapping side-by-side white lines (up)', 'bullish', 'continuation', 3, 'uptrend', 'A rising window followed by two similar white candles that open at about the same level.'),
  side_by_side_white_down: def('side_by_side_white_down', 'Gapping side-by-side white lines (down)', 'bearish', 'continuation', 3, 'downtrend', 'A falling window followed by two similar white candles: weak bounces inside a downtrend.'),
  rising_three_methods: def('rising_three_methods', 'Rising three methods', 'bullish', 'continuation', 5, 'uptrend', 'A long white candle, a few small candles that drift lower inside its range, then a long white candle to a new closing high.'),
  falling_three_methods: def('falling_three_methods', 'Falling three methods', 'bearish', 'continuation', 5, 'downtrend', 'A long black candle, a few small candles that drift higher inside its range, then a long black candle to a new closing low.'),
  separating_lines_bull: def('separating_lines_bull', 'Bullish separating lines', 'bullish', 'continuation', 2, 'uptrend', 'In a rise, a black candle and then a white candle that opens at the same price and runs higher.'),
  separating_lines_bear: def('separating_lines_bear', 'Bearish separating lines', 'bearish', 'continuation', 2, 'downtrend', 'In a fall, a white candle and then a black candle that opens at the same price and runs lower.'),
  doji: def('doji', 'Doji', 'neutral', 'doji', 1, 'any', 'Open and close are (almost) the same. Neither side won the period.'),
  long_legged_doji: def('long_legged_doji', 'Long-legged doji', 'neutral', 'doji', 1, 'any', 'A doji with long shadows on both sides: a wide fight that ended level.'),
  gravestone_doji: def('gravestone_doji', 'Gravestone doji', 'bearish', 'doji', 1, 'any', 'A doji that opens and closes at the low after a long upper shadow: the rally inside the period was fully rejected.'),
  dragonfly_doji: def('dragonfly_doji', 'Dragonfly doji', 'bullish', 'doji', 1, 'any', 'A doji that opens and closes at the high after a long lower shadow: the drop inside the period was fully rejected.'),
  rickshaw_man: def('rickshaw_man', 'Rickshaw man', 'neutral', 'doji', 1, 'any', 'A long-legged doji whose tiny body sits in the middle of the range: complete balance.'),
  tri_star_bull: def('tri_star_bull', 'Bullish tri-star', 'bullish', 'doji', 3, 'downtrend', 'Three doji in a row with the middle one lowest. Very rare.'),
  tri_star_bear: def('tri_star_bear', 'Bearish tri-star', 'bearish', 'doji', 3, 'uptrend', 'Three doji in a row with the middle one highest. Very rare.'),
  northern_doji: def('northern_doji', 'Northern doji', 'bearish', 'doji', 1, 'uptrend', 'A doji after a rise. Indecision at a high matters because rallies need committed buyers.'),
  southern_doji: def('southern_doji', 'Southern doji', 'bullish', 'doji', 1, 'downtrend', 'A doji after a fall. Usually weaker than a northern doji: falls can continue on indecision.'),
};

export interface CandleSignal {
  id: CandleSignalId;
  /** Index of the first candle of the pattern. */
  start: number;
  /** Index of the candle that completes the pattern. */
  at: number;
}

export type Trend = 'up' | 'down' | 'flat';

const top = (c: Candle) => Math.max(c.open, c.close);
const bot = (c: Candle) => Math.min(c.open, c.close);
const mid = (c: Candle) => (c.open + c.close) / 2;
const white = (c: Candle) => c.close > c.open;
const black = (c: Candle) => c.close < c.open;

function meanOf(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** Average body and range of up to `n` candles before index `i` (falls back to candle i itself). */
function context(cs: Candle[], i: number, n = 10) {
  const prev = cs.slice(Math.max(0, i - n), i);
  const src = prev.length ? prev : [cs[i]];
  return { body: meanOf(src.map(body)) || 1e-9, range: meanOf(src.map(range)) || 1e-9 };
}

/**
 * Direction of the market before index `s` over `n` candles: compares the close before `s`
 * with the open `n` candles earlier, measured in average candle ranges.
 */
export function trendBefore(cs: Candle[], s: number, n = 5): Trend {
  const from = Math.max(0, s - n);
  if (s - from < 2) return 'flat';
  const seg = cs.slice(from, s);
  const change = seg[seg.length - 1].close - seg[0].open;
  const avg = meanOf(seg.map(range)) || 1e-9;
  if (change > avg) return 'up';
  if (change < -avg) return 'down';
  return 'flat';
}

const isDoji = (c: Candle) => range(c) > 0 && body(c) <= 0.1 * range(c);
const isLong = (c: Candle, ctxBody: number) => range(c) > 0 && body(c) >= 0.55 * range(c) && body(c) >= ctxBody * 0.95;
const isSmall = (c: Candle, ref: number) => body(c) <= 0.5 * ref;

function umbrella(c: Candle): boolean {
  const r = range(c);
  return r > 0 && body(c) > 0.1 * r && body(c) <= 0.35 * r && lowerWick(c) >= 2 * body(c) && lowerWick(c) >= 0.55 * r && upperWick(c) <= 0.15 * r;
}

function invertedUmbrella(c: Candle): boolean {
  const r = range(c);
  return r > 0 && body(c) > 0.1 * r && body(c) <= 0.35 * r && upperWick(c) >= 2 * body(c) && upperWick(c) >= 0.55 * r && lowerWick(c) <= 0.15 * r;
}

/** Local swing highs/lows: candle k is a pivot if it is the strict extreme of its k±w neighbourhood. */
export function pivots(cs: Candle[], w = 2): { highs: number[]; lows: number[] } {
  const highs: number[] = [];
  const lows: number[] = [];
  for (let k = w; k < cs.length - w; k++) {
    let isH = true;
    let isL = true;
    for (let j = k - w; j <= k + w; j++) {
      if (j === k) continue;
      if (cs[j].high >= cs[k].high) isH = false;
      if (cs[j].low <= cs[k].low) isL = false;
    }
    if (isH) highs.push(k);
    if (isL) lows.push(k);
  }
  return { highs, lows };
}

/** Curvature of a series: the x² coefficient of a least-squares quadratic on x ∈ [0, 1]. */
export function curvature(ys: number[]): number {
  const n = ys.length;
  if (n < 5) return 0;
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (let k = 0; k < n; k++) {
    const x = k / (n - 1);
    const y = ys[k];
    s0 += 1; s1 += x; s2 += x * x; s3 += x ** 3; s4 += x ** 4;
    t0 += y; t1 += x * y; t2 += x * x * y;
  }
  const det = (a: number[][]) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const D = det([[s0, s1, s2], [s1, s2, s3], [s2, s3, s4]]);
  if (Math.abs(D) < 1e-12) return 0;
  return det([[s0, s1, t0], [s1, s2, t1], [s2, s3, t2]]) / D;
}

export interface ScanOptions {
  /** Candles used to judge the prior trend (default 5). */
  trendLookback?: number;
  /** Ignore candles whose range is below this (filters dead, flat minutes). */
  minRange?: number;
}

/** Detects every Academy pattern. Several signals can share a candle (a doji can also be a northern doji). */
export function scanCandles(cs: Candle[], opts: ScanOptions = {}): CandleSignal[] {
  const out: CandleSignal[] = [];
  const n = opts.trendLookback ?? 5;
  const minR = opts.minRange ?? 0;
  const add = (id: CandleSignalId, start: number, at: number) => out.push({ id, start, at });

  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (range(c) <= 0 || range(c) < minR) continue;
    const cx = context(cs, i);
    const tol = 0.1 * cx.range;

    /* ---------- one candle ---------- */
    const t1 = trendBefore(cs, i, n);
    if (umbrella(c)) {
      if (t1 === 'down') add('hammer', i, i);
      if (t1 === 'up') add('hanging_man', i, i);
    }
    if (invertedUmbrella(c)) {
      if (t1 === 'up') add('shooting_star', i, i);
      if (t1 === 'down') add('inverted_hammer', i, i);
    }
    if (isDoji(c)) {
      const r = range(c);
      const longLegs = upperWick(c) >= 0.3 * r && lowerWick(c) >= 0.3 * r && r >= 1.3 * cx.range;
      if (lowerWick(c) <= 0.1 * r) add('gravestone_doji', i, i);
      else if (upperWick(c) <= 0.1 * r) add('dragonfly_doji', i, i);
      else if (longLegs && Math.abs(mid(c) - (c.high + c.low) / 2) <= 0.1 * r) add('rickshaw_man', i, i);
      else if (longLegs) add('long_legged_doji', i, i);
      else add('doji', i, i);
      if (t1 === 'up') add('northern_doji', i, i);
      if (t1 === 'down') add('southern_doji', i, i);
    }
    if (isLong(c, cx.body) && body(c) >= 0.7 * range(c)) {
      if (white(c) && c.open - c.low <= 0.05 * range(c) && t1 === 'down') add('belt_hold_bull', i, i);
      if (black(c) && c.high - c.open <= 0.05 * range(c) && t1 === 'up') add('belt_hold_bear', i, i);
    }

    /* ---------- two candles ---------- */
    if (i >= 1) {
      const p = cs[i - 1];
      const t2 = trendBefore(cs, i - 1, n);
      const pLong = isLong(p, context(cs, i - 1).body);
      if (body(p) > 0 && body(c) > body(p) && top(c) >= top(p) && bot(c) <= bot(p)) {
        if (white(c) && black(p) && t2 === 'down') add('bullish_engulfing', i - 1, i);
        if (black(c) && white(p) && t2 === 'up') add('bearish_engulfing', i - 1, i);
      }
      if (t2 === 'up' && white(p) && pLong && black(c) && c.open > p.close && c.close < mid(p) && c.close > p.open) add('dark_cloud_cover', i - 1, i);
      if (t2 === 'down' && black(p) && pLong && white(c) && c.open < p.close && c.close > mid(p) && c.close < p.open) add('piercing', i - 1, i);
      if (pLong && top(c) < top(p) && bot(c) > bot(p) && isSmall(c, body(p))) {
        const cross = isDoji(c);
        if (black(p) && t2 === 'down') add(cross ? 'bullish_harami_cross' : 'bullish_harami', i - 1, i);
        if (white(p) && t2 === 'up') add(cross ? 'bearish_harami_cross' : 'bearish_harami', i - 1, i);
      }
      if (t2 === 'up' && white(p) && Math.abs(c.high - p.high) <= tol && (black(c) || isSmall(c, body(p)))) add('tweezers_top', i - 1, i);
      if (t2 === 'down' && black(p) && Math.abs(c.low - p.low) <= tol && (white(c) || isSmall(c, body(p)))) add('tweezers_bottom', i - 1, i);
      if (pLong && isLong(c, cx.body)) {
        if (t2 === 'down' && black(p) && white(c) && c.open < p.close - 0.5 * body(p) && Math.abs(c.close - p.close) <= tol) add('counterattack_bull', i - 1, i);
        if (t2 === 'up' && white(p) && black(c) && c.open > p.close + 0.5 * body(p) && Math.abs(c.close - p.close) <= tol) add('counterattack_bear', i - 1, i);
        if (t2 === 'up' && black(p) && white(c) && Math.abs(c.open - p.open) <= tol) add('separating_lines_bull', i - 1, i);
        if (t2 === 'down' && white(p) && black(c) && Math.abs(c.open - p.open) <= tol) add('separating_lines_bear', i - 1, i);
      }
      if (pLong && isDoji(c)) {
        if (t2 === 'up' && white(p) && bot(c) > top(p)) add('doji_star_bear', i - 1, i);
        if (t2 === 'down' && black(p) && top(c) < bot(p)) add('doji_star_bull', i - 1, i);
      }
      if (c.low > p.high) add('rising_window', i - 1, i);
      if (c.high < p.low) add('falling_window', i - 1, i);
    }

    /* ---------- three candles ---------- */
    if (i >= 2) {
      const a = cs[i - 2];
      const b = cs[i - 1];
      const t3 = trendBefore(cs, i - 2, n);
      const aCtx = context(cs, i - 2).body;
      const aLong = isLong(a, aCtx);
      const bStar = isSmall(b, body(a)) || isDoji(b);
      if (aLong && bStar && t3 === 'down' && black(a) && top(b) < bot(a) && white(c) && c.close > mid(a)) {
        if (isDoji(b) && b.high < a.low && c.low > b.high) add('abandoned_baby_bull', i - 2, i);
        else add(isDoji(b) ? 'morning_doji_star' : 'morning_star', i - 2, i);
      }
      if (aLong && bStar && t3 === 'up' && white(a) && bot(b) > top(a) && black(c) && c.close < mid(a)) {
        if (isDoji(b) && b.low > a.high && c.high < b.low) add('abandoned_baby_bear', i - 2, i);
        else add(isDoji(b) ? 'evening_doji_star' : 'evening_star', i - 2, i);
      }
      if (t3 === 'up' && white(a) && aLong && black(b) && bot(b) > top(a) && black(c) && c.open > b.open && c.close < b.close && c.close > a.close) add('upside_gap_two_crows', i - 2, i);
      const three = [a, b, c];
      const long3 = three.every((x) => isLong(x, aCtx * 0.8));
      if (t3 === 'up' && long3 && three.every(black) && b.close < a.close && c.close < b.close && three.every((x) => lowerWick(x) <= 0.25 * range(x)) && b.open <= a.open && b.open >= a.close - tol && c.open <= b.open && c.open >= b.close - tol) add('three_black_crows', i - 2, i);
      const rising = three.every(white) && b.close > a.close && c.close > b.close && b.open >= a.open && b.open <= a.close + tol && c.open >= b.open && c.open <= b.close + tol;
      if (rising && t3 !== 'up' && long3 && three.every((x) => upperWick(x) <= 0.25 * range(x)) && body(c) >= 0.8 * body(b)) add('three_white_soldiers', i - 2, i);
      if (rising && t3 === 'up' && isLong(a, aCtx) && body(b) < 0.8 * body(a) && body(c) < body(b) && (upperWick(c) > upperWick(b) || upperWick(b) > upperWick(a))) add('advance_block', i - 2, i);
      if (rising && t3 === 'up' && isLong(a, aCtx) && isLong(b, aCtx * 0.8) && body(b) >= 0.8 * body(a) && body(c) <= 0.5 * body(b) && c.open >= b.close - 0.1 * body(b)) add('stalled', i - 2, i);
      if (isDoji(a) && isDoji(b) && isDoji(c)) {
        if (t3 === 'down' && top(b) < bot(a) && top(b) < bot(c)) add('tri_star_bull', i - 2, i);
        if (t3 === 'up' && bot(b) > top(a) && bot(b) > top(c)) add('tri_star_bear', i - 2, i);
      }
      if (t3 === 'up' && white(a) && white(b) && b.low > a.high && black(c) && c.open < b.close && c.open > b.open && c.close < b.low && c.close > a.high) add('upside_gap_tasuki', i - 2, i);
      if (t3 === 'down' && black(a) && black(b) && b.high < a.low && white(c) && c.open > b.close && c.open < b.open && c.close > b.high && c.close < a.low) add('downside_gap_tasuki', i - 2, i);
      const similar = white(b) && white(c) && Math.abs(c.open - b.open) <= Math.max(tol, 0.25 * body(b)) && body(c) >= 0.6 * body(b) && body(c) <= 1.6 * body(b);
      if (similar && t3 === 'up' && b.low > a.high && c.low > a.high) add('side_by_side_white_up', i - 2, i);
      if (similar && t3 === 'down' && black(a) && b.high < a.low && c.high < a.low) add('side_by_side_white_down', i - 2, i);
    }

    /* ---------- five candles (three methods) ---------- */
    if (i >= 4) {
      const a = cs[i - 4];
      const inner = cs.slice(i - 3, i);
      const t5 = trendBefore(cs, i - 4, n);
      const aLong = isLong(a, context(cs, i - 4).body);
      const contained = inner.every((x) => x.high <= a.high + tol && x.low >= a.low - tol && isSmall(x, body(a) * 1.2));
      if (aLong && contained && isLong(c, body(a) * 0.8)) {
        if (white(a) && white(c) && t5 !== 'down' && inner[2].close <= inner[0].close + tol && c.close > a.close) add('rising_three_methods', i - 4, i);
        if (black(a) && black(c) && t5 !== 'up' && inner[2].close >= inner[0].close - tol && c.close < a.close) add('falling_three_methods', i - 4, i);
      }
    }

    /* ---------- towers: long candle, 1–3 small ones, long opposite candle ---------- */
    for (let m = 1; m <= 3 && i - m - 1 >= 0; m++) {
      const a = cs[i - m - 1];
      const inner = cs.slice(i - m, i);
      if (!isLong(a, context(cs, i - m - 1).body * 1.2) || !isLong(c, body(a) * 0.7) || !inner.every((x) => isSmall(x, body(a)))) continue;
      const t = trendBefore(cs, i - m - 1, n);
      if (white(a) && black(c) && t === 'up' && inner.every((x) => x.low >= mid(a)) && c.close < mid(a)) { add('tower_top', i - m - 1, i); break; }
      if (black(a) && white(c) && t === 'down' && inner.every((x) => x.high <= mid(a)) && c.close > mid(a)) { add('tower_bottom', i - m - 1, i); break; }
    }

    /* ---------- windows after rounded tops/bottoms and after tight bands ---------- */
    if (i >= 8) {
      const p = cs[i - 1];
      const w = cs.slice(Math.max(0, i - 12), i);
      const closes = w.map((x) => x.close);
      const k = curvature(closes);
      const peakAt = closes.indexOf(Math.max(...closes));
      const troughAt = closes.indexOf(Math.min(...closes));
      const inMiddle = (j: number) => j >= w.length * 0.2 && j <= w.length * 0.8;
      if (c.high < p.low && k < 0 && inMiddle(peakAt)) add('dumpling_top', i - w.length, i);
      if (c.low > p.high && k > 0 && inMiddle(troughAt)) add('fry_pan_bottom', i - w.length, i);
      for (let m = 3; m <= 6; m++) {
        const band = cs.slice(i - m, i);
        const bandHi = Math.max(...band.map((x) => x.high));
        const bandLo = Math.min(...band.map((x) => x.low));
        const tight = bandHi - bandLo <= 1.6 * cx.range && band.every((x) => body(x) <= 0.8 * cx.body + tol);
        if (!tight) continue;
        const t = trendBefore(cs, i - m, n);
        if (t === 'up' && c.low > bandHi) { add('high_price_gapping_play', i - m, i); break; }
        if (t === 'down' && c.high < bandLo) { add('low_price_gapping_play', i - m, i); break; }
      }
    }
  }

  /* ---------- three mountains / three rivers (swing based, confirmed by a break) ---------- */
  const { highs, lows } = pivots(cs, 2);
  const avgR = meanOf(cs.map(range)) || 1e-9;
  for (let x = 0; x + 2 < highs.length; x++) {
    const [h1, , h3] = [highs[x], highs[x + 1], highs[x + 2]];
    const hs = [cs[h1].high, cs[highs[x + 1]].high, cs[h3].high];
    if (h3 - h1 > 60 || Math.max(...hs) - Math.min(...hs) > 0.6 * avgR) continue;
    const neck = Math.min(...cs.slice(h1, h3 + 1).map((k) => k.low));
    for (let j = h3 + 1; j < Math.min(cs.length, h3 + 15); j++) {
      if (cs[j].high > Math.max(...hs) + 0.3 * avgR) break;
      if (cs[j].close < neck) { add('three_mountains', h1, j); break; }
    }
  }
  for (let x = 0; x + 2 < lows.length; x++) {
    const [l1, , l3] = [lows[x], lows[x + 1], lows[x + 2]];
    const ls = [cs[l1].low, cs[lows[x + 1]].low, cs[l3].low];
    if (l3 - l1 > 60 || Math.max(...ls) - Math.min(...ls) > 0.6 * avgR) continue;
    const neck = Math.max(...cs.slice(l1, l3 + 1).map((k) => k.high));
    for (let j = l3 + 1; j < Math.min(cs.length, l3 + 15); j++) {
      if (cs[j].low < Math.min(...ls) - 0.3 * avgR) break;
      if (cs[j].close > neck) { add('three_rivers', l1, j); break; }
    }
  }

  return out.sort((p, q) => p.at - q.at || p.start - q.start);
}

export interface FollowThroughRow {
  id: CandleSignalId;
  /** Signals with enough candles after them to measure. */
  n: number;
  /** Signals followed by a move in the expected direction after `horizon` candles. */
  hits: number;
  rate: number | null;
  /** 95 % Wilson interval for the true rate: wide when n is small. */
  low: number | null;
  high: number | null;
  /** Average move in the pattern's direction (points). */
  avgMove: number | null;
}

/** 95 % Wilson score interval for a proportion. */
export function wilson(hits: number, n: number, z = 1.96): { low: number; high: number } | null {
  if (n <= 0) return null;
  const p = hits / n;
  const den = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/**
 * How often each directional pattern was followed through: the close `horizon` candles later
 * against the close of the completing candle. Neutral patterns are skipped.
 */
export function followThrough(cs: Candle[], signals: CandleSignal[], horizon: number): FollowThroughRow[] {
  const by = new Map<CandleSignalId, { n: number; hits: number; move: number }>();
  for (const s of signals) {
    const info = CANDLE_PATTERNS[s.id];
    if (info.bias === 'neutral' || s.at + horizon >= cs.length) continue;
    const dir = info.bias === 'bullish' ? 1 : -1;
    const move = (cs[s.at + horizon].close - cs[s.at].close) * dir;
    const row = by.get(s.id) ?? { n: 0, hits: 0, move: 0 };
    row.n++;
    if (move > 0) row.hits++;
    row.move += move;
    by.set(s.id, row);
  }
  return [...by.entries()]
    .map(([id, r]) => {
      const ci = wilson(r.hits, r.n);
      return { id, n: r.n, hits: r.hits, rate: r.n ? r.hits / r.n : null, low: ci?.low ?? null, high: ci?.high ?? null, avgMove: r.n ? r.move / r.n : null };
    })
    .sort((a, b) => b.n - a.n);
}
