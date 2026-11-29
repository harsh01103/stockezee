/**
 * Recorded market data for the Academy's tools.
 *
 * - The bundled day (NIFTY, 23 Jun 2026) is always available, synchronously. Its index candles
 *   were rebuilt from put-call parity, because that capture stored option ticks only.
 * - When the Demo Lab exporter has produced `public/demo-data/manifest.json`, more days can be
 *   fetched on demand. Those files carry real index ticks plus option bid/ask.
 *
 * This module only parses; fetching lives in `widgets/useRecorded.ts`.
 */
import bundled from '@/features/demo/data/nifty-2026-06-23.json';
import { impliedVol, type OptionKind } from '@/features/demo/lib/blackScholes';
import type { Candle } from '@/features/demo/lib/candles';

type Grid = (number | null)[][];

/** The subset of a day file the Academy reads (both the bundled format and exporter v2). */
export interface DayFile {
  v?: number;
  meta: { date: string; weekday?: string; underlying: string; expiry: string; expiryClose?: string; lotSize: number; rate: number; source?: string; tick?: number };
  strikes: number[];
  times: string[];
  /** Minute indices whose index candle was carried forward (no index tick that minute). */
  filled?: number[];
  spot: { o: number[]; h: number[]; l: number[]; c: number[] };
  ce: Grid;
  pe: Grid;
  /** Bid and ask as tick offsets from the last price (exporter v2). */
  ceB?: Grid;
  ceA?: Grid;
  peB?: Grid;
  peA?: Grid;
}

export interface Quote {
  ltp: number | null;
  bid: number | null;
  ask: number | null;
}

export interface RecordedDay {
  date: string;
  weekday: string;
  underlying: string;
  expiry: string;
  expiryMs: number;
  lotSize: number;
  rate: number;
  strikes: number[];
  times: string[];
  candles: Candle[];
  /** True when the file includes best bid/ask for options. */
  hasBook: boolean;
  /** True when the index candles were reconstructed from parity rather than recorded. */
  parityIndex: boolean;
  file: DayFile;
}

const istMs = (date: string, hm: string) => Date.parse(`${date}T${hm}:00+05:30`);

export function parseDay(f: DayFile): RecordedDay {
  const candles: Candle[] = f.times.map((label, i) => ({ i, label, open: f.spot.o[i], high: f.spot.h[i], low: f.spot.l[i], close: f.spot.c[i] }));
  const filled = new Set(f.filled ?? []);
  const expiryMs = f.meta.expiryClose ? Date.parse(f.meta.expiryClose) : istMs(f.meta.expiry, '15:30');
  return {
    date: f.meta.date,
    weekday: f.meta.weekday ?? new Date(`${f.meta.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }),
    underlying: f.meta.underlying,
    expiry: f.meta.expiry,
    expiryMs,
    lotSize: f.meta.lotSize,
    rate: f.meta.rate,
    strikes: f.strikes,
    times: f.times,
    // Carried-forward minutes are dropped: their zero returns would understate volatility and fake patterns.
    candles: candles.filter((c) => !filled.has(c.i) && [c.open, c.high, c.low, c.close].every((x) => Number.isFinite(x) && x > 0)),
    hasBook: Array.isArray(f.ceB) && Array.isArray(f.ceA),
    parityIndex: f.v == null,
    file: f,
  };
}

export const BUNDLED_DAY: RecordedDay = parseDay(bundled as unknown as DayFile);

const clampIdx = (d: RecordedDay, i: number) => Math.min(Math.max(0, i), d.times.length - 1);

/** Years from minute `i` to expiry. */
export function yearsLeftAt(d: RecordedDay, i: number): number {
  const ms = istMs(d.date, d.times[clampIdx(d, i)]);
  return Math.max(0, (d.expiryMs - ms) / (365 * 24 * 3600 * 1000));
}

export function quoteAt(d: RecordedDay, i: number, strike: number, kind: OptionKind): Quote {
  const col = d.strikes.indexOf(strike);
  if (col < 0) return { ltp: null, bid: null, ask: null };
  const k = clampIdx(d, i);
  const f = d.file;
  const pick = (g?: Grid) => (g && g[k] ? (g[k][col] ?? null) : null);
  const ltp = pick(kind === 'CE' ? f.ce : f.pe);
  if (ltp == null) return { ltp: null, bid: null, ask: null };
  // Exporter v2 stores bid/ask as tick offsets from the last price: bid = ltp − B·tick, ask = ltp + A·tick.
  const tick = f.meta.tick ?? 0.05;
  const b = pick(kind === 'CE' ? f.ceB : f.peB);
  const a = pick(kind === 'CE' ? f.ceA : f.peA);
  const bid = b == null ? null : Math.round((ltp - b * tick) * 100) / 100;
  const ask = a == null ? null : Math.round((ltp + a * tick) * 100) / 100;
  return { ltp, bid: bid != null && bid > 0 ? bid : null, ask: ask != null && ask > 0 ? ask : null };
}

export function spotAt(d: RecordedDay, i: number): number {
  return d.file.spot.c[clampIdx(d, i)];
}

export interface ChainPoint {
  strike: number;
  ce: Quote;
  pe: Quote;
  ceIv: number | null;
  peIv: number | null;
}

/** The chain at minute `i` with implied volatilities from last traded prices. */
export function chainAt(d: RecordedDay, i: number): ChainPoint[] {
  const s = spotAt(d, i);
  const t = yearsLeftAt(d, i);
  return d.strikes.map((strike) => {
    const ce = quoteAt(d, i, strike, 'CE');
    const pe = quoteAt(d, i, strike, 'PE');
    return {
      strike,
      ce,
      pe,
      ceIv: ce.ltp != null && t > 0 ? impliedVol(ce.ltp, s, strike, t, d.rate, 'CE') : null,
      peIv: pe.ltp != null && t > 0 ? impliedVol(pe.ltp, s, strike, t, d.rate, 'PE') : null,
    };
  });
}

/** Minute index whose label is closest to "HH:MM". */
export function indexAtTime(d: RecordedDay, hm: string): number {
  const toMin = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  const target = toMin(hm);
  let best = 0;
  d.times.forEach((t, k) => {
    if (Math.abs(toMin(t) - target) < Math.abs(toMin(d.times[best]) - target)) best = k;
  });
  return best;
}

/** Manifest written by the Demo Lab exporter (only the fields the Academy needs). */
export interface DemoManifest {
  version: number;
  days: { date: string; weekday: string; minutes: number; underlyings: string[]; NIFTY?: { bytes: number }; BANKNIFTY?: { bytes: number } }[];
}

export function isManifest(x: unknown): x is DemoManifest {
  const m = x as DemoManifest;
  return !!m && typeof m === 'object' && Array.isArray(m.days) && m.days.every((d) => typeof d.date === 'string' && Array.isArray(d.underlyings));
}

export function isDayFile(x: unknown): x is DayFile {
  const f = x as DayFile;
  return !!f && typeof f === 'object' && !!f.meta && Array.isArray(f.times) && !!f.spot && Array.isArray(f.spot.c) && Array.isArray(f.strikes) && Array.isArray(f.ce) && Array.isArray(f.pe);
}

/** Bytes needed to fetch every day of one underlying, from the manifest. */
export function manifestBytes(m: DemoManifest, und: 'NIFTY' | 'BANKNIFTY'): number {
  return m.days.reduce((a, d) => a + (d[und]?.bytes ?? 0), 0);
}
