/**
 * Read-only "Engine account": replays trades the engine took on the same recorded days.
 *
 * ## File: `public/demo-data/engine/trades.json`
 *
 * ```jsonc
 * {
 *   "schema": 1,
 *   "sample": false,              // true only for the illustrative placeholder; the UI then says "SAMPLE"
 *   "label": "Backtest v3, 23 Jun – 13 Oct 2026",   // optional, shown in the panel
 *   "generatedAt": "2026-11-13T10:00:00Z",           // optional
 *   "startingCapital": 500000,                       // optional, defaults to ₹5,00,000
 *   "trades": [
 *     {
 *       "id": "T0001",                // unique string
 *       "underlying": "NIFTY",        // "NIFTY" | "BANKNIFTY"
 *       "expiry": "2026-07-07",       // YYYY-MM-DD
 *       "strike": 24450,
 *       "option_type": "CE",          // "CE" | "PE"
 *       "side": "BUY",                // "BUY" (long premium) | "SELL" (short premium)
 *       "qty": 65,                    // units (lots × lot size), positive
 *       "entry_ts": 1783401300000,    // epoch ms, or ISO 8601 ("2026-07-07T10:00:00+05:30"; no offset = IST)
 *       "entry_price": 112.4,
 *       "exit_ts": 1783405200000,     // same formats as entry_ts
 *       "exit_price": 141.9,
 *       "exit_reason": "target",      // free text: target | stop | time | expiry | signal ...
 *       "net_pnl": 1812.35,           // rupees after all charges, for the whole trade
 *       "strategy": "momentum_breakout",
 *       "confidence": 0.71            // 0..1
 *     }
 *   ]
 * }
 * ```
 *
 * A bare array of trades is accepted too. Trades with missing or invalid required fields are skipped
 * and counted. If the file is missing, the panel says so and the rest of the Demo Lab is unaffected.
 */
import type { OptionKind } from './blackScholes';
import { maxDrawdown, round2, STARTING_CASH, type Side } from './paper';

export interface EngineTrade {
  id: string;
  underlying: string;
  expiry: string;
  strike: number;
  option_type: OptionKind;
  side: Side;
  qty: number;
  entry_ts: number;
  entry_price: number;
  exit_ts: number;
  exit_price: number;
  exit_reason: string;
  net_pnl: number;
  strategy: string;
  confidence: number | null;
}

export interface EngineBook {
  trades: EngineTrade[];
  sample: boolean;
  label: string | null;
  generatedAt: string | null;
  startingCapital: number;
  skipped: number;
}

/** Epoch ms from epoch ms / seconds / ISO text (no offset means IST). */
export function parseTs(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e11 ? v * 1000 : v;
  if (typeof v === 'string' && v.trim()) {
    const s = v.trim();
    if (/^\d+(\.\d+)?$/.test(s)) return parseTs(Number(s));
    const iso = s.includes('T') ? s : s.replace(' ', 'T');
    const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(iso);
    const ms = Date.parse(hasZone ? iso : `${iso}+05:30`);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

function parseTrade(x: unknown, n: number): EngineTrade | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  const kind = String(r.option_type ?? '').toUpperCase();
  const side = String(r.side ?? 'BUY').toUpperCase();
  const strike = num(r.strike);
  const qty = num(r.qty);
  const entryTs = parseTs(r.entry_ts);
  const exitTs = parseTs(r.exit_ts);
  const entry = num(r.entry_price);
  const exit = num(r.exit_price);
  if ((kind !== 'CE' && kind !== 'PE') || (side !== 'BUY' && side !== 'SELL')) return null;
  if (strike == null || qty == null || qty <= 0 || entryTs == null || exitTs == null || exitTs < entryTs || entry == null || exit == null) return null;
  const sign = side === 'BUY' ? 1 : -1;
  return {
    id: String(r.id ?? `E${n + 1}`),
    underlying: String(r.underlying ?? 'NIFTY').toUpperCase(),
    expiry: String(r.expiry ?? ''),
    strike,
    option_type: kind,
    side,
    qty,
    entry_ts: entryTs,
    entry_price: entry,
    exit_ts: exitTs,
    exit_price: exit,
    exit_reason: String(r.exit_reason ?? ''),
    net_pnl: num(r.net_pnl) ?? round2((exit - entry) * qty * sign),
    strategy: String(r.strategy ?? ''),
    confidence: num(r.confidence),
  };
}

export function parseEngineFile(json: unknown): EngineBook {
  const doc = Array.isArray(json) ? { trades: json } : ((json ?? {}) as Record<string, unknown>);
  const list = Array.isArray(doc.trades) ? doc.trades : [];
  const trades: EngineTrade[] = [];
  let skipped = 0;
  list.forEach((x, n) => {
    const t = parseTrade(x, n);
    if (t) trades.push(t);
    else skipped++;
  });
  trades.sort((a, b) => a.entry_ts - b.entry_ts);
  return {
    trades,
    sample: doc.sample === true,
    label: typeof doc.label === 'string' ? doc.label : null,
    generatedAt: typeof doc.generatedAt === 'string' ? doc.generatedAt : null,
    startingCapital: num(doc.startingCapital) ?? STARTING_CASH,
    skipped,
  };
}

export interface EngineEvent {
  trade: EngineTrade;
  type: 'entry' | 'exit';
  ts: number;
}

export interface EngineSnapshot {
  open: EngineTrade[];
  closed: EngineTrade[];
  realized: number;
  unrealized: number;
  equity: number;
  wins: number;
  winRate: number | null;
  maxDrawdown: number;
  curve: { ts: number; eq: number }[];
  events: EngineEvent[];
}

/**
 * The engine account as of `nowMs`, counting trades entered at or after `sinceMs`. `mark` returns the
 * current recorded price of an open trade's contract, or null (then it is carried at entry price).
 */
export function engineAt(
  book: EngineBook,
  nowMs: number,
  sinceMs = -Infinity,
  mark: (t: EngineTrade) => number | null = () => null,
  feed = 30,
): EngineSnapshot {
  const open: EngineTrade[] = [];
  const closed: EngineTrade[] = [];
  for (const t of book.trades) {
    if (t.entry_ts < sinceMs || t.entry_ts > nowMs) continue;
    if (t.exit_ts <= nowMs) closed.push(t);
    else open.push(t);
  }
  closed.sort((a, b) => a.exit_ts - b.exit_ts);
  let eq = book.startingCapital;
  const curve = [{ ts: sinceMs === -Infinity ? (book.trades[0]?.entry_ts ?? nowMs) : sinceMs, eq }];
  for (const t of closed) {
    eq += t.net_pnl;
    curve.push({ ts: t.exit_ts, eq: round2(eq) });
  }
  const realized = closed.reduce((a, t) => a + t.net_pnl, 0);
  const unrealized = open.reduce((a, t) => {
    const m = mark(t);
    return m == null ? a : a + (m - t.entry_price) * t.qty * (t.side === 'BUY' ? 1 : -1);
  }, 0);
  const wins = closed.filter((t) => t.net_pnl > 0).length;
  const events: EngineEvent[] = [];
  for (const t of [...closed, ...open]) {
    events.push({ trade: t, type: 'entry', ts: t.entry_ts });
    if (t.exit_ts <= nowMs) events.push({ trade: t, type: 'exit', ts: t.exit_ts });
  }
  events.sort((a, b) => b.ts - a.ts);
  return {
    open,
    closed,
    realized: round2(realized),
    unrealized: round2(unrealized),
    equity: round2(book.startingCapital + realized + unrealized),
    wins,
    winRate: closed.length ? wins / closed.length : null,
    maxDrawdown: maxDrawdown(curve.map((c) => c.eq)),
    curve,
    events: events.slice(0, feed),
  };
}
