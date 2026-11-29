/**
 * Continuous multi-day replay timeline. Pure data logic: no fetch, no React, so it is easy to test.
 *
 * Every recorded trading day in `public/demo-data/manifest.json` contributes `minutes` 1-minute slots.
 * Slots are laid end to end, so one global index `g` walks through the whole recorded period:
 *
 *     g = offsets[day] + minute
 *
 * Both indices (NIFTY and BANKNIFTY) of a day share the same minute grid, so switching index keeps
 * the clock where it is. Day files (`<UNDERLYING>/<date>.json`, written by
 * `OPTIONS/tools/export_demo_days.py`) are decoded into {@link DayData} with candle indices already
 * expressed as global indices.
 */
import type { OptionKind } from './blackScholes';
import type { Candle } from './candles';

export const UNDERLYINGS = ['NIFTY', 'BANKNIFTY'] as const;
export type Underlying = (typeof UNDERLYINGS)[number];

export const UNDERLYING_LABEL: Record<Underlying, string> = { NIFTY: 'NIFTY 50', BANKNIFTY: 'NIFTY BANK' };

/** Per-index facts for one day, as listed in the manifest. */
export interface ManifestIndexDay {
  expiry: string;
  coverage: number;
  open: number;
  high: number;
  low: number;
  close: number;
  strikes: number;
  bytes: number;
}

export interface ManifestDay {
  date: string;
  weekday: string;
  files?: number;
  /** First minute of the day's grid, HH:MM IST. */
  first: string;
  last: string;
  minutes: number;
  underlyings: Underlying[];
  notes?: string[];
  NIFTY?: ManifestIndexDay;
  BANKNIFTY?: ManifestIndexDay;
}

export interface Manifest {
  version: number;
  generatedAt?: string;
  source: string;
  rate: number;
  underlyings: Record<Underlying, { lotSize: number; strikeStep: number }>;
  days: ManifestDay[];
  skipped?: { date: string; files?: number; reason: string }[];
  totalBytes?: number;
}

/** Raw day file. `v: 2` is the exporter format; `v` absent is the older single bundled day. */
export interface RawDayFile {
  v?: number;
  meta: {
    date: string;
    weekday: string;
    underlying: string;
    expiry: string;
    expiryClose: string;
    lotSize: number;
    rate: number;
    source: string;
    strikeStep?: number;
    tick?: number;
    coverage?: number;
  };
  strikes: number[];
  times: string[];
  filled?: number[];
  spot: { o: number[]; h: number[]; l: number[]; c: number[] };
  ce: (number | null)[][];
  pe: (number | null)[][];
  ceB?: (number | null)[][];
  ceA?: (number | null)[][];
  peB?: (number | null)[][];
  peA?: (number | null)[][];
  oiCe: number[][];
  oiPe: number[][];
}

/** A decoded day for one index. Candle `i` values are global indices. */
export interface DayData {
  underlying: Underlying;
  dayIndex: number;
  date: string;
  start: number;
  length: number;
  meta: RawDayFile['meta'];
  strikes: number[];
  candles: Candle[];
  /** Global indices whose index candle was carried forward (no index tick that minute). */
  filled: Set<number>;
  expiryMs: number;
  raw: RawDayFile;
}

export interface Quote {
  ltp: number | null;
  bid: number | null;
  ask: number | null;
}

const IST = '+05:30';
const MINUTE_MS = 60_000;

export function hhmmToMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToHhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Epoch ms of `HH:MM` IST on `date`. */
export function istMs(date: string, hm: string): number {
  return Date.parse(`${date}T${hm}:00${IST}`);
}

export function expiryCloseMs(expiry: string): number {
  return istMs(expiry, '15:30');
}

const DAY_MS = 86_400_000;
const dateMs = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** Short human date: "Tue 07 Jul". */
export function shortDate(date: string, weekday?: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const wd = (weekday ?? d.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })).slice(0, 3);
  return `${wd} ${String(d.getUTCDate()).padStart(2, '0')} ${d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`;
}

export interface Located {
  day: number;
  minute: number;
}

export class Timeline {
  readonly manifest: Manifest;
  readonly days: ManifestDay[];
  /** Global index of each day's first minute. */
  readonly offsets: number[];
  readonly length: number;
  private readonly firstMin: number[];

  constructor(manifest: Manifest) {
    this.manifest = manifest;
    // A day joins the shared timeline only when both indices were recorded, so switching index never
    // lands on a missing day.
    this.days = manifest.days
      .filter((d) => d.minutes > 0 && UNDERLYINGS.every((u) => d.underlyings.includes(u) && d[u]))
      .sort((a, b) => a.date.localeCompare(b.date));
    const offsets: number[] = [];
    let total = 0;
    for (const d of this.days) {
      offsets.push(total);
      total += d.minutes;
    }
    this.offsets = offsets;
    this.length = total;
    this.firstMin = this.days.map((d) => hhmmToMinutes(d.first));
  }

  get lastIndex(): number {
    return Math.max(0, this.length - 1);
  }

  clamp(g: number): number {
    return Math.max(0, Math.min(this.lastIndex, Math.round(g)));
  }

  /** Global index → (day, minute within the day). */
  locate(g: number): Located {
    const x = this.clamp(g);
    let lo = 0;
    let hi = this.offsets.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.offsets[mid] <= x) lo = mid;
      else hi = mid - 1;
    }
    return { day: lo, minute: x - (this.offsets[lo] ?? 0) };
  }

  /** (day, minute) → global index; the minute is clamped to the day. */
  index(day: number, minute = 0): number {
    const d = Math.max(0, Math.min(this.days.length - 1, day));
    return this.offsets[d] + Math.max(0, Math.min(this.days[d].minutes - 1, minute));
  }

  dayOf(g: number): ManifestDay {
    return this.days[this.locate(g).day];
  }

  dayIndexOfDate(date: string): number {
    return this.days.findIndex((d) => d.date === date);
  }

  dayStart(g: number): number {
    return this.offsets[this.locate(g).day];
  }

  dayEnd(g: number): number {
    const { day } = this.locate(g);
    return this.offsets[day] + this.days[day].minutes - 1;
  }

  isDayStart(g: number): boolean {
    return this.locate(g).minute === 0;
  }

  isDayEnd(g: number): boolean {
    return this.clamp(g) === this.dayEnd(g);
  }

  /** "HH:MM" IST of global index `g`. */
  labelAt(g: number): string {
    const { day, minute } = this.locate(g);
    return minutesToHhmm(this.firstMin[day] + minute);
  }

  /** Wall-clock epoch ms of global index `g`. */
  timeAt(g: number): number {
    const { day, minute } = this.locate(g);
    return istMs(this.days[day].date, minutesToHhmm(this.firstMin[day])) + minute * MINUTE_MS;
  }

  /** Global index of the last minute at or before `ms`, or -1 when `ms` is before the first minute. */
  indexAtOrBefore(ms: number): number {
    if (this.length === 0 || ms < this.timeAt(0)) return -1;
    let lo = 0;
    let hi = this.lastIndex;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.timeAt(mid) <= ms) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** Calendar days skipped before `day` (1 = consecutive, 3 = a normal weekend). */
  calendarGapBefore(day: number): number {
    if (day <= 0) return 0;
    return Math.round((dateMs(this.days[day].date) - dateMs(this.days[day - 1].date)) / DAY_MS);
  }

  /** Plain-language description of the overnight gap before `day`. */
  gapLabel(day: number): string | null {
    const gap = this.calendarGapBefore(day);
    if (gap <= 0) return null;
    const prev = this.days[day - 1];
    if (gap === 1) return `Overnight since ${shortDate(prev.date, prev.weekday)} close`;
    if (gap === 3 && prev.weekday === 'Friday') return `Weekend gap since ${shortDate(prev.date, prev.weekday)} close`;
    return `${gap - 1} calendar days not recorded since ${shortDate(prev.date, prev.weekday)}`;
  }

  /** The expiry the chain of `und` uses on `day`. */
  expiryOn(und: Underlying, day: number): string {
    return this.days[day]?.[und]?.expiry ?? '';
  }

  /**
   * Settlement point of an expiry: the global index of the last recorded minute at or before the
   * expiry's 15:30 close, and the index close there. Contracts of this expiry settle at intrinsic value
   * against that close once the replay moves past that index. Returns null if no recorded minute is at
   * or before the expiry close (the contract cannot have been traded in this replay).
   */
  settlement(und: Underlying, expiry: string): { index: number; spot: number; date: string; exact: boolean } | null {
    const close = expiryCloseMs(expiry);
    let dayIdx = -1;
    for (let d = 0; d < this.days.length; d++) {
      if (this.days[d].date <= expiry) dayIdx = d;
      else break;
    }
    if (dayIdx < 0) return null;
    const day = this.days[dayIdx];
    const info = day[und];
    if (!info) return null;
    const index = this.offsets[dayIdx] + day.minutes - 1;
    if (this.timeAt(index) > close) {
      // Grid ran past the close on expiry day (should not happen: the exporter stops at 15:29).
      return { index: this.indexAtOrBefore(close), spot: info.close, date: day.date, exact: day.date === expiry };
    }
    return { index, spot: info.close, date: day.date, exact: day.date === expiry };
  }

  /** True when the replay at `g` is past the settlement point of `expiry`. */
  isExpired(und: Underlying, expiry: string, g: number): boolean {
    const s = this.settlement(und, expiry);
    return s != null && this.clamp(g) > s.index;
  }

  lotSize(und: Underlying): number {
    return this.manifest.underlyings[und]?.lotSize ?? (und === 'BANKNIFTY' ? 30 : 65);
  }

  strikeStep(und: Underlying): number {
    return this.manifest.underlyings[und]?.strikeStep ?? (und === 'BANKNIFTY' ? 100 : 50);
  }
}

// ---------------------------------------------------------------------------------------------------
// Day files
// ---------------------------------------------------------------------------------------------------

/** Decode a raw day file into global-index candles and lookup helpers. */
export function decodeDay(raw: RawDayFile, und: Underlying, dayIndex: number, start: number): DayData {
  const n = raw.times.length;
  const candles: Candle[] = raw.times.map((label, m) => ({
    i: start + m,
    label,
    open: raw.spot.o[m],
    high: raw.spot.h[m],
    low: raw.spot.l[m],
    close: raw.spot.c[m],
  }));
  return {
    underlying: und,
    dayIndex,
    date: raw.meta.date,
    start,
    length: n,
    meta: raw.meta,
    strikes: raw.strikes,
    candles,
    filled: new Set((raw.filled ?? []).map((m) => start + m)),
    expiryMs: Date.parse(raw.meta.expiryClose),
    raw,
  };
}

const clampMinute = (d: DayData, g: number) => Math.max(0, Math.min(d.length - 1, g - d.start));

export function daySpot(d: DayData, g: number): number {
  return d.candles[clampMinute(d, g)].close;
}

export function dayQuote(d: DayData, g: number, strike: number, kind: OptionKind): Quote {
  const col = d.strikes.indexOf(strike);
  if (col < 0) return { ltp: null, bid: null, ask: null };
  const m = clampMinute(d, g);
  const r = d.raw;
  const ltp = (kind === 'CE' ? r.ce : r.pe)[m]?.[col] ?? null;
  if (ltp == null) return { ltp: null, bid: null, ask: null };
  const tick = r.meta.tick ?? 0.05;
  const b = (kind === 'CE' ? r.ceB : r.peB)?.[m]?.[col];
  const a = (kind === 'CE' ? r.ceA : r.peA)?.[m]?.[col];
  const bid = b == null ? null : round2(ltp - b * tick);
  const ask = a == null ? null : round2(ltp + a * tick);
  return { ltp, bid: bid != null && bid > 0 ? bid : null, ask: ask != null && ask > 0 ? ask : null };
}

export function dayOi(d: DayData, g: number, strike: number, kind: OptionKind): number {
  const col = d.strikes.indexOf(strike);
  if (col < 0) return 0;
  const k = Math.floor(clampMinute(d, g) / 5);
  return (kind === 'CE' ? d.raw.oiCe : d.raw.oiPe)[k]?.[col] ?? 0;
}

/** Strikes shown in the chain at `g`: ATM ± `each` strikes around that minute's spot. */
export function chainStrikes(d: DayData, g: number, each = 10): number[] {
  const spot = daySpot(d, g);
  const atm = nearest(d.strikes, spot);
  const i = d.strikes.indexOf(atm);
  return d.strikes.slice(Math.max(0, i - each), i + each + 1);
}

export function nearest(values: number[], x: number): number {
  return values.reduce((best, k) => (Math.abs(k - x) < Math.abs(best - x) ? k : best), values[0]);
}

export function intrinsic(spot: number, strike: number, kind: OptionKind): number {
  return kind === 'CE' ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
