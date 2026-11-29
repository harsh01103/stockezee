/** Scenario grid: P&L of a multi-leg position across index level × implied volatility × days passed. */
import { pnlAt, type StratLeg } from './strategy';

export interface ScenarioInput {
  legs: StratLeg[];
  baseIv: number;
  /** Index levels (rows). */
  spots: number[];
  /** Absolute IV shifts in vol points, e.g. [-5, 0, 5] (columns, one table per value). */
  ivShifts: number[];
  /** Days passed (columns). */
  days: number[];
}

export interface ScenarioCell {
  spot: number;
  ivShift: number;
  day: number;
  pnl: number;
}

export function scenarioGrid(i: ScenarioInput): ScenarioCell[] {
  const out: ScenarioCell[] = [];
  for (const shift of i.ivShifts) {
    const iv = Math.max(0.01, i.baseIv + shift / 100);
    for (const spot of i.spots) for (const day of i.days) out.push({ spot, ivShift: shift, day, pnl: pnlAt(i.legs, spot, iv, day) });
  }
  return out;
}

/** Evenly spaced index levels around `spot`, ±`pct` (decimal), `n` levels, rounded to `step`. */
export function spotLadder(spot: number, pct: number, n: number, step = 50): number[] {
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const s = spot * (1 - pct + (2 * pct * k) / Math.max(1, n - 1));
    out.push(Math.round(s / step) * step);
  }
  return [...new Set(out)];
}

/** Worst and best cell of a grid. */
export function extremes(cells: ScenarioCell[]): { worst: ScenarioCell; best: ScenarioCell } {
  let worst = cells[0];
  let best = cells[0];
  for (const c of cells) {
    if (c.pnl < worst.pnl) worst = c;
    if (c.pnl > best.pnl) best = c;
  }
  return { worst, best };
}
