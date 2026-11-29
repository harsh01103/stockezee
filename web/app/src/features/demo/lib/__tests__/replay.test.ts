import { afterEach, describe, expect, it } from 'vitest';
import { applyOrder, contractKey, dailyStatements, emptyAccount, equity, orderCharges, settleExpired, STARTING_CASH, type CurvePoint } from '../paper';
import { __resetReplayStore, chainAt, ensureAround, ensureDay, getTimeline, isDayLoaded, loadManifest, ltpAt, quoteAt, spotAt, yearsLeft } from '../replay';
import { dayQuote, decodeDay, intrinsic, Timeline, type Manifest, type RawDayFile, type Underlying } from '../timeline';
import { engineAt, parseEngineFile, parseTs } from '../engine';

/** Four recorded days: Fri, Mon, Tue (NIFTY weekly expiry), Wed. Each has `n` one-minute slots from 09:15. */
const DAYS = [
  { date: '2026-07-03', weekday: 'Friday', n: 3, spot: [24000, 24010, 24020], exp: '2026-07-07' },
  { date: '2026-07-06', weekday: 'Monday', n: 4, spot: [24100, 24110, 24120, 24130], exp: '2026-07-07' },
  { date: '2026-07-07', weekday: 'Tuesday', n: 2, spot: [24200, 24250], exp: '2026-07-07' },
  { date: '2026-07-08', weekday: 'Wednesday', n: 3, spot: [24300, 24310, 24320], exp: '2026-07-14' },
];
const STRIKES = [23900, 23950, 24000, 24050, 24100, 24150, 24200, 24250, 24300];

function manifest(): Manifest {
  return {
    version: 2,
    source: 'test',
    rate: 0.065,
    underlyings: { NIFTY: { lotSize: 65, strikeStep: 50 }, BANKNIFTY: { lotSize: 30, strikeStep: 100 } },
    days: DAYS.map((d) => {
      const info = { expiry: d.exp, coverage: 1, open: d.spot[0], high: Math.max(...d.spot), low: Math.min(...d.spot), close: d.spot[d.n - 1], strikes: STRIKES.length, bytes: 1 };
      return { date: d.date, weekday: d.weekday, first: '09:15', last: `09:${15 + d.n - 1}`, minutes: d.n, underlyings: ['NIFTY', 'BANKNIFTY'] as Underlying[], NIFTY: info, BANKNIFTY: { ...info, expiry: '2026-07-28' } };
    }),
  };
}

/** Call premium = intrinsic + 20; bid/ask 2 ticks either side. */
function dayFile(dayIdx: number, und: Underlying): RawDayFile {
  const d = DAYS[dayIdx];
  const ce = d.spot.map((s) => STRIKES.map((k) => Math.max(0, s - k) + 20));
  const pe = d.spot.map((s) => STRIKES.map((k) => Math.max(0, k - s) + 20));
  const two = d.spot.map(() => STRIKES.map(() => 2));
  return {
    v: 2,
    meta: { date: d.date, weekday: d.weekday, underlying: und, expiry: d.exp, expiryClose: `${d.exp}T15:30:00+05:30`, lotSize: 65, rate: 0.065, source: 'test', strikeStep: 50, tick: 0.05 },
    strikes: STRIKES,
    times: d.spot.map((_, m) => `09:${String(15 + m).padStart(2, '0')}`),
    filled: [],
    spot: { o: d.spot, h: d.spot, l: d.spot, c: d.spot },
    ce,
    pe,
    ceB: two,
    ceA: two,
    peB: two,
    peA: two,
    oiCe: [STRIKES.map(() => 1000)],
    oiPe: [STRIKES.map(() => 1500)],
  };
}

async function fakeFetch(url: string): Promise<unknown> {
  if (url.endsWith('manifest.json')) return manifest();
  const m = url.match(/(NIFTY|BANKNIFTY)\/(\d{4}-\d{2}-\d{2})\.json$/);
  const i = m ? DAYS.findIndex((d) => d.date === m[2]) : -1;
  if (i < 0) throw new Error('404');
  return dayFile(i, m![1] as Underlying);
}

describe('Timeline index mapping', () => {
  const t = new Timeline(manifest());

  it('lays the days end to end', () => {
    expect(t.length).toBe(3 + 4 + 2 + 3);
    expect(t.offsets).toEqual([0, 3, 7, 9]);
  });

  it('maps global index ↔ (day, minute) both ways', () => {
    for (let g = 0; g < t.length; g++) {
      const { day, minute } = t.locate(g);
      expect(t.index(day, minute)).toBe(g);
    }
    expect(t.locate(2)).toEqual({ day: 0, minute: 2 });
    expect(t.locate(3)).toEqual({ day: 1, minute: 0 });
    expect(t.locate(11)).toEqual({ day: 3, minute: 2 });
  });

  it('clamps out-of-range indices', () => {
    expect(t.locate(-5)).toEqual({ day: 0, minute: 0 });
    expect(t.locate(999)).toEqual({ day: 3, minute: 2 });
  });

  it('knows day boundaries and the wall clock', () => {
    expect(t.isDayEnd(2)).toBe(true);
    expect(t.isDayStart(3)).toBe(true);
    expect(t.dayStart(5)).toBe(3);
    expect(t.dayEnd(5)).toBe(6);
    expect(t.labelAt(4)).toBe('09:16');
    expect(t.timeAt(3)).toBe(Date.parse('2026-07-06T09:15:00+05:30'));
    expect(t.indexAtOrBefore(Date.parse('2026-07-06T12:00:00+05:30'))).toBe(6);
    expect(t.indexAtOrBefore(Date.parse('2026-07-01T12:00:00+05:30'))).toBe(-1);
  });

  it('describes overnight gaps', () => {
    expect(t.calendarGapBefore(1)).toBe(3);
    expect(t.gapLabel(1)).toMatch(/Weekend/);
    expect(t.gapLabel(2)).toMatch(/Overnight/);
  });

  it('skips days where one index was not recorded', () => {
    const m = manifest();
    m.days[1] = { ...m.days[1], underlyings: ['NIFTY'], BANKNIFTY: undefined };
    const t2 = new Timeline(m);
    expect(t2.days.map((d) => d.date)).toEqual(['2026-07-03', '2026-07-07', '2026-07-08']);
  });
});

describe('Expiry settlement', () => {
  const t = new Timeline(manifest());

  it('settles at the last recorded minute of expiry day against its close', () => {
    const s = t.settlement('NIFTY', '2026-07-07')!;
    expect(s).toMatchObject({ index: 8, spot: 24250, date: '2026-07-07', exact: true });
    expect(t.isExpired('NIFTY', '2026-07-07', 8)).toBe(false);
    expect(t.isExpired('NIFTY', '2026-07-07', 9)).toBe(true);
  });

  it('falls back to the last recorded day before an unrecorded expiry', () => {
    const s = t.settlement('NIFTY', '2026-07-04')!;
    expect(s).toMatchObject({ index: 2, spot: 24020, date: '2026-07-03', exact: false });
  });

  it('never expires a contract whose expiry is after the replay', () => {
    expect(t.isExpired('NIFTY', '2026-07-14', t.lastIndex)).toBe(false);
  });

  it('decodes bid and ask from tick offsets', () => {
    const d = decodeDay(dayFile(0, 'NIFTY'), 'NIFTY', 0, 0);
    expect(dayQuote(d, 0, 24000, 'CE')).toEqual({ ltp: 20, bid: 19.9, ask: 20.1 });
    expect(dayQuote(d, 0, 12345, 'CE').ltp).toBeNull();
  });
});

describe('Multi-day loader', () => {
  afterEach(() => __resetReplayStore());

  it('serves the bundled boot day before the manifest arrives', () => {
    __resetReplayStore({ fetcher: fakeFetch });
    expect(getTimeline().days).toHaveLength(1);
    expect(chainAt(0).length).toBeGreaterThan(0);
  });

  it('fetches days on demand, prefetches the next one, and reads across the boundary', async () => {
    const calls: string[] = [];
    __resetReplayStore({ fetcher: (u) => (calls.push(u), fakeFetch(u)) });
    const t = await loadManifest();
    expect(t.length).toBe(12);
    expect(isDayLoaded(1)).toBe(false);
    await ensureAround(4);
    await Promise.all([ensureDay('NIFTY', 2), ensureDay('BANKNIFTY', 2)]);
    expect(isDayLoaded(1)).toBe(true);
    expect(calls.some((u) => u.endsWith('NIFTY/2026-07-07.json'))).toBe(true); // next day prefetched
    expect(spotAt(6)).toBe(24130); // Monday close
    expect(spotAt(7)).toBe(24200); // Tuesday open, next global index
    expect(ltpAt(7, 24000, 'CE')).toBe(220);
    expect(quoteAt(7, 24000, 'CE').bid).toBe(219.9);
    expect(chainAt(7).find((r) => r.isAtm)?.strike).toBe(24200);
  });

  it('uses the expiry of the day: weekly options roll after expiry', async () => {
    __resetReplayStore({ fetcher: fakeFetch });
    await loadManifest();
    expect(yearsLeft(8)).toBeGreaterThan(0);
    expect(yearsLeft(8) * 365 * 24 * 60).toBeCloseTo(15.5 * 60 - (9 * 60 + 16), 0); // 09:16 → 15:30
    expect(yearsLeft(9) * 365).toBeGreaterThan(6); // Wednesday trades the 14 Jul expiry
  });

  it('reports a missing day file instead of throwing', async () => {
    __resetReplayStore({ fetcher: (u) => (u.includes('2026-07-08') ? Promise.reject(new Error('404')) : fakeFetch(u)) });
    await loadManifest();
    await expect(ensureDay('NIFTY', 3)).resolves.toBeNull();
    expect(isDayLoaded(3, ['NIFTY'])).toBe(true); // failed counts as settled so playback does not hang
    expect(ltpAt(9, 24300, 'CE')).toBeNull();
  });
});

describe('Cross-day accounting', () => {
  const t = new Timeline(manifest());
  const NIFTY = 'NIFTY';

  it('carries a position overnight, settles it at expiry and produces daily statements', () => {
    // Friday 09:15: buy 1 lot of the 24000 CE (7 Jul expiry) at 20.
    let acc = applyOrder(emptyAccount(), { underlying: NIFTY, expiry: '2026-07-07', strike: 24000, kind: 'CE', side: 'BUY', qty: 65, price: 20, at: 0, date: '2026-07-03', label: '09:15' }, 24000).account;
    const key = contractKey(24000, 'CE', NIFTY, '2026-07-07');
    const buyCharges = orderCharges('BUY', 1300);
    expect(acc.cash).toBeCloseTo(STARTING_CASH - 1300 - buyCharges, 2);

    const curve: CurvePoint[] = [];
    // Friday close: premium 40 (spot 24020). Monday close: 150 (spot 24130).
    curve.push({ i: 2, eq: equity(acc, { [key]: 40 }), d: '2026-07-03' });
    curve.push({ i: 6, eq: equity(acc, { [key]: 150 }), d: '2026-07-06' });
    expect(acc.positions[key]).toBeDefined();

    // Tuesday is expiry day: once the replay passes 15:29 the call settles at 24250 − 24000 = 250.
    expect(t.isExpired(NIFTY, '2026-07-07', 8)).toBe(false);
    expect(t.isExpired(NIFTY, '2026-07-07', 9)).toBe(true);
    const s = t.settlement(NIFTY, '2026-07-07')!;
    const price = intrinsic(s.spot, 24000, 'CE');
    expect(price).toBe(250);
    acc = settleExpired(acc, [{ key, price }], { at: s.index, date: s.date, label: '15:30 expiry' });
    expect(acc.positions[key]).toBeUndefined();
    const settle = acc.trades[0];
    expect(settle).toMatchObject({ note: 'expiry', side: 'SELL', price: 250, realized: (250 - 20) * 65 });
    expect(settle.charges).toBe(orderCharges('SELL', 250 * 65));
    expect(acc.realized).toBe(230 * 65);
    expect(acc.cash).toBeCloseTo(STARTING_CASH - 1300 - buyCharges + 250 * 65 - settle.charges, 2);
    curve.push({ i: 8, eq: equity(acc, {}), d: '2026-07-07' });

    const st = dailyStatements(acc.trades, curve);
    expect(st.map((x) => x.date)).toEqual(['2026-07-03', '2026-07-06', '2026-07-07']);
    expect(st[0].openEquity).toBe(STARTING_CASH);
    expect(st[1].openEquity).toBe(st[0].closeEquity);
    expect(st[0].fills).toBe(1);
    expect(st[2]).toMatchObject({ fills: 0, settlements: 1, realized: 230 * 65 });
    // Day changes add up to the total, net of all charges.
    const total = st.reduce((a, x) => a + x.change, 0);
    expect(total).toBeCloseTo(230 * 65 - buyCharges - settle.charges, 2);
  });

  it('settles a worthless option at zero with no charges', () => {
    let acc = applyOrder(emptyAccount(), { underlying: NIFTY, expiry: '2026-07-07', strike: 24300, kind: 'CE', side: 'BUY', qty: 65, price: 20, at: 0, label: '09:15' }, 24000).account;
    const key = contractKey(24300, 'CE', NIFTY, '2026-07-07');
    acc = settleExpired(acc, [{ key, price: intrinsic(24250, 24300, 'CE') }], { at: 8, label: 'x' });
    expect(acc.trades[0]).toMatchObject({ price: 0, charges: 0, realized: -1300 });
  });

  it('applies short margin per index', () => {
    const res = applyOrder(emptyAccount(), { underlying: 'BANKNIFTY', expiry: '2026-07-28', strike: 58000, kind: 'PE', side: 'SELL', qty: 30, price: 300, at: 0, label: '' }, { NIFTY: 24000, BANKNIFTY: 58000 });
    expect(res.error).toBeUndefined();
  });
});

describe('Engine trades file', () => {
  it('parses timestamps in ms, seconds and IST text', () => {
    expect(parseTs(1783401300000)).toBe(1783401300000);
    expect(parseTs(1783401300)).toBe(1783401300000);
    expect(parseTs('2026-07-07 10:00:00')).toBe(Date.parse('2026-07-07T10:00:00+05:30'));
    expect(parseTs('2026-07-07T10:00:00Z')).toBe(Date.parse('2026-07-07T10:00:00Z'));
  });

  it('keeps valid trades, counts invalid ones and replays them over time', () => {
    const at = (hm: string) => Date.parse(`2026-07-07T${hm}:00+05:30`);
    const book = parseEngineFile({
      schema: 1,
      sample: true,
      trades: [
        { id: 'a', underlying: 'NIFTY', expiry: '2026-07-07', strike: 24200, option_type: 'CE', side: 'BUY', qty: 65, entry_ts: at('09:30'), entry_price: 100, exit_ts: at('10:00'), exit_price: 120, exit_reason: 'target', net_pnl: 1250, strategy: 's', confidence: 0.7 },
        { id: 'b', underlying: 'NIFTY', expiry: '2026-07-07', strike: 24200, option_type: 'PE', side: 'BUY', qty: 65, entry_ts: at('10:30'), entry_price: 80, exit_ts: at('11:00'), exit_price: 60, exit_reason: 'stop', net_pnl: -1350, strategy: 's', confidence: 0.6 },
        { id: 'bad', option_type: 'XX' },
      ],
    });
    expect(book.sample).toBe(true);
    expect(book.trades).toHaveLength(2);
    expect(book.skipped).toBe(1);
    const mid = engineAt(book, at('10:45'), -Infinity, () => 90);
    expect(mid.closed.map((x) => x.id)).toEqual(['a']);
    expect(mid.open.map((x) => x.id)).toEqual(['b']);
    expect(mid.unrealized).toBe(650);
    expect(mid.events[0]).toMatchObject({ type: 'entry', trade: { id: 'b' } });
    const end = engineAt(book, at('12:00'));
    expect(end.realized).toBe(-100);
    expect(end.equity).toBe(STARTING_CASH - 100);
    expect(end.maxDrawdown).toBe(1350);
    expect(engineAt(book, at('12:00'), at('10:15')).closed.map((x) => x.id)).toEqual(['b']);
  });

  it('accepts a bare array', () => {
    expect(parseEngineFile([]).trades).toEqual([]);
  });
});
