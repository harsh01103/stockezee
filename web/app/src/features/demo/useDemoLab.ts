import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { aggregate, detectPatterns, range, type Candle, type PatternHit } from './lib/candles';
import { bsGreeks, impliedVol, type OptionKind } from './lib/blackScholes';
import {
  applyOrder,
  contractKey as fullKey,
  dailyStatements,
  emptyAccount,
  equity,
  marginUsed,
  netPnl,
  settleExpired,
  STARTING_CASH,
  type Account,
  type CurvePoint,
  type Side,
} from './lib/paper';
import {
  activeUnderlying,
  atmStrike,
  candlesBetween,
  chainAt,
  dataUrl,
  ensureAround,
  expiryAt,
  getTimeline,
  getVersion,
  isBootTimeline,
  isDayLoaded,
  isFilledAt,
  labelAt,
  loadManifest,
  lotSizeOf,
  manifestError,
  quoteAt,
  RATE,
  REPLAY,
  setActiveUnderlying,
  spotAt,
  subscribe,
  timeAt,
  yearsLeft,
} from './lib/replay';
import { intrinsic, istMs, shortDate, UNDERLYINGS, type Timeline, type Underlying } from './lib/timeline';
import { engineAt, parseEngineFile, type EngineBook, type EngineTrade } from './lib/engine';

/** v2: multi-day timeline, index-aware positions. v1 state (single bundled day) is ignored. */
export const STORAGE_KEY = 'studystock.demoLab.v2';
export const SPEEDS = [1, 2, 5, 15, 60] as const;
export type Speed = (typeof SPEEDS)[number];
export type Timeframe = 1 | 5 | 15;

/** Where a fresh session starts: 15 minutes into the first recorded day, so the chart has context. */
const START_MINUTE = 15;
/** How long the replay pauses on the overnight gap between two days while playing (ms). */
const OVERNIGHT_MS = 1600;
const CURVE_BUCKET = 5;
const CURVE_MAX = 8000;

export interface Selected {
  strike: number;
  kind: OptionKind;
}

interface Persisted {
  v: 2;
  /** Replay position as (date, minute), stable when new days are added to the manifest. */
  pos: { date: string; minute: number } | null;
  idx: number;
  underlying: Underlying;
  account: Account;
  curve: CurvePoint[];
  selected: Selected | null;
  flags: Record<string, boolean>;
  lessons: string[];
  introSeen: boolean;
  /** Keep playing across day boundaries (true) or stop at each close (false). */
  autoContinue: boolean;
  /** Earliest replay moment this account has been at (ms): the engine comparison starts here. */
  since: number | null;
}

const initial = (): Persisted => ({
  v: 2,
  pos: null,
  idx: 0,
  underlying: 'NIFTY',
  account: emptyAccount(),
  curve: [],
  selected: null,
  flags: {},
  lessons: [],
  introSeen: false,
  autoContinue: true,
  since: null,
});

function load(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initial();
    const p = JSON.parse(raw) as Persisted;
    if (p.v !== 2 || !p.account || typeof p.idx !== 'number') return initial();
    return { ...initial(), ...p, underlying: UNDERLYINGS.includes(p.underlying) ? p.underlying : 'NIFTY' };
  } catch {
    return initial();
  }
}

/** Global index for a persisted (date, minute), or the default start. */
export function resolvePosition(t: Timeline, pos: Persisted['pos']): number {
  if (pos) {
    const day = t.dayIndexOfDate(pos.date);
    if (day >= 0) return t.index(day, pos.minute);
    // The day is gone from the manifest: resume at the first later day.
    const later = t.days.findIndex((d) => d.date > pos.date);
    if (later >= 0) return t.index(later, 0);
  }
  return defaultStart(t);
}

/** First visit: 15 minutes into the first day with a near-complete recording (the earliest captures are partial). */
export function defaultStart(t: Timeline): number {
  const day = t.days.findIndex((d) => (d.NIFTY?.coverage ?? 0) >= 0.9 && (d.BANKNIFTY?.coverage ?? 0) >= 0.9);
  return t.index(Math.max(0, day), START_MINUTE);
}

export interface MarkRow {
  key: string;
  ltp: number;
}

export type MarketStatus = 'loading' | 'open' | 'closed' | 'overnight' | 'ended';

export interface Overnight {
  fromDay: number;
  toDay: number;
  until: number;
}

type EngineState = { status: 'loading' } | { status: 'missing'; reason: string } | { status: 'ready'; book: EngineBook };

export function useDemoLab() {
  const [state, setState] = useState<Persisted>(load);
  const [playing, setPlayingRaw] = useState(false);
  const [speed, setSpeed] = useState<Speed>(2);
  const [tf, setTf] = useState<Timeframe>(1);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [overnight, setOvernight] = useState<Overnight | null>(null);
  const [engineState, setEngineState] = useState<EngineState>({ status: 'loading' });
  const noticeTimer = useRef<number | undefined>(undefined);

  // Loader store: re-render whenever the manifest or a day file arrives.
  useSyncExternalStore(subscribe, getVersion, getVersion);
  const timeline = getTimeline();
  const boot = isBootTimeline();
  const loadError = manifestError();

  useEffect(() => {
    loadManifest().catch(() => {
      /* surfaced through manifestError() */
    });
    let cancelled = false;
    fetch(dataUrl('engine/trades.json'))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((json) => {
        if (cancelled) return;
        const book = parseEngineFile(json);
        setEngineState(book.trades.length ? { status: 'ready', book } : { status: 'missing', reason: 'The engine trade file has no valid trades yet.' });
      })
      .catch(() => !cancelled && setEngineState({ status: 'missing', reason: 'No engine trade file has been published for these days yet.' }));
    return () => {
      cancelled = true;
    };
  }, []);

  // Once the real timeline is in, map the persisted (date, minute) onto it.
  useEffect(() => {
    if (boot || hydrated) return;
    setState((s) => ({ ...s, idx: resolvePosition(timeline, s.pos) }));
    setHydrated(true);
  }, [boot, hydrated, timeline]);

  const live = !boot && hydrated;
  const idx = live ? timeline.clamp(state.idx) : Math.min(12, timeline.lastIndex);
  const underlying: Underlying = state.underlying;
  const { account } = state;
  const loc = timeline.locate(idx);
  const day = timeline.days[loc.day];
  const ready = live && isDayLoaded(loc.day);
  const atEnd = live && idx >= timeline.lastIndex;
  const atDayEnd = timeline.isDayEnd(idx);

  useEffect(() => {
    setActiveUnderlying(underlying);
  }, [underlying]);
  // The accessors below read the module-level active index, so keep it in sync during render too.
  if (activeUnderlying() !== underlying) setActiveUnderlying(underlying);

  useEffect(() => {
    if (live) void ensureAround(idx);
  }, [live, idx]);

  // Persist.
  useEffect(() => {
    if (!live) return;
    try {
      const pos = { date: timeline.days[timeline.locate(state.idx).day].date, minute: timeline.locate(state.idx).minute };
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, pos }));
    } catch {
      /* storage unavailable (private mode): the session simply will not persist */
    }
  }, [state, live, timeline]);

  const setPlaying = useCallback((p: boolean) => {
    setPlayingRaw(p);
    if (!p) setOvernight(null);
  }, []);

  // Replay clock. Candles per tick scale with speed; day boundaries pause for an "overnight" beat.
  const stateRef = useRef(state);
  const overnightRef = useRef(overnight);
  useEffect(() => {
    stateRef.current = state;
    overnightRef.current = overnight;
  });
  useEffect(() => {
    if (!playing || !live) return;
    const interval = Math.max(1000 / speed, 50);
    const per = Math.max(1, Math.round((speed * interval) / 1000));
    const id = window.setInterval(() => {
      const t = getTimeline();
      const s = stateRef.current;
      const cur = t.clamp(s.idx);
      if (cur >= t.lastIndex) {
        setPlayingRaw(false);
        return;
      }
      const here = t.locate(cur);
      const end = t.dayEnd(cur);
      const on = overnightRef.current;
      if (on) {
        if (Date.now() < on.until || !isDayLoaded(on.toDay)) return;
        setOvernight(null);
        overnightRef.current = null;
        setState((x) => ({ ...x, idx: t.index(on.toDay, 0) }));
        return;
      }
      if (cur >= end) {
        if (!s.autoContinue) {
          setPlayingRaw(false);
          return;
        }
        const next = { fromDay: here.day, toDay: here.day + 1, until: Date.now() + OVERNIGHT_MS };
        overnightRef.current = next;
        setOvernight(next);
        return;
      }
      if (!isDayLoaded(here.day)) return;
      const nextIdx = Math.min(end, cur + per);
      setState((x) => (x.idx === cur ? { ...x, idx: nextIdx } : x));
    }, interval);
    return () => window.clearInterval(id);
  }, [playing, speed, live]);

  const flash = useCallback((kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 3500);
  }, []);

  const spot = spotAt(idx, underlying);
  const expiry = expiryAt(idx, underlying);
  const lotSize = lotSizeOf(underlying);
  const atm = atmStrike(spot, underlying, idx);
  const nowMs = timeAt(idx);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const chain = useMemo(() => chainAt(idx, underlying), [idx, underlying, ready, boot]);

  const spots = useMemo(() => {
    const m: Partial<Record<string, number>> = {};
    for (const u of UNDERLYINGS) m[u] = spotAt(idx, u);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, ready, boot]);

  const marks = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of Object.values(account.positions)) {
      const u = p.underlying as Underlying;
      if (p.expiry === expiryAt(idx, u)) {
        const l = quoteAt(idx, p.strike, p.kind, u).ltp;
        if (l != null) m[p.key] = l;
      } else if (timeline.isExpired(u, p.expiry, idx)) {
        const s = timeline.settlement(u, p.expiry);
        if (s) m[p.key] = intrinsic(s.spot, p.strike, p.kind);
      }
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, account.positions, ready, timeline]);

  const eq = equity(account, marks);
  const pnl = netPnl(account, marks);
  const margin = marginUsed(account.positions, spots);

  // Expiry settlement: contracts whose expiry close is behind the replay settle at intrinsic value.
  useEffect(() => {
    if (!live) return;
    const due = Object.values(account.positions).filter((p) => timeline.isExpired(p.underlying as Underlying, p.expiry, idx));
    if (!due.length) return;
    let acc = account;
    for (const p of due) {
      const s = timeline.settlement(p.underlying as Underlying, p.expiry);
      if (!s) continue;
      acc = settleExpired(acc, [{ key: p.key, price: intrinsic(s.spot, p.strike, p.kind) }], {
        at: s.index,
        ts: timeline.timeAt(s.index),
        date: s.date,
        label: `${labelAt(s.index)} expiry`,
      });
    }
    setState((x) => (x.account === account ? { ...x, account: acc } : x));
    flash('ok', `${due.length} contract${due.length > 1 ? 's' : ''} expired and settled at intrinsic value.`);
  }, [live, idx, account, timeline, flash]);

  // Equity curve: one point per 5-minute bucket, tagged with its date.
  useEffect(() => {
    if (!ready) return;
    const date = timeline.days[timeline.locate(idx).day].date;
    const bucket = (i: number) => `${timeline.locate(i).day}:${Math.floor(timeline.locate(i).minute / CURVE_BUCKET)}`;
    setState((s) => {
      const point: CurvePoint = { i: idx, eq, d: date, l: labelAt(idx) };
      const last = s.curve[s.curve.length - 1];
      if (last && last.i > idx) return { ...s, curve: [...s.curve.filter((c) => c.i < idx), point] };
      if (last && bucket(last.i) === bucket(idx)) return last.eq === eq && last.i === idx ? s : { ...s, curve: [...s.curve.slice(0, -1), point] };
      return { ...s, curve: [...s.curve, point].slice(-CURVE_MAX) };
    });
    setState((s) => (s.since == null || nowMs < s.since ? { ...s, since: nowMs } : s));
  }, [idx, eq, ready, timeline, nowMs]);

  // Chart: previous loaded day + today up to now, aggregated per day so 5m/15m bars never span a night.
  const windowStart = loc.day > 0 ? timeline.offsets[loc.day - 1] : 0;
  const candles1m = useMemo(
    () => candlesBetween(windowStart, idx, underlying),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [windowStart, idx, underlying, ready, boot],
  );
  const candles = useMemo(() => {
    if (tf === 1) return candles1m;
    const byDay = new Map<number, Candle[]>();
    for (const c of candles1m) {
      const d = timeline.locate(c.i).day;
      const arr = byDay.get(d) ?? [];
      arr.push(c);
      byDay.set(d, arr);
    }
    return [...byDay.values()].flatMap((cs) => aggregate(cs, tf));
  }, [candles1m, tf, timeline]);
  const dayCandles = useMemo(() => candles1m.filter((c) => c.i >= timeline.offsets[loc.day]), [candles1m, timeline, loc.day]);
  const sessionRange = useMemo(() => (dayCandles.length ? dayCandles.reduce((a, c) => a + range(c), 0) / dayCandles.length : 1), [dayCandles]);
  const patterns: PatternHit[] = useMemo(
    () => detectPatterns(candles, tf === 1 ? sessionRange * 1.8 : sessionRange * tf * 0.6),
    [candles, tf, sessionRange],
  );
  /** Global indices where a new trading day starts inside the chart window. */
  const dayBreaks = useMemo(() => timeline.offsets.filter((o) => o > windowStart && o <= idx), [timeline, windowStart, idx]);

  const selectedLeg = useMemo(() => {
    if (!state.selected) return null;
    const row = chain.find((r) => r.strike === state.selected!.strike);
    if (!row) return null;
    return { row, leg: state.selected.kind === 'CE' ? row.ce : row.pe, ...state.selected };
  }, [chain, state.selected]);

  const setFlag = useCallback((k: string) => setState((s) => (s.flags[k] ? s : { ...s, flags: { ...s.flags, [k]: true } })), []);

  const select = useCallback(
    (strike: number, kind: OptionKind) => setState((s) => ({ ...s, selected: { strike, kind }, flags: { ...s.flags, selectedContract: true } })),
    [],
  );

  const contractKey = useCallback((strike: number, kind: OptionKind, u: Underlying = underlying) => fullKey(strike, kind, u, expiryAt(idx, u)), [underlying, idx]);

  const fillMeta = useCallback(() => ({ at: idx, ts: nowMs, date: day.date, label: labelAt(idx) }), [idx, nowMs, day.date]);

  const placeOrder = useCallback(
    (strike: number, kind: OptionKind, side: Side, lots: number, u: Underlying = underlying) => {
      if (!ready) {
        flash('err', 'Market data for this day is still loading.');
        return false;
      }
      const price = quoteAt(idx, strike, kind, u).ltp;
      if (price == null) {
        flash('err', 'No recorded price for this contract at this moment.');
        return false;
      }
      const res = applyOrder(account, { underlying: u, expiry: expiryAt(idx, u), strike, kind, side, qty: lots * lotSizeOf(u), price, ...fillMeta() }, spots);
      if (res.error) {
        flash('err', res.error);
        return false;
      }
      setState((s) => ({ ...s, account: res.account }));
      flash('ok', `${side} ${lots} lot${lots > 1 ? 's' : ''} ${u === 'NIFTY' ? '' : `${u} `}${strike} ${kind} @ ₹${price.toFixed(2)}`);
      return true;
    },
    [account, idx, spots, flash, ready, underlying, fillMeta],
  );

  const closePosition = useCallback(
    (key: string) => {
      const p = account.positions[key];
      if (!p) return;
      const u = p.underlying as Underlying;
      placeOrder(p.strike, p.kind, p.qty > 0 ? 'SELL' : 'BUY', Math.abs(p.qty) / lotSizeOf(u), u);
    },
    [account.positions, placeOrder],
  );

  const squareOffAll = useCallback(() => {
    let acc = account;
    for (const p of Object.values(account.positions)) {
      const u = p.underlying as Underlying;
      if (p.expiry !== expiryAt(idx, u)) continue;
      const price = quoteAt(idx, p.strike, p.kind, u).ltp;
      if (price == null) continue;
      const res = applyOrder(
        acc,
        { underlying: u, expiry: p.expiry, strike: p.strike, kind: p.kind, side: p.qty > 0 ? 'SELL' : 'BUY', qty: Math.abs(p.qty), price, ...fillMeta() },
        spots,
      );
      if (!res.error) acc = res.account;
    }
    setState((s) => ({ ...s, account: acc }));
  }, [account, idx, spots, fillMeta]);

  const seek = useCallback((i: number) => {
    setPlaying(false);
    setState((s) => ({ ...s, idx: getTimeline().clamp(i) }));
  }, [setPlaying]);

  const step = useCallback((n: number) => setState((s) => ({ ...s, idx: getTimeline().clamp(s.idx + n) })), []);

  /**
   * Seek to minute `i` of the bundled preview day (23 Jun 2026, the day Academy lessons refer to),
   * matched by date and time onto the continuous timeline.
   */
  const seekPreviewMinute = useCallback(
    (i: number) => {
      if (isBootTimeline()) return seek(i);
      const c = REPLAY.candles[Math.max(0, Math.min(REPLAY.length - 1, Math.round(i)))];
      const g = getTimeline().indexAtOrBefore(istMs(REPLAY.meta.date, c.label));
      seek(Math.max(0, g));
    },
    [seek],
  );

  const goToDay = useCallback((d: number, minute = 0) => seek(getTimeline().index(d, minute)), [seek]);

  const playWholePeriod = useCallback(() => {
    setOvernight(null);
    setState((s) => ({ ...s, idx: getTimeline().index(0, 0), autoContinue: true }));
    setPlayingRaw(true);
  }, []);

  const setAutoContinue = useCallback((v: boolean) => setState((s) => ({ ...s, autoContinue: v })), []);

  const setUnderlying = useCallback((u: Underlying) => {
    setActiveUnderlying(u);
    setState((s) => (s.underlying === u ? s : { ...s, underlying: u, selected: null }));
  }, []);

  const reset = useCallback(() => {
    setPlaying(false);
    const t = getTimeline();
    setState({ ...initial(), introSeen: true, idx: defaultStart(t) });
  }, [setPlaying]);

  const dismissIntro = useCallback(() => setState((s) => ({ ...s, introSeen: true })), []);
  const markLesson = useCallback((id: string) => setState((s) => (s.lessons.includes(id) ? s : { ...s, lessons: [...s.lessons, id] })), []);

  /** Greeks for an open position (per unit), computed from the recorded price. */
  const positionGreeks = useCallback(
    (strike: number, kind: OptionKind, u: Underlying = underlying) => {
      const ltp = quoteAt(idx, strike, kind, u).ltp;
      if (ltp == null) return null;
      const s = spotAt(idx, u);
      const t = yearsLeft(idx, u);
      const iv = impliedVol(ltp, s, strike, t, RATE, kind);
      return iv == null ? null : bsGreeks(s, strike, t, RATE, iv, kind);
    },
    [idx, underlying],
  );

  const quote = useCallback((strike: number, kind: OptionKind, u: Underlying = underlying) => quoteAt(idx, strike, kind, u), [idx, underlying]);

  const stats = useMemo(() => {
    const closes = account.trades.filter((t) => t.realized !== 0);
    const wins = closes.filter((t) => t.realized > 0).length;
    return { closed: closes.length, wins, winRate: closes.length ? wins / closes.length : null };
  }, [account.trades]);

  const statements = useMemo(() => dailyStatements(account.trades, state.curve, STARTING_CASH), [account.trades, state.curve]);

  const days = useMemo(
    () =>
      timeline.days.map((d, i) => {
        const info = d[underlying];
        const prev = i > 0 ? timeline.days[i - 1][underlying] : undefined;
        return {
          index: i,
          date: d.date,
          weekday: d.weekday,
          label: shortDate(d.date, d.weekday),
          first: d.first,
          last: d.last,
          minutes: d.minutes,
          expiry: info?.expiry ?? '',
          isExpiry: info?.expiry === d.date,
          close: info?.close ?? null,
          change: info && prev ? (info.close - prev.close) / prev.close : info ? (info.close - info.open) / info.open : null,
          coverage: info?.coverage ?? null,
        };
      }),
    [timeline, underlying],
  );

  // Engine account.
  const engineBook = engineState.status === 'ready' ? engineState.book : null;
  const engine = useMemo(() => {
    if (!engineBook) return null;
    const mark = (t: EngineTrade) => {
      const u = t.underlying as Underlying;
      if (!UNDERLYINGS.includes(u) || expiryAt(idx, u) !== t.expiry) return null;
      return quoteAt(idx, t.strike, t.option_type, u).ltp;
    };
    return engineAt(engineBook, nowMs, state.since ?? -Infinity, mark);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineBook, nowMs, state.since, idx, ready]);

  const marketStatus: MarketStatus = !live ? 'loading' : overnight ? 'overnight' : atEnd ? 'ended' : atDayEnd && !playing ? 'closed' : !ready ? 'loading' : 'open';

  const missions = useMemo(
    () => [
      { id: 'first', title: 'Place your first paper trade', done: account.trades.length > 0 },
      { id: 'candle', title: 'Click a candle on the chart to read it', done: !!state.flags.clickedCandle },
      { id: 'greeks', title: 'Select a contract and read its Greeks', done: !!state.flags.selectedContract },
      { id: 'put', title: 'Buy a Put (profit when the market falls)', done: account.trades.some((t) => t.kind === 'PE' && t.side === 'BUY') },
      { id: 'profit', title: 'Close a trade at a profit', done: account.trades.some((t) => t.realized > 0 && !t.note) },
      { id: 'flat', title: 'Finish a day flat (no open positions at the close)', done: atDayEnd && Object.keys(account.positions).length === 0 && account.trades.length > 0 },
      { id: 'overnight', title: 'Hold a position overnight into the next day', done: statements.length > 1 && account.trades.some((t) => t.date && t.date < day.date) && Object.values(account.positions).length > 0 },
      { id: 'expiry', title: 'Hold a contract to expiry and see it settle', done: account.trades.some((t) => t.note === 'expiry') },
      { id: 'lessons', title: 'Complete 3 Academy lessons', done: state.lessons.length >= 3 },
    ],
    [account, atDayEnd, state.flags, state.lessons, statements.length, day.date],
  );

  return {
    /** True once the manifest is loaded and today's data has arrived. */
    ready,
    loadError,
    timeline,
    idx,
    dayIndex: loc.day,
    minute: loc.minute,
    day,
    days,
    date: day.date,
    dateLabel: shortDate(day.date, day.weekday),
    underlying,
    setUnderlying,
    lotSize,
    expiry,
    spot,
    spots,
    atm,
    atEnd,
    atDayEnd,
    overnight,
    marketStatus,
    stale: isFilledAt(idx, underlying),
    time: labelAt(idx),
    nowMs,
    playing,
    setPlaying,
    speed,
    setSpeed,
    tf,
    setTf,
    candles,
    dayCandles,
    dayBreaks,
    patterns,
    chain,
    quote,
    marks,
    account,
    equity: eq,
    pnl,
    margin,
    curve: state.curve,
    statements,
    selected: state.selected,
    selectedLeg,
    select,
    placeOrder,
    closePosition,
    squareOffAll,
    seek,
    step,
    goToDay,
    seekPreviewMinute,
    playWholePeriod,
    autoContinue: state.autoContinue,
    setAutoContinue,
    reset,
    notice,
    flash,
    stats,
    missions,
    positionGreeks,
    setFlag,
    lessons: state.lessons,
    markLesson,
    introSeen: state.introSeen,
    dismissIntro,
    contractKey,
    engine,
    engineBook,
    engineStatus: engineState.status,
    engineMissingReason: engineState.status === 'missing' ? engineState.reason : null,
    since: state.since,
  };
}

export type DemoLab = ReturnType<typeof useDemoLab>;
export type { Candle };
