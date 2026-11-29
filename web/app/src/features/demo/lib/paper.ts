/** Pure paper-trading account logic for the demo. No React, no I/O: easy to unit-test. */
import type { OptionKind } from './blackScholes';

export const STARTING_CASH = 500_000;
/** Approximate SPAN-style margin blocked for each short option, as a share of notional. */
export const SHORT_MARGIN_RATE = 0.12;

export type Side = 'BUY' | 'SELL';

export interface Position {
  key: string;
  underlying: string;
  expiry: string;
  strike: number;
  kind: OptionKind;
  /** Signed quantity in units: + long, - short. */
  qty: number;
  avgPrice: number;
}

export interface Trade {
  id: number;
  /** Global replay index at which the order was filled. */
  at: number;
  /** Wall-clock epoch ms of the fill (IST session time). */
  ts?: number;
  /** Trading date of the fill, YYYY-MM-DD. */
  date?: string;
  label: string;
  key: string;
  underlying?: string;
  expiry?: string;
  strike: number;
  kind: OptionKind;
  side: Side;
  qty: number;
  price: number;
  charges: number;
  /** Realised P&L booked by this fill (gross of its own charges), 0 for opening fills. */
  realized: number;
  /** Set for automatic fills: the contract expired and settled at intrinsic value. */
  note?: 'expiry';
}

export interface Account {
  cash: number;
  positions: Record<string, Position>;
  trades: Trade[];
  realized: number;
  charges: number;
  nextId: number;
}

export interface Order {
  underlying?: string;
  expiry?: string;
  strike: number;
  kind: OptionKind;
  side: Side;
  /** Units (lots × lot size). */
  qty: number;
  price: number;
  at: number;
  ts?: number;
  date?: string;
  label: string;
}

/** Spot used for margin: one number for every index, or a price per index name. */
export type SpotInput = number | Partial<Record<string, number>>;

export const contractKey = (strike: number, kind: OptionKind, underlying = 'NIFTY', expiry = '') => `${underlying}|${expiry}|${strike}${kind}`;

export function parseContractKey(key: string): { underlying: string; expiry: string; strike: number; kind: OptionKind } {
  const [underlying, expiry, sk] = key.split('|');
  return { underlying, expiry, strike: Number(sk.slice(0, -2)), kind: sk.slice(-2) as OptionKind };
}

export function emptyAccount(cash: number = STARTING_CASH): Account {
  return { cash, positions: {}, trades: [], realized: 0, charges: 0, nextId: 1 };
}

/** Approximate Indian F&O options charges for one order. */
export function orderCharges(side: Side, turnover: number): number {
  if (turnover <= 0) return 0;
  const brokerage = 20;
  const exchange = turnover * 0.0003503;
  const sebi = turnover * 0.000001;
  const stt = side === 'SELL' ? turnover * 0.00125 : 0;
  const stamp = side === 'BUY' ? turnover * 0.00003 : 0;
  const gst = (brokerage + exchange + sebi) * 0.18;
  return round2(brokerage + exchange + sebi + stt + stamp + gst);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const spotFor = (spot: SpotInput, p: Position) => (typeof spot === 'number' ? spot : (spot[p.underlying] ?? 0));

export function marginUsed(positions: Record<string, Position>, spot: SpotInput): number {
  return Object.values(positions).reduce((sum, p) => (p.qty < 0 ? sum + Math.abs(p.qty) * spotFor(spot, p) * SHORT_MARGIN_RATE : sum), 0);
}

export function unrealized(positions: Record<string, Position>, marks: Record<string, number>): number {
  return Object.values(positions).reduce((sum, p) => {
    const mark = marks[p.key] ?? p.avgPrice;
    return sum + (mark - p.avgPrice) * p.qty;
  }, 0);
}

/** Marked-to-market value of the account: cash + value of longs − liability of shorts. */
export function equity(acc: Account, marks: Record<string, number>): number {
  const book = Object.values(acc.positions).reduce((sum, p) => sum + (marks[p.key] ?? p.avgPrice) * p.qty, 0);
  return round2(acc.cash + book);
}

export interface FillResult {
  account: Account;
  error?: string;
}

/**
 * Apply a fill. Buying adds long exposure / closes shorts; selling adds short exposure / closes longs.
 * Orders that cross through zero are split into "close" + "open remainder".
 */
export function applyOrder(acc: Account, order: Order, spot: SpotInput): FillResult {
  if (!(order.qty > 0) || !(order.price > 0)) return { account: acc, error: 'Enter a valid quantity and price.' };

  const underlying = order.underlying ?? 'NIFTY';
  const expiry = order.expiry ?? '';
  const key = contractKey(order.strike, order.kind, underlying, expiry);
  const existing = acc.positions[key];
  const signed = order.side === 'BUY' ? order.qty : -order.qty;
  const turnover = order.qty * order.price;
  const charges = orderCharges(order.side, turnover);

  // Cash check for buying premium.
  if (order.side === 'BUY' && acc.cash < turnover + charges && !(existing && existing.qty < 0)) {
    return { account: acc, error: 'Not enough cash for this premium.' };
  }

  const { positions, realized } = movePosition(acc.positions, key, { underlying, expiry, strike: order.strike, kind: order.kind }, signed, order.price);

  // Margin check for any short exposure after the fill.
  const cashAfter = acc.cash + (order.side === 'SELL' ? turnover : -turnover) - charges;
  const needed = marginUsed(positions, spot);
  const longValue = Object.values(positions).reduce((s, p) => (p.qty > 0 ? s + p.qty * (p.key === key ? order.price : p.avgPrice) : s), 0);
  const shortLiability = Object.values(positions).reduce((s, p) => (p.qty < 0 ? s + Math.abs(p.qty) * (p.key === key ? order.price : p.avgPrice) : s), 0);
  const eq = cashAfter + longValue - shortLiability;
  if (needed > 0 && eq < needed) return { account: acc, error: 'Insufficient margin for this short position.' };
  if (cashAfter < 0 && needed === 0 && order.side === 'BUY') return { account: acc, error: 'Not enough cash for this premium.' };

  const trade: Trade = {
    id: acc.nextId,
    at: order.at,
    ts: order.ts,
    date: order.date,
    label: order.label,
    key,
    underlying,
    expiry,
    strike: order.strike,
    kind: order.kind,
    side: order.side,
    qty: order.qty,
    price: order.price,
    charges,
    realized: round2(realized),
  };

  return {
    account: {
      cash: round2(cashAfter),
      positions,
      trades: [trade, ...acc.trades],
      realized: round2(acc.realized + realized),
      charges: round2(acc.charges + charges),
      nextId: acc.nextId + 1,
    },
  };
}

function movePosition(
  current: Record<string, Position>,
  key: string,
  c: Pick<Position, 'underlying' | 'expiry' | 'strike' | 'kind'>,
  signed: number,
  price: number,
): { positions: Record<string, Position>; realized: number } {
  const existing = current[key];
  let realized = 0;
  let newQty = signed;
  let newAvg = price;
  if (existing) {
    const same = Math.sign(existing.qty) === Math.sign(signed);
    if (same) {
      newQty = existing.qty + signed;
      newAvg = (existing.avgPrice * Math.abs(existing.qty) + price * Math.abs(signed)) / Math.abs(newQty);
    } else {
      const closing = Math.min(Math.abs(existing.qty), Math.abs(signed));
      realized = (price - existing.avgPrice) * closing * Math.sign(existing.qty);
      newQty = existing.qty + signed;
      newAvg = newQty === 0 ? 0 : Math.sign(newQty) === Math.sign(existing.qty) ? existing.avgPrice : price;
    }
  }
  const positions = { ...current };
  if (newQty === 0) delete positions[key];
  else positions[key] = { key, ...c, qty: newQty, avgPrice: round2(newAvg) };
  return { positions, realized };
}

export interface Settlement {
  key: string;
  /** Settlement price per unit: the option's intrinsic value at the expiry close. */
  price: number;
}

/**
 * Settle expired positions at intrinsic value. Each settlement is booked as an automatic closing fill
 * (`note: 'expiry'`) with the same charges as a normal order of that turnover; worthless options settle
 * at 0 with no charges. Settlement never fails: it is not subject to cash or margin checks.
 */
export function settleExpired(acc: Account, settlements: Settlement[], meta: { at: number; ts?: number; date?: string; label: string }): Account {
  let out = acc;
  for (const s of settlements) {
    const p = out.positions[s.key];
    if (!p) continue;
    const side: Side = p.qty > 0 ? 'SELL' : 'BUY';
    const qty = Math.abs(p.qty);
    const price = round2(Math.max(0, s.price));
    const turnover = qty * price;
    const charges = orderCharges(side, turnover);
    const realized = round2((price - p.avgPrice) * p.qty);
    const positions = { ...out.positions };
    delete positions[s.key];
    const trade: Trade = {
      id: out.nextId,
      at: meta.at,
      ts: meta.ts,
      date: meta.date,
      label: meta.label,
      key: p.key,
      underlying: p.underlying,
      expiry: p.expiry,
      strike: p.strike,
      kind: p.kind,
      side,
      qty,
      price,
      charges,
      realized,
      note: 'expiry',
    };
    out = {
      cash: round2(out.cash + (side === 'SELL' ? turnover : -turnover) - charges),
      positions,
      trades: [trade, ...out.trades],
      realized: round2(out.realized + realized),
      charges: round2(out.charges + charges),
      nextId: out.nextId + 1,
    };
  }
  return out;
}

/** Net P&L after all charges: realised + unrealised − charges. */
export function netPnl(acc: Account, marks: Record<string, number>): number {
  return round2(acc.realized + unrealized(acc.positions, marks) - acc.charges);
}

// ---------------------------------------------------------------------------------------------------
// Equity curve and daily statements
// ---------------------------------------------------------------------------------------------------
export interface CurvePoint {
  /** Global replay index. */
  i: number;
  eq: number;
  /** Trading date, YYYY-MM-DD. */
  d?: string;
  /** "HH:MM" label. */
  l?: string;
}

export interface DayStatement {
  date: string;
  openEquity: number;
  closeEquity: number;
  /** closeEquity − openEquity: everything that happened to the account that day, net of charges. */
  change: number;
  realized: number;
  charges: number;
  fills: number;
  settlements: number;
}

/**
 * One statement per trading date that has equity points or fills. A day opens at the previous day's
 * closing equity (the starting cash for the first day), so overnight moves land in the day they show.
 */
export function dailyStatements(trades: Trade[], curve: CurvePoint[], startCash: number = STARTING_CASH): DayStatement[] {
  const dates = new Set<string>();
  for (const c of curve) if (c.d) dates.add(c.d);
  for (const t of trades) if (t.date) dates.add(t.date);
  const sorted = [...dates].sort();
  const out: DayStatement[] = [];
  let prevClose = startCash;
  for (const date of sorted) {
    const pts = curve.filter((c) => c.d === date);
    const fills = trades.filter((t) => t.date === date);
    const closeEquity = pts.length ? pts[pts.length - 1].eq : prevClose;
    out.push({
      date,
      openEquity: round2(prevClose),
      closeEquity: round2(closeEquity),
      change: round2(closeEquity - prevClose),
      realized: round2(fills.reduce((a, t) => a + t.realized, 0)),
      charges: round2(fills.reduce((a, t) => a + t.charges, 0)),
      fills: fills.filter((t) => !t.note).length,
      settlements: fills.filter((t) => t.note === 'expiry').length,
    });
    prevClose = closeEquity;
  }
  return out;
}

/** Largest peak-to-trough fall of an equity series, as a positive number of rupees. */
export function maxDrawdown(values: number[]): number {
  let peak = -Infinity;
  let dd = 0;
  for (const v of values) {
    peak = Math.max(peak, v);
    dd = Math.max(dd, peak - v);
  }
  return round2(dd);
}
