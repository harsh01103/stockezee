/** Seeded Monte Carlo simulation of index paths (geometric Brownian motion) and strategy outcomes. */
import { percentile } from './volatility';

/** Small, fast, seedable PRNG (mulberry32): the same seed always gives the same paths. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal draw (Box–Muller). */
export function gaussian(rng: () => number): number {
  let u = 0;
  while (u <= 1e-12) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export interface PathInput {
  spot: number;
  /** Annual drift (decimal). Use 0 or the risk-free rate for a neutral view. */
  drift: number;
  /** Annual volatility (decimal). */
  sigma: number;
  /** Calendar days simulated. */
  days: number;
  /** Steps per day (1 = daily closes). */
  stepsPerDay?: number;
  paths: number;
  seed?: number;
  /** Optional fat tails: probability per step of a jump, and jump size sd (decimal). */
  jumpProb?: number;
  jumpSd?: number;
}

/** Returns `paths` arrays, each starting at spot with days × stepsPerDay further points. */
export function simulatePaths(i: PathInput): number[][] {
  const rng = mulberry32(i.seed ?? 42);
  const spd = Math.max(1, i.stepsPerDay ?? 1);
  const n = Math.max(1, Math.round(i.days * spd));
  const dt = i.days / 365 / n;
  const drift = (i.drift - 0.5 * i.sigma * i.sigma) * dt;
  const vol = i.sigma * Math.sqrt(dt);
  const out: number[][] = [];
  for (let p = 0; p < i.paths; p++) {
    const path = [i.spot];
    let s = i.spot;
    for (let k = 0; k < n; k++) {
      let shock = drift + vol * gaussian(rng);
      if (i.jumpProb && rng() < i.jumpProb) shock += gaussian(rng) * (i.jumpSd ?? 0.02);
      s *= Math.exp(shock);
      path.push(s);
    }
    out.push(path);
  }
  return out;
}

export interface Distribution {
  mean: number;
  sd: number;
  p5: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
  /** Share of outcomes above zero. */
  positive: number;
}

export function describe(xs: number[]): Distribution {
  const n = xs.length;
  const m = xs.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, n - 1));
  return { mean: m, sd, p5: percentile(xs, 0.05), p25: percentile(xs, 0.25), p50: percentile(xs, 0.5), p75: percentile(xs, 0.75), p95: percentile(xs, 0.95), positive: xs.filter((x) => x > 0).length / n };
}

/** Probability that any path touches `level` (above spot: high touch; below: low touch). */
export function touchProbability(paths: number[][], level: number): number {
  if (!paths.length) return 0;
  const up = level >= paths[0][0];
  return paths.filter((p) => p.some((s) => (up ? s >= level : s <= level))).length / paths.length;
}

/** Histogram with `bins` equal-width buckets. */
export function histogram(xs: number[], bins: number): { from: number; to: number; count: number }[] {
  if (!xs.length) return [];
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const w = (hi - lo) / bins || 1;
  const out = Array.from({ length: bins }, (_, k) => ({ from: lo + k * w, to: lo + (k + 1) * w, count: 0 }));
  for (const x of xs) out[Math.min(bins - 1, Math.floor((x - lo) / w))].count++;
  return out;
}
