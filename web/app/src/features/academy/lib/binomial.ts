/**
 * Cox-Ross-Rubinstein binomial option pricing.
 *
 * The tree is built forward (prices) and valued backward (option values). With `american`
 * style, every node compares "hold" with "exercise now" and keeps the larger, flagging the
 * nodes where early exercise is optimal. All NSE options are European, but the American
 * case is what explains early exercise, dividends and conversions in the lessons.
 */
import type { OptionKind } from '@/features/demo/lib/blackScholes';

export interface BinomialInput {
  spot: number;
  strike: number;
  /** Time to expiry in years. */
  years: number;
  /** Continuously compounded risk-free rate (0.065 = 6.5 %). */
  rate: number;
  sigma: number;
  steps: number;
  kind: OptionKind;
  style?: 'european' | 'american';
  /** Continuous dividend yield (decimal). */
  dividendYield?: number;
}

export interface TreeNode {
  step: number;
  /** Number of up-moves to reach this node. */
  ups: number;
  spot: number;
  value: number;
  intrinsic: number;
  /** True when exercising here is worth more than holding (American only). */
  exercise: boolean;
}

export interface BinomialResult {
  price: number;
  u: number;
  d: number;
  /** Risk-neutral probability of an up-move. */
  p: number;
  dt: number;
  /** nodes[step][ups]. Only kept when steps ≤ keepNodesUpTo (default 12) to stay light. */
  nodes: TreeNode[][];
  /** Earliest step at which early exercise is optimal anywhere in the tree (American only). */
  firstExerciseStep: number | null;
}

const payoff = (s: number, k: number, kind: OptionKind) => (kind === 'CE' ? Math.max(0, s - k) : Math.max(0, k - s));

export function binomialPrice(input: BinomialInput, keepNodesUpTo = 12): BinomialResult {
  const { spot, strike, years, rate, sigma, kind } = input;
  const steps = Math.max(1, Math.round(input.steps));
  const q = input.dividendYield ?? 0;
  const american = input.style === 'american';
  if (years <= 0 || sigma <= 0) {
    const v = payoff(spot, strike, kind);
    return { price: v, u: 1, d: 1, p: 0.5, dt: 0, nodes: [[{ step: 0, ups: 0, spot, value: v, intrinsic: v, exercise: false }]], firstExerciseStep: null };
  }
  const dt = years / steps;
  const u = Math.exp(sigma * Math.sqrt(dt));
  const d = 1 / u;
  const growth = Math.exp((rate - q) * dt);
  const p = (growth - d) / (u - d);
  const disc = Math.exp(-rate * dt);
  const keep = steps <= keepNodesUpTo;

  let values: number[] = [];
  const levels: TreeNode[][] = [];
  for (let j = 0; j <= steps; j++) {
    const s = spot * u ** j * d ** (steps - j);
    values.push(payoff(s, strike, kind));
  }
  if (keep) levels[steps] = values.map((v, j) => ({ step: steps, ups: j, spot: spot * u ** j * d ** (steps - j), value: v, intrinsic: v, exercise: false }));

  let firstExerciseStep: number | null = null;
  for (let i = steps - 1; i >= 0; i--) {
    const next: number[] = [];
    const row: TreeNode[] = [];
    for (let j = 0; j <= i; j++) {
      const s = spot * u ** j * d ** (i - j);
      const hold = disc * (p * values[j + 1] + (1 - p) * values[j]);
      const intr = payoff(s, strike, kind);
      const ex = american && intr > hold + 1e-9;
      const v = ex ? intr : hold;
      if (ex) firstExerciseStep = i;
      next.push(v);
      if (keep) row.push({ step: i, ups: j, spot: s, value: v, intrinsic: intr, exercise: ex });
    }
    values = next;
    if (keep) levels[i] = row;
  }
  return { price: values[0], u, d, p, dt, nodes: keep ? levels : [], firstExerciseStep };
}

/** Early-exercise premium: American value minus European value (≥ 0). */
export function earlyExercisePremium(input: Omit<BinomialInput, 'style'>): number {
  const am = binomialPrice({ ...input, style: 'american' }, 0).price;
  const eu = binomialPrice({ ...input, style: 'european' }, 0).price;
  return Math.max(0, am - eu);
}
