import { describe, expect, it } from 'vitest';
import { describe as stats, histogram, mulberry32, simulatePaths, touchProbability } from '../montecarlo';
import { normCdf } from '@/features/demo/lib/blackScholes';

describe('Monte Carlo', () => {
  it('the PRNG is deterministic per seed and in [0, 1)', () => {
    const a = mulberry32(1);
    const b = mulberry32(1);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
  });
  it('terminal prices match the lognormal mean and tail probability', () => {
    const paths = simulatePaths({ spot: 24000, drift: 0, sigma: 0.15, days: 30, paths: 4000, seed: 11 });
    expect(paths[0]).toHaveLength(31);
    const terminal = paths.map((p) => p[p.length - 1]);
    const d = stats(terminal);
    expect(Math.abs(d.mean - 24000) / 24000).toBeLessThan(0.005);
    const t = 30 / 365;
    const prob = terminal.filter((s) => s > 24500).length / terminal.length;
    const analytic = 1 - normCdf((Math.log(24500 / 24000) + 0.5 * 0.15 ** 2 * t) / (0.15 * Math.sqrt(t)));
    expect(Math.abs(prob - analytic)).toBeLessThan(0.025);
  });
  it('touch probability is about twice the finish probability (reflection principle)', () => {
    const paths = simulatePaths({ spot: 100, drift: 0, sigma: 0.2, days: 60, stepsPerDay: 4, paths: 3000, seed: 5 });
    const touch = touchProbability(paths, 105);
    const finish = paths.filter((p) => p[p.length - 1] >= 105).length / paths.length;
    expect(touch / finish).toBeGreaterThan(1.6);
    expect(touch / finish).toBeLessThan(2.3);
    expect(touchProbability(paths, 95)).toBeGreaterThan(0);
  });
  it('describe and histogram', () => {
    const d = stats([-2, -1, 0, 1, 2]);
    expect(d.mean).toBe(0);
    expect(d.positive).toBe(0.4);
    const h = histogram([0, 1, 2, 3, 4], 2);
    expect(h.reduce((a, b) => a + b.count, 0)).toBe(5);
  });
  it('jumps fatten the tails', () => {
    const plain = simulatePaths({ spot: 100, drift: 0, sigma: 0.15, days: 20, paths: 2000, seed: 9 }).map((p) => p[p.length - 1]);
    const jumpy = simulatePaths({ spot: 100, drift: 0, sigma: 0.15, days: 20, paths: 2000, seed: 9, jumpProb: 0.05, jumpSd: 0.04 }).map((p) => p[p.length - 1]);
    expect(stats(jumpy).sd).toBeGreaterThan(stats(plain).sd);
  });
});
