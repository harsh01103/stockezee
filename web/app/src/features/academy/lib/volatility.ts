/** Realised-volatility, volatility-cone and skew maths. Volatilities are annualised decimals. */

/** NSE cash session 09:15–15:30 = 375 minutes; about 250 trading days a year. */
export const TRADING_DAYS = 250;
export const MINUTES_PER_DAY = 375;
export const MINUTES_PER_YEAR = MINUTES_PER_DAY * TRADING_DAYS;

export function logReturns(closes: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) if (closes[i - 1] > 0 && closes[i] > 0) out.push(Math.log(closes[i] / closes[i - 1]));
  return out;
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
}

/** Sample standard deviation (n − 1). */
export function stdev(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Annualised close-to-close volatility of a price series sampled `periodsPerYear` times a year. */
export function realisedVol(closes: number[], periodsPerYear: number): number {
  return stdev(logReturns(closes)) * Math.sqrt(periodsPerYear);
}

/** Parkinson high-low estimator: uses each bar's range, more efficient than close-to-close. */
export function parkinsonVol(highs: number[], lows: number[], periodsPerYear: number): number {
  const n = Math.min(highs.length, lows.length);
  if (n === 0) return NaN;
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.log(highs[i] / lows[i]) ** 2;
  return Math.sqrt(s / (4 * Math.LN2 * n)) * Math.sqrt(periodsPerYear);
}

/** Realised volatility over every rolling window of `window` returns. */
export function rollingVol(closes: number[], window: number, periodsPerYear: number): number[] {
  const r = logReturns(closes);
  const out: number[] = [];
  for (let i = window; i <= r.length; i++) out.push(stdev(r.slice(i - window, i)) * Math.sqrt(periodsPerYear));
  return out;
}

/** Linear-interpolated percentile, q in [0, 1]. */
export function percentile(xs: number[], q: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

export interface ConeRow {
  window: number;
  min: number;
  p25: number;
  median: number;
  p75: number;
  max: number;
  latest: number;
  /** Number of (overlapping) windows the statistics are based on. */
  samples: number;
}

/** Volatility cone: the spread of realised vol measured over windows of different lengths. */
export function volCone(closes: number[], windows: number[], periodsPerYear: number): ConeRow[] {
  return windows
    .map((w) => {
      const v = rollingVol(closes, w, periodsPerYear).filter(Number.isFinite);
      if (!v.length) return null;
      return { window: w, min: Math.min(...v), p25: percentile(v, 0.25), median: percentile(v, 0.5), p75: percentile(v, 0.75), max: Math.max(...v), latest: v[v.length - 1], samples: v.length };
    })
    .filter((x): x is ConeRow => x != null);
}

export function linearRegression(xs: number[], ys: number[]): { slope: number; intercept: number; r2: number } {
  const n = Math.min(xs.length, ys.length);
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  return { slope, intercept: my - slope * mx, r2: sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : 0 };
}

export interface SkewPoint {
  strike: number;
  iv: number;
  /** ln(K / F): negative for lower strikes. */
  logMoneyness: number;
}

export interface SkewSummary {
  points: SkewPoint[];
  atmIv: number;
  /** IV change per 1 % move in strike (vol points); negative = classic equity skew. */
  slopePerPct: number;
  /** Lowest-strike IV minus highest-strike IV in the sample (vol points). */
  wingSpread: number;
}

/**
 * Summarises an IV smile. Use out-of-the-money options on each side (puts below the forward,
 * calls above), which is how desks build a single smile.
 */
export function skewSummary(points: { strike: number; iv: number | null }[], forward: number): SkewSummary | null {
  const pts = points.filter((p): p is { strike: number; iv: number } => p.iv != null && Number.isFinite(p.iv) && p.iv > 0).map((p) => ({ strike: p.strike, iv: p.iv, logMoneyness: Math.log(p.strike / forward) }));
  if (pts.length < 3) return null;
  pts.sort((a, b) => a.strike - b.strike);
  const atm = pts.reduce((b, p) => (Math.abs(p.logMoneyness) < Math.abs(b.logMoneyness) ? p : b), pts[0]);
  const { slope } = linearRegression(pts.map((p) => p.logMoneyness * 100), pts.map((p) => p.iv * 100));
  return { points: pts, atmIv: atm.iv, slopePerPct: slope, wingSpread: (pts[0].iv - pts[pts.length - 1].iv) * 100 };
}

/** Expected one-standard-deviation move for `days` calendar days at annual vol `iv`. */
export function expectedMove(spot: number, iv: number, days: number): number {
  return spot * iv * Math.sqrt(days / 365);
}

/** India VIX is quoted as an annualised percentage: daily move ≈ VIX / √365 (calendar-day convention). */
export function vixToDailyMovePct(vix: number): number {
  return vix / Math.sqrt(365);
}
