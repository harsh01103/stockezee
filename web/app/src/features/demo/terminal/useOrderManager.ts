/**
 * Broker-style order management layered on top of the Demo Lab.
 *
 * The Demo Lab core only knows "fill this order now at the recorded price" (lab.placeOrder). This hook
 * adds what a real terminal offers — limit, stop-loss (SL / SL-M) and bracket orders with an OCO
 * stop-loss + target — by watching the recorded prices tick by tick and calling lab.placeOrder at the
 * moment an order's condition is met. Fills, cash, margin and P&L are still computed entirely by the
 * unchanged core logic.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { OptionKind } from '../lib/blackScholes';
import type { Side } from '../lib/paper';
import { contractKey } from '../lib/paper';
import { expiryAt, labelAt, lotSizeOf, ltpAt, type Underlying } from '../lib/replay';
import type { DemoLab } from '../useDemoLab';

export type OrderType = 'MARKET' | 'LIMIT' | 'SL' | 'SL-M';
export type OrderTag = 'entry' | 'stoploss' | 'target';

export interface BracketSpec {
  /** Stop-loss distance in premium points (0 = none). */
  sl: number;
  /** Target distance in premium points (0 = none). */
  target: number;
}

export interface OrderRequest {
  /** Index of the contract; defaults to the active index when the order is placed. */
  underlying?: Underlying;
  /** Expiry of the contract; set when the order is placed. */
  expiry?: string;
  strike: number;
  kind: OptionKind;
  side: Side;
  lots: number;
  type: OrderType;
  price?: number;
  trigger?: number;
  bracket?: BracketSpec;
}

export interface PendingOrder extends OrderRequest {
  id: string;
  placedAt: number;
  placedLabel: string;
  triggered?: boolean;
  tag: OrderTag;
  oco?: string;
}

export interface OrderEvent extends OrderRequest {
  id: string;
  tag: OrderTag;
  status: 'COMPLETE' | 'CANCELLED' | 'REJECTED';
  label: string;
  fillPrice?: number;
  reason?: string;
}

interface Stored {
  pending: PendingOrder[];
  history: OrderEvent[];
  seq: number;
}

const KEY = 'studystock.demoLab.orders.v2';
const empty = (): Stored => ({ pending: [], history: [], seq: 1 });

function load(): Stored {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const s = JSON.parse(raw) as Stored;
    return Array.isArray(s.pending) && Array.isArray(s.history) ? s : empty();
  } catch {
    return empty();
  }
}

/** Whether a pending order's condition is met at price `ltp`. Returns the new triggered flag too. */
function check(o: PendingOrder, ltp: number): { fill: boolean; triggered: boolean } {
  if (o.type === 'LIMIT') return { fill: o.side === 'BUY' ? ltp <= (o.price ?? 0) : ltp >= (o.price ?? Infinity), triggered: false };
  const hit = o.triggered || (o.side === 'BUY' ? ltp >= (o.trigger ?? Infinity) : ltp <= (o.trigger ?? 0));
  if (!hit) return { fill: false, triggered: false };
  if (o.type === 'SL-M') return { fill: true, triggered: true };
  // SL: once triggered it rests as a limit order at `price`.
  return { fill: o.side === 'BUY' ? ltp <= (o.price ?? Infinity) : ltp >= (o.price ?? 0), triggered: true };
}

/** Position key an order acts on. */
function orderKey(o: Pick<OrderRequest, 'underlying' | 'expiry' | 'strike' | 'kind'>): string {
  return contractKey(o.strike, o.kind, o.underlying ?? 'NIFTY', o.expiry ?? '');
}

export function describeOrder(o: Pick<OrderRequest, 'type' | 'price' | 'trigger'>) {
  if (o.type === 'MARKET') return 'MKT';
  if (o.type === 'LIMIT') return `LMT ${o.price?.toFixed(2)}`;
  if (o.type === 'SL-M') return `SL-M trg ${o.trigger?.toFixed(2)}`;
  return `SL trg ${o.trigger?.toFixed(2)} / ${o.price?.toFixed(2)}`;
}

export function useOrderManager(lab: DemoLab) {
  const [store, setStore] = useState<Stored>(load);
  const labRef = useRef(lab);
  useLayoutEffect(() => {
    labRef.current = lab;
  });

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(store));
    } catch {
      /* storage unavailable */
    }
  }, [store]);

  const label = () => `${labRef.current.dateLabel.slice(4)} ${labelAt(labRef.current.idx)}`;

  const record = useCallback((ev: OrderEvent) => setStore((s) => ({ ...s, history: [ev, ...s.history].slice(0, 200) })), []);

  /** Create the OCO stop-loss + target exits for a filled entry. */
  const attachExits = useCallback((strike: number, kind: OptionKind, entrySide: Side, lots: number, entryPrice: number, b: BracketSpec, underlying: Underlying, expiry: string) => {
    if (!b.sl && !b.target) return;
    const exitSide: Side = entrySide === 'BUY' ? 'SELL' : 'BUY';
    const dir = entrySide === 'BUY' ? 1 : -1;
    setStore((s) => {
      const oco = `oco-${s.seq}`;
      const at = labRef.current.idx;
      const add: PendingOrder[] = [];
      let seq = s.seq;
      if (b.sl) add.push({ id: `O${seq++}`, underlying, expiry, strike, kind, side: exitSide, lots, type: 'SL-M', trigger: Math.max(0.05, +(entryPrice - dir * b.sl).toFixed(2)), placedAt: at, placedLabel: label(), tag: 'stoploss', oco });
      if (b.target) add.push({ id: `O${seq++}`, underlying, expiry, strike, kind, side: exitSide, lots, type: 'LIMIT', price: Math.max(0.05, +(entryPrice + dir * b.target).toFixed(2)), placedAt: at, placedLabel: label(), tag: 'target', oco });
      return { ...s, pending: [...s.pending, ...add], seq };
    });
  }, []);

  /** Place an order. Market (and marketable limit) orders fill immediately at the recorded price. */
  const submit = useCallback(
    (input: OrderRequest): boolean => {
      const l = labRef.current;
      const u = input.underlying ?? l.underlying;
      const req: OrderRequest = { ...input, underlying: u, expiry: expiryAt(l.idx, u) };
      const ltp = ltpAt(l.idx, req.strike, req.kind, u);
      if (ltp == null) {
        l.flash('err', 'No recorded price for this contract right now.');
        return false;
      }
      if ((req.type === 'LIMIT' || req.type === 'SL') && !(req.price && req.price > 0)) {
        l.flash('err', 'Enter a valid limit price.');
        return false;
      }
      if ((req.type === 'SL' || req.type === 'SL-M') && !(req.trigger && req.trigger > 0)) {
        l.flash('err', 'Enter a valid trigger price.');
        return false;
      }
      if (req.type === 'SL' || req.type === 'SL-M') {
        const wrongSide = req.side === 'BUY' ? req.trigger! <= ltp : req.trigger! >= ltp;
        if (wrongSide) {
          l.flash('err', `Trigger must be ${req.side === 'BUY' ? 'above' : 'below'} the LTP (${ltp.toFixed(2)}) for a ${req.side.toLowerCase()} stop order.`);
          return false;
        }
      }
      const marketable = req.type === 'MARKET' || (req.type === 'LIMIT' && (req.side === 'BUY' ? ltp <= req.price! : ltp >= req.price!));
      if (marketable) {
        const ok = l.placeOrder(req.strike, req.kind, req.side, req.lots, u);
        setStore((s) => ({
          ...s,
          seq: s.seq + 1,
          history: [{ ...req, id: `O${s.seq}`, tag: 'entry' as const, status: ok ? ('COMPLETE' as const) : ('REJECTED' as const), label: label(), fillPrice: ok ? ltp : undefined, reason: ok ? undefined : 'Rejected by risk check' }, ...s.history].slice(0, 200),
        }));
        if (ok && req.bracket) attachExits(req.strike, req.kind, req.side, req.lots, ltp, req.bracket, u, req.expiry!);
        return ok;
      }
      setStore((s) => ({ ...s, seq: s.seq + 1, pending: [...s.pending, { ...req, id: `O${s.seq}`, placedAt: l.idx, placedLabel: label(), tag: 'entry' }] }));
      l.flash('ok', `Order placed: ${req.side} ${req.lots} lot ${req.strike} ${req.kind} · ${describeOrder(req)}`);
      return true;
    },
    [attachExits],
  );

  const cancel = useCallback(
    (id: string, reason = 'Cancelled by you') =>
      setStore((s) => {
        const o = s.pending.find((p) => p.id === id);
        if (!o) return s;
        return { ...s, pending: s.pending.filter((p) => p.id !== id), history: [{ ...o, status: 'CANCELLED' as const, label: label(), reason }, ...s.history].slice(0, 200) };
      }),
    [],
  );

  const modify = useCallback((id: string, patch: Partial<Pick<PendingOrder, 'price' | 'trigger' | 'lots'>>) => setStore((s) => ({ ...s, pending: s.pending.map((p) => (p.id === id ? { ...p, ...patch } : p)) })), []);

  /** Protect an open position with a stop-loss and/or target (OCO), in premium points. */
  const protect = useCallback(
    (key: string, b: BracketSpec) => {
      const l = labRef.current;
      const p = l.account.positions[key];
      if (!p) return;
      const u = p.underlying as Underlying;
      const ltp = ltpAt(l.idx, p.strike, p.kind, u) ?? p.avgPrice;
      setStore((s) => ({ ...s, pending: s.pending.filter((o) => !(o.tag !== 'entry' && orderKey(o) === p.key)) }));
      attachExits(p.strike, p.kind, p.qty > 0 ? 'BUY' : 'SELL', Math.abs(p.qty) / lotSizeOf(u), ltp, b, u, p.expiry);
      l.flash('ok', `Stop-loss / target set on ${u} ${p.strike} ${p.kind}`);
    },
    [attachExits],
  );

  const clear = useCallback(() => setStore(empty()), []);

  // The engine: on every replay tick (and after every fill) evaluate one pending order.
  useEffect(() => {
    const l = labRef.current;
    for (const o of store.pending) {
      const u = o.underlying ?? 'NIFTY';
      if (o.expiry && l.timeline.isExpired(u, o.expiry, l.idx)) {
        cancel(o.id, 'Contract expired');
        return;
      }
      if (o.expiry && o.expiry !== expiryAt(l.idx, u)) continue;
      if (o.tag !== 'entry') {
        const pos = l.account.positions[orderKey(o)];
        const needSign = o.side === 'SELL' ? 1 : -1;
        if (!pos || Math.sign(pos.qty) !== needSign) {
          cancel(o.id, 'Position already closed');
          return;
        }
      }
      if (l.idx <= o.placedAt) continue;
      const ltp = ltpAt(l.idx, o.strike, o.kind, u);
      if (ltp == null) continue;
      const { fill, triggered } = check(o, ltp);
      if (!fill) {
        if (triggered && !o.triggered) setStore((s) => ({ ...s, pending: s.pending.map((p) => (p.id === o.id ? { ...p, triggered: true } : p)) }));
        continue;
      }
      let lots = o.lots;
      if (o.tag !== 'entry') {
        const pos = l.account.positions[orderKey(o)];
        lots = Math.min(lots, Math.abs(pos.qty) / lotSizeOf(u));
      }
      const ok = l.placeOrder(o.strike, o.kind, o.side, lots, u);
      setStore((s) => {
        const siblings = o.oco ? s.pending.filter((p) => p.oco === o.oco && p.id !== o.id) : [];
        const ev: OrderEvent = { ...o, lots, status: ok ? 'COMPLETE' : 'REJECTED', label: label(), fillPrice: ok ? ltp : undefined, reason: ok ? (o.tag === 'stoploss' ? 'Stop-loss hit' : o.tag === 'target' ? 'Target hit' : undefined) : 'Rejected by risk check' };
        const cancelled: OrderEvent[] = ok ? siblings.map((p) => ({ ...p, status: 'CANCELLED' as const, label: ev.label, reason: 'OCO: other leg filled' })) : [];
        return {
          ...s,
          pending: s.pending.filter((p) => p.id !== o.id && !(ok && siblings.includes(p))),
          history: [...cancelled, ev, ...s.history].slice(0, 200),
        };
      });
      if (ok && o.tag === 'entry' && o.bracket) attachExits(o.strike, o.kind, o.side, lots, ltp, o.bracket, u, o.expiry ?? expiryAt(l.idx, u));
      return; // one fill per pass: the account must update before the next order is evaluated
    }
  }, [lab.idx, lab.account, store.pending, cancel, attachExits]);

  return { pending: store.pending, history: store.history, submit, cancel, modify, protect, clear, record };
}

export type OrderManager = ReturnType<typeof useOrderManager>;
