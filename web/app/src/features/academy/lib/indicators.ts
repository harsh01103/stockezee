/** Classic Western indicators used alongside candles. Outputs align with the input (null until warm). */

export function sma(xs: number[], n: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    sum += xs[i];
    if (i >= n) sum -= xs[i - n];
    out.push(i >= n - 1 ? sum / n : null);
  }
  return out;
}

/** Exponential moving average seeded with the SMA of the first n values. */
export function ema(xs: number[], n: number): (number | null)[] {
  const out: (number | null)[] = [];
  const k = 2 / (n + 1);
  let prev: number | null = null;
  for (let i = 0; i < xs.length; i++) {
    if (i < n - 1) out.push(null);
    else if (i === n - 1) {
      prev = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
      out.push(prev);
    } else {
      prev = xs[i] * k + (prev as number) * (1 - k);
      out.push(prev);
    }
  }
  return out;
}

/** Wilder's RSI (0–100). */
export function rsi(xs: number[], n = 14): (number | null)[] {
  const out: (number | null)[] = xs.map(() => null);
  if (xs.length <= n) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = xs[i] - xs[i - 1];
    if (d > 0) gain += d;
    else loss -= d;
  }
  gain /= n;
  loss /= n;
  const val = () => (loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  out[n] = val();
  for (let i = n + 1; i < xs.length; i++) {
    const d = xs[i] - xs[i - 1];
    gain = (gain * (n - 1) + Math.max(0, d)) / n;
    loss = (loss * (n - 1) + Math.max(0, -d)) / n;
    out[i] = val();
  }
  return out;
}

/** Stochastic oscillator: %K (fast, over n candles) and %D (SMA of %K over d). */
export function stochastic(highs: number[], lows: number[], closes: number[], n = 14, d = 3): { k: (number | null)[]; d: (number | null)[] } {
  const k: (number | null)[] = closes.map((c, i) => {
    if (i < n - 1) return null;
    const hh = Math.max(...highs.slice(i - n + 1, i + 1));
    const ll = Math.min(...lows.slice(i - n + 1, i + 1));
    return hh === ll ? 50 : ((c - ll) / (hh - ll)) * 100;
  });
  const firstK = k.findIndex((x) => x != null);
  const smoothed = firstK < 0 ? [] : sma(k.slice(firstK) as number[], d);
  const dLine: (number | null)[] = k.map((_, i) => (firstK < 0 || i < firstK ? null : smoothed[i - firstK]));
  return { k, d: dLine };
}

/** MACD line (fast EMA − slow EMA), signal line (EMA of MACD) and histogram. */
export function macd(xs: number[], fast = 12, slow = 26, signal = 9) {
  const f = ema(xs, fast);
  const s = ema(xs, slow);
  const line = xs.map((_, i) => (f[i] != null && s[i] != null ? (f[i] as number) - (s[i] as number) : null));
  const first = line.findIndex((x) => x != null);
  const sig = first < 0 ? [] : ema(line.slice(first) as number[], signal);
  const sigLine = line.map((_, i) => (first < 0 || i < first ? null : sig[i - first]));
  const hist = line.map((m, i) => (m != null && sigLine[i] != null ? m - (sigLine[i] as number) : null));
  return { line, signal: sigLine, hist };
}

export const FIB_LEVELS = [0.236, 0.382, 0.5, 0.618, 0.786];

/** Retracement prices of a move from `from` to `to` (works for rallies and declines). */
export function retracements(from: number, to: number, levels = FIB_LEVELS): { level: number; price: number }[] {
  return levels.map((level) => ({ level, price: to - (to - from) * level }));
}

/** Measured move: a breakout from a range targets the range height added to the breakout level. */
export function measuredMove(rangeHigh: number, rangeLow: number, direction: 'up' | 'down'): number {
  const h = rangeHigh - rangeLow;
  return direction === 'up' ? rangeHigh + h : rangeLow - h;
}

/** Straight line through two (index, price) points, evaluated at index i. */
export function lineAt(a: { i: number; p: number }, b: { i: number; p: number }, i: number): number {
  return a.p + ((b.p - a.p) * (i - a.i)) / (b.i - a.i || 1);
}
