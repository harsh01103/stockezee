/**
 * Recorded-market replay: a multi-day loader over `public/demo-data/` plus synchronous accessors.
 *
 * Data comes from this project's own capture pipeline (real Upstox index and option ticks), exported
 * per day and per index by `OPTIONS/tools/export_demo_days.py`. The loader fetches `manifest.json`
 * once, then fetches each day on demand and prefetches its neighbours. All accessors take a *global*
 * index into the continuous {@link Timeline} (see `timeline.ts`) and an optional index name; when it is
 * omitted they use the active index set with {@link setActiveUnderlying}.
 *
 * Until the manifest has loaded, a small single-day "boot" timeline built from the bundled
 * `data/nifty-2026-06-23.json` keeps every accessor answering, so nothing that renders early crashes.
 */
import raw from '../data/nifty-2026-06-23.json';
import { bsGreeks, impliedVol, yearsToExpiry, type Greeks, type OptionKind } from './blackScholes';
import type { Candle } from './candles';
import {
  chainStrikes,
  dayOi,
  dayQuote,
  daySpot,
  decodeDay,
  expiryCloseMs,
  nearest,
  Timeline,
  UNDERLYINGS,
  type DayData,
  type Manifest,
  type Quote,
  type RawDayFile,
  type Underlying,
} from './timeline';

export type { Underlying } from './timeline';

export const RATE = 0.065;
/** NIFTY lot size. Prefer {@link lotSizeOf}, which knows each index. */
export const LOT_SIZE = 65;

export interface ChainLeg {
  ltp: number | null;
  bid: number | null;
  ask: number | null;
  iv: number | null;
  greeks: Greeks | null;
  oi: number;
  intrinsic: number;
}

export interface ChainRow {
  strike: number;
  isAtm: boolean;
  ce: ChainLeg;
  pe: ChainLeg;
}

// ---------------------------------------------------------------------------------------------------
// Bundled preview day (also the boot timeline before the manifest loads)
// ---------------------------------------------------------------------------------------------------
const bundled = raw as unknown as RawDayFile;

/** The bundled single recorded day, for static previews (auth screen). The Demo Lab uses the loader. */
export const REPLAY = {
  meta: bundled.meta,
  strikes: bundled.strikes,
  length: bundled.times.length,
  candles: bundled.times.map(
    (label, i): Candle => ({ i, label, open: bundled.spot.o[i], high: bundled.spot.h[i], low: bundled.spot.l[i], close: bundled.spot.c[i] }),
  ),
};

function bootManifest(): Manifest {
  const c = bundled.spot.c;
  const info = {
    expiry: bundled.meta.expiry,
    coverage: 1,
    open: bundled.spot.o[0],
    high: Math.max(...bundled.spot.h),
    low: Math.min(...bundled.spot.l),
    close: c[c.length - 1],
    strikes: bundled.strikes.length,
    bytes: 0,
  };
  return {
    version: 0,
    source: bundled.meta.source,
    rate: RATE,
    underlyings: { NIFTY: { lotSize: 65, strikeStep: 50 }, BANKNIFTY: { lotSize: 30, strikeStep: 100 } },
    days: [
      {
        date: bundled.meta.date,
        weekday: bundled.meta.weekday,
        first: bundled.times[0],
        last: bundled.times[bundled.times.length - 1],
        minutes: bundled.times.length,
        // Both indices point at the bundled NIFTY day so the boot timeline is never empty.
        underlyings: ['NIFTY', 'BANKNIFTY'],
        NIFTY: info,
        BANKNIFTY: info,
      },
    ],
  };
}

// ---------------------------------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------------------------------
type Fetcher = (url: string) => Promise<unknown>;

interface Store {
  timeline: Timeline;
  boot: boolean;
  days: Map<string, DayData>;
  inflight: Map<string, Promise<DayData | null>>;
  failed: Set<string>;
  manifestPromise: Promise<Timeline> | null;
  manifestError: string | null;
  version: number;
  underlying: Underlying;
  fetcher: Fetcher;
}

const defaultFetcher: Fetcher = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.json();
};

function freshStore(): Store {
  const timeline = new Timeline(bootManifest());
  const days = new Map<string, DayData>();
  for (const u of UNDERLYINGS) days.set(`${u}/0`, decodeDay(bundled, u, 0, 0));
  return {
    timeline,
    boot: true,
    days,
    inflight: new Map(),
    failed: new Set(),
    manifestPromise: null,
    manifestError: null,
    version: 0,
    underlying: 'NIFTY',
    fetcher: defaultFetcher,
  };
}

let store: Store = freshStore();
const listeners = new Set<() => void>();

function bump() {
  store.version++;
  for (const l of listeners) l();
}

/** Subscribe to loader changes (manifest or a day loaded). For `useSyncExternalStore`. */
export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const getVersion = () => store.version;
export const getTimeline = () => store.timeline;
export const isBootTimeline = () => store.boot;
export const manifestError = () => store.manifestError;
export const activeUnderlying = () => store.underlying;

/**
 * Index used by accessors called without an explicit one. The Demo Lab hook keeps this in sync with
 * its own state (which drives re-rendering), so this deliberately does not notify subscribers.
 */
export function setActiveUnderlying(u: Underlying) {
  store.underlying = u;
}

export function dataUrl(path: string): string {
  const base = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}demo-data/${path}`;
}

/** Test hook: start over with an injected manifest / fetcher. */
export function __resetReplayStore(opts: { fetcher?: Fetcher; manifest?: Manifest } = {}) {
  store = freshStore();
  if (opts.fetcher) store.fetcher = opts.fetcher;
  if (opts.manifest) installManifest(opts.manifest);
}

function installManifest(m: Manifest) {
  const t = new Timeline(m);
  if (t.length === 0) throw new Error('The manifest lists no day with both indices recorded.');
  store.timeline = t;
  store.boot = false;
  store.days = new Map();
  store.inflight = new Map();
  store.failed = new Set();
  bump();
}

/** Fetch and install the manifest once. Resolves with the real timeline. */
export function loadManifest(): Promise<Timeline> {
  if (!store.boot) return Promise.resolve(store.timeline);
  if (store.manifestPromise) return store.manifestPromise;
  const s = store;
  s.manifestPromise = s
    .fetcher(dataUrl('manifest.json'))
    .then((json) => {
      if (store !== s) return store.timeline;
      installManifest(json as Manifest);
      return store.timeline;
    })
    .catch((e: unknown) => {
      if (store === s) {
        s.manifestError = e instanceof Error ? e.message : String(e);
        s.manifestPromise = null;
        bump();
      }
      throw e;
    });
  return s.manifestPromise;
}

const dayKey = (u: Underlying, day: number) => `${u}/${day}`;

export function dayData(u: Underlying, day: number): DayData | undefined {
  return store.days.get(dayKey(u, day));
}

export function isDayLoaded(day: number, unds: readonly Underlying[] = UNDERLYINGS): boolean {
  return unds.every((u) => store.days.has(dayKey(u, day)) || store.failed.has(dayKey(u, day)));
}

export function dayFailed(u: Underlying, day: number): boolean {
  return store.failed.has(dayKey(u, day));
}

/** Fetch one day of one index (deduplicated). Resolves null if the file is missing or invalid. */
export function ensureDay(u: Underlying, day: number): Promise<DayData | null> {
  const key = dayKey(u, day);
  const have = store.days.get(key);
  if (have) return Promise.resolve(have);
  const pending = store.inflight.get(key);
  if (pending) return pending;
  const t = store.timeline;
  const meta = t.days[day];
  if (!meta || store.boot) return Promise.resolve(null);
  const s = store;
  const p = s
    .fetcher(dataUrl(`${u}/${meta.date}.json`))
    .then((json) => {
      const d = decodeDay(json as RawDayFile, u, day, t.offsets[day]);
      if (store === s && store.timeline === t) {
        s.days.set(key, d);
        bump();
      }
      return d;
    })
    .catch(() => {
      if (store === s) {
        s.failed.add(key);
        bump();
      }
      return null;
    })
    .finally(() => s.inflight.delete(key));
  s.inflight.set(key, p);
  return p;
}

/** Make sure the day at `g` (both indices) is loading, plus the previous and next day. */
export function ensureAround(g: number): Promise<unknown> {
  const t = store.timeline;
  if (store.boot || t.length === 0) return Promise.resolve();
  const { day } = t.locate(g);
  const now = Promise.all(UNDERLYINGS.map((u) => ensureDay(u, day)));
  for (const d of [day + 1, day - 1]) if (d >= 0 && d < t.days.length) for (const u of UNDERLYINGS) void ensureDay(u, d);
  // Keep memory bounded on long sessions: drop days far from the play head.
  for (const [key, d] of store.days) if (Math.abs(d.dayIndex - day) > 3) store.days.delete(key);
  return now;
}

// ---------------------------------------------------------------------------------------------------
// Accessors (global index)
// ---------------------------------------------------------------------------------------------------
function dataAt(g: number, u: Underlying): DayData | undefined {
  const t = store.timeline;
  return dayData(u, t.locate(g).day);
}

export const timeAt = (g: number) => store.timeline.timeAt(g);
export const labelAt = (g: number) => store.timeline.labelAt(g);
export const lotSizeOf = (u: Underlying = store.underlying) => store.timeline.lotSize(u);
export const strikeStepOf = (u: Underlying = store.underlying) => store.timeline.strikeStep(u);

export function expiryAt(g: number, u: Underlying = store.underlying): string {
  const t = store.timeline;
  return t.expiryOn(u, t.locate(g).day);
}

export function spotAt(g: number, u: Underlying = store.underlying): number {
  const d = dataAt(g, u);
  if (d) return daySpot(d, g);
  const info = store.timeline.dayOf(g)[u];
  return info ? info.open : 0;
}

/** Whether the index candle at `g` was carried forward because no index tick was recorded that minute. */
export function isFilledAt(g: number, u: Underlying = store.underlying): boolean {
  return dataAt(g, u)?.filled.has(g) ?? false;
}

export function quoteAt(g: number, strike: number, kind: OptionKind, u: Underlying = store.underlying): Quote {
  const d = dataAt(g, u);
  return d ? dayQuote(d, g, strike, kind) : { ltp: null, bid: null, ask: null };
}

export function ltpAt(g: number, strike: number, kind: OptionKind, u: Underlying = store.underlying): number | null {
  return quoteAt(g, strike, kind, u).ltp;
}

export function yearsLeft(g: number, u: Underlying = store.underlying): number {
  const exp = expiryAt(g, u);
  return exp ? yearsToExpiry(timeAt(g), expiryCloseMs(exp)) : 0;
}

export function daysLeft(g: number, u: Underlying = store.underlying): number {
  return yearsLeft(g, u) * 365;
}

/** Nearest listed strike to `spot` (falls back to rounding to the index's strike step). */
export function atmStrike(spot: number, u: Underlying = store.underlying, g?: number): number {
  const d = g != null ? dataAt(g, u) : undefined;
  if (d && d.strikes.length) return nearest(d.strikes, spot);
  const step = strikeStepOf(u);
  return Math.round(spot / step) * step;
}

/** Strikes listed for `u` on the day of `g` (union over the day). */
export function strikesAt(g: number, u: Underlying = store.underlying): number[] {
  return dataAt(g, u)?.strikes ?? [];
}

function buildLeg(d: DayData, g: number, strike: number, kind: OptionKind, spot: number, t: number): ChainLeg {
  const q = dayQuote(d, g, strike, kind);
  const iv = q.ltp != null ? impliedVol(q.ltp, spot, strike, t, RATE, kind) : null;
  return {
    ltp: q.ltp,
    bid: q.bid,
    ask: q.ask,
    iv,
    greeks: iv != null ? bsGreeks(spot, strike, t, RATE, iv, kind) : null,
    oi: dayOi(d, g, strike, kind),
    intrinsic: kind === 'CE' ? Math.max(0, spot - strike) : Math.max(0, strike - spot),
  };
}

/** Option chain at `g`: ATM ±10 strikes around that minute's spot, with recorded prices, IV and Greeks. */
export function chainAt(g: number, u: Underlying = store.underlying): ChainRow[] {
  const d = dataAt(g, u);
  if (!d) return [];
  const spot = daySpot(d, g);
  const t = yearsLeft(g, u);
  const strikes = chainStrikes(d, g);
  const atm = nearest(strikes, spot);
  return strikes.map((strike) => ({
    strike,
    isAtm: strike === atm,
    ce: buildLeg(d, g, strike, 'CE', spot, t),
    pe: buildLeg(d, g, strike, 'PE', spot, t),
  }));
}

/** Put/Call OI ratio across the day's recorded strikes. */
export function pcrAt(g: number, u: Underlying = store.underlying): number | null {
  const d = dataAt(g, u);
  if (!d) return null;
  let ce = 0;
  let pe = 0;
  for (const k of d.strikes) {
    ce += dayOi(d, g, k, 'CE');
    pe += dayOi(d, g, k, 'PE');
  }
  return ce > 0 ? pe / ce : null;
}

/** Index candles from `from` to `to` (global, inclusive) for every loaded day in that range. */
export function candlesBetween(from: number, to: number, u: Underlying = store.underlying): Candle[] {
  const t = store.timeline;
  const a = t.clamp(from);
  const b = t.clamp(to);
  const out: Candle[] = [];
  for (let day = t.locate(a).day; day <= t.locate(b).day; day++) {
    const d = dayData(u, day);
    if (!d) continue;
    for (const c of d.candles) if (c.i >= a && c.i <= b) out.push(c);
  }
  return out;
}
