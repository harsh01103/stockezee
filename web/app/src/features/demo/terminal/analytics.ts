/**
 * Read-only analytics for the trading terminal. Everything here is derived from the replay data and
 * the existing pricing / paper-trading functions; nothing alters how orders fill or how P&L is booked.
 */
import { bsPrice, impliedVol, intrinsicValue, type OptionKind } from '../lib/blackScholes';
import type { Position } from '../lib/paper';
import { activeUnderlying, dayData, getTimeline, ltpAt, quoteAt, RATE, spotAt, yearsLeft, type ChainRow, type Underlying } from '../lib/replay';
import { dayOi } from '../lib/timeline';

/** First recorded price of a contract in the trading day of `idx` (the reference for change %). */
export function sessionOpenLtp(strike: number, kind: OptionKind, idx: number, u: Underlying = activeUnderlying()): number | null {
  const start = getTimeline().dayStart(idx);
  for (let i = start; i <= idx; i++) {
    const v = ltpAt(i, strike, kind, u);
    if (v != null) return v;
  }
  return null;
}

/** Open interest of a contract at the first minute of the trading day of `idx`. */
export function openOi(strike: number, kind: OptionKind, idx: number, u: Underlying = activeUnderlying()): number {
  const t = getTimeline();
  const d = dayData(u, t.locate(idx).day);
  return d ? dayOi(d, t.dayStart(idx), strike, kind) : 0;
}

/** Strike at which option writers pay out the least (classic "max pain"). */
export function maxPain(chain: ChainRow[]): { strike: number; pain: { strike: number; value: number }[] } {
  // The chain is empty for a moment while a day file loads.
  if (!chain.length) return { strike: 0, pain: [] };
  const pain = chain.map(({ strike: s }) => ({
    strike: s,
    value: chain.reduce((sum, r) => sum + r.ce.oi * Math.max(0, s - r.strike) + r.pe.oi * Math.max(0, r.strike - s), 0),
  }));
  const best = pain.reduce((a, b) => (b.value < a.value ? b : a), pain[0]);
  return { strike: best.strike, pain };
}

export function pcr(chain: ChainRow[]): number | null {
  const ce = chain.reduce((a, r) => a + r.ce.oi, 0);
  const pe = chain.reduce((a, r) => a + r.pe.oi, 0);
  return ce > 0 ? pe / ce : null;
}

/** Highest-OI strikes above/below spot: commonly read as resistance (calls) and support (puts). */
export function oiLevels(chain: ChainRow[], spot: number) {
  const above = chain.filter((r) => r.strike >= spot);
  const below = chain.filter((r) => r.strike <= spot);
  const resistance = above.reduce<ChainRow | null>((a, r) => (!a || r.ce.oi > a.ce.oi ? r : a), null);
  const support = below.reduce<ChainRow | null>((a, r) => (!a || r.pe.oi > a.pe.oi ? r : a), null);
  return { resistance: resistance?.strike ?? null, support: support?.strike ?? null };
}

/** Session ATM implied volatility, used as a "VIX-like" headline number. */
export function atmIv(chain: ChainRow[]): number | null {
  const r = chain.find((x) => x.isAtm);
  if (!r) return null;
  const vals = [r.ce.iv, r.pe.iv].filter((v): v is number => v != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

/** 1-standard-deviation expected move to expiry implied by ATM IV. */
export function expectedMove(spot: number, iv: number, years: number): number {
  return spot * iv * Math.sqrt(years);
}

export interface Leg {
  strike: number;
  kind: OptionKind;
  /** Signed units: + long, − short. */
  qty: number;
  /** Entry premium per unit. */
  price: number;
  /** IV used for the "today" curve. */
  iv?: number | null;
}

export function legsFromPositions(positions: Position[], idx: number): Leg[] {
  return positions.map((p) => {
    const u = p.underlying as Underlying;
    const t = yearsLeft(idx, u);
    const spot = spotAt(idx, u);
    const l = quoteAt(idx, p.strike, p.kind, u).ltp;
    return { strike: p.strike, kind: p.kind, qty: p.qty, price: p.avgPrice, iv: l != null ? impliedVol(l, spot, p.strike, t, RATE, p.kind) : null };
  });
}

/** P&L of a set of legs at expiry, and "today" (Black-Scholes at each leg's IV, `years` before expiry). */
export function payoffCurve(legs: Leg[], from: number, to: number, step: number, years: number) {
  const out: { s: number; expiry: number; today: number }[] = [];
  for (let s = from; s <= to + 1e-9; s += step) {
    let expiry = 0;
    let today = 0;
    for (const l of legs) {
      expiry += (intrinsicValue(s, l.strike, l.kind) - l.price) * l.qty;
      const iv = l.iv ?? 0.13;
      today += (bsPrice(s, l.strike, years, RATE, iv, l.kind) - l.price) * l.qty;
    }
    out.push({ s: Math.round(s), expiry, today });
  }
  return out;
}

export function breakevens(curve: { s: number; expiry: number }[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1];
    const b = curve[i];
    if ((a.expiry <= 0 && b.expiry > 0) || (a.expiry >= 0 && b.expiry < 0)) {
      const t = a.expiry / (a.expiry - b.expiry);
      out.push(Math.round(a.s + (b.s - a.s) * t));
    }
  }
  return out;
}

export const inr = (n: number, d = 0) => `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d })}`;
export const signed = (n: number, d = 2) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}`;
export const compact = (n: number) => (n >= 1e7 ? `${(n / 1e7).toFixed(2)}Cr` : n >= 1e5 ? `${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));
export const tone = (n: number) => (n > 0 ? 'text-emerald-400' : n < 0 ? 'text-rose-400' : 'text-white/60');
