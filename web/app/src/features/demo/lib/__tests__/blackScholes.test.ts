import { describe, expect, it } from 'vitest';
import { bsGreeks, bsPrice, impliedVol, intrinsicValue, normCdf, payoffAtExpiry } from '../blackScholes';

// Textbook reference: S=K=100, T=1y, r=5 %, sigma=20 %
const S = 100, K = 100, T = 1, R = 0.05, SIG = 0.2;

describe('normCdf', () => {
  it('matches known values', () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 6);
    expect(normCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normCdf(-1)).toBeCloseTo(0.158655, 5);
  });
});

describe('bsPrice', () => {
  it('prices the reference call and put', () => {
    expect(bsPrice(S, K, T, R, SIG, 'CE')).toBeCloseTo(10.4506, 3);
    expect(bsPrice(S, K, T, R, SIG, 'PE')).toBeCloseTo(5.5735, 3);
  });
  it('satisfies put-call parity: C - P = S - K e^{-rT}', () => {
    for (const k of [80, 100, 120]) {
      const c = bsPrice(S, k, 0.5, R, 0.3, 'CE');
      const p = bsPrice(S, k, 0.5, R, 0.3, 'PE');
      expect(c - p).toBeCloseTo(S - k * Math.exp(-R * 0.5), 6);
    }
  });
  it('collapses to intrinsic value at expiry', () => {
    expect(bsPrice(110, 100, 0, R, SIG, 'CE')).toBe(10);
    expect(bsPrice(90, 100, 0, R, SIG, 'CE')).toBe(0);
    expect(bsPrice(90, 100, 0, R, SIG, 'PE')).toBe(10);
  });
  it('is increasing in volatility', () => {
    expect(bsPrice(S, K, T, R, 0.3, 'CE')).toBeGreaterThan(bsPrice(S, K, T, R, 0.2, 'CE'));
  });
});

describe('bsGreeks', () => {
  const call = bsGreeks(S, K, T, R, SIG, 'CE');
  const put = bsGreeks(S, K, T, R, SIG, 'PE');
  it('matches reference delta / gamma / vega', () => {
    expect(call.delta).toBeCloseTo(0.6368, 3);
    expect(put.delta).toBeCloseTo(-0.3632, 3);
    expect(call.gamma).toBeCloseTo(0.018762, 5);
    expect(call.vega).toBeCloseTo(0.37524, 4); // per 1 vol point
  });
  it('call delta minus put delta equals 1', () => {
    expect(call.delta - put.delta).toBeCloseTo(1, 9);
  });
  it('gamma and vega are identical for calls and puts', () => {
    expect(put.gamma).toBeCloseTo(call.gamma, 12);
    expect(put.vega).toBeCloseTo(call.vega, 12);
  });
  it('theta is per day and negative for a long ATM call', () => {
    expect(call.theta).toBeCloseTo(-0.01757, 4);
    expect(call.theta).toBeLessThan(0);
  });
  it('delta approximates the price change for a small spot move', () => {
    const bump = bsPrice(S + 0.01, K, T, R, SIG, 'CE') - bsPrice(S, K, T, R, SIG, 'CE');
    expect(bump / 0.01).toBeCloseTo(call.delta, 3);
  });
  it('is flat beyond expiry', () => {
    expect(bsGreeks(110, 100, 0, R, SIG, 'CE')).toEqual({ delta: 1, gamma: 0, vega: 0, theta: 0 });
    expect(bsGreeks(90, 100, 0, R, SIG, 'CE').delta).toBe(0);
  });
});

describe('impliedVol', () => {
  it('round-trips the volatility used to price an option', () => {
    for (const sigma of [0.1, 0.2, 0.45, 0.9]) {
      for (const kind of ['CE', 'PE'] as const) {
        const price = bsPrice(24000, 24200, 7 / 365, 0.065, sigma, kind);
        expect(impliedVol(price, 24000, 24200, 7 / 365, 0.065, kind)).toBeCloseTo(sigma, 3);
      }
    }
  });
  it('returns null when the price is not above intrinsic value', () => {
    expect(impliedVol(5, 24000, 23900, 7 / 365, 0.065, 'CE')).toBeNull();
    expect(impliedVol(0, 24000, 24100, 7 / 365, 0.065, 'CE')).toBeNull();
    expect(impliedVol(10, 24000, 24100, 0, 0.065, 'CE')).toBeNull();
  });
});

describe('payoff helpers', () => {
  it('intrinsic value', () => {
    expect(intrinsicValue(24100, 24000, 'CE')).toBe(100);
    expect(intrinsicValue(24100, 24000, 'PE')).toBe(0);
  });
  it('long call payoff: loss capped at premium, breakeven at strike + premium', () => {
    expect(payoffAtExpiry(23000, 24000, 80, 'CE', 'BUY')).toBe(-80);
    expect(payoffAtExpiry(24080, 24000, 80, 'CE', 'BUY')).toBe(0);
    expect(payoffAtExpiry(24200, 24000, 80, 'CE', 'BUY')).toBe(120);
  });
  it('short call is the mirror image of the long call', () => {
    for (const s of [23000, 24080, 25000]) {
      expect(payoffAtExpiry(s, 24000, 80, 'CE', 'SELL')).toBeCloseTo(-payoffAtExpiry(s, 24000, 80, 'CE', 'BUY'), 9);
    }
  });
});
