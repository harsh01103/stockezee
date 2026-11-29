import { useEffect, useState } from 'react';
import { Info, ShieldCheck } from 'lucide-react';
import { orderCharges, SHORT_MARGIN_RATE, type Side } from '../lib/paper';
import { daysLeft } from '../lib/replay';
import type { DemoLab } from '../useDemoLab';
import { inr, sessionOpenLtp } from './analytics';
import { Tick } from './Tick';
import type { OrderManager, OrderType } from './useOrderManager';

const TYPES: { id: OrderType; label: string; help: string }[] = [
  { id: 'MARKET', label: 'Market', help: 'Fills immediately at the current recorded price.' },
  { id: 'LIMIT', label: 'Limit', help: 'Fills only at your price or better. Rests in the order book until then.' },
  { id: 'SL', label: 'SL', help: 'Stop-loss limit: when the trigger is hit, a limit order at your price is placed.' },
  { id: 'SL-M', label: 'SL-M', help: 'Stop-loss market: when the trigger is hit, it fills at market.' },
];

export function OrderWindow({ lab, om, side, setSide }: { lab: DemoLab; om: OrderManager; side: Side; setSide: (s: Side) => void }) {
  const [type, setType] = useState<OrderType>('MARKET');
  const [lots, setLots] = useState(1);
  const [price, setPrice] = useState('');
  const [trigger, setTrigger] = useState('');
  const [bracketOn, setBracketOn] = useState(false);
  const [slPts, setSlPts] = useState('');
  const [tgtPts, setTgtPts] = useState('');
  const sel = lab.selectedLeg;
  const ltp = sel?.leg.ltp ?? null;
  const key = sel ? lab.contractKey(sel.strike, sel.kind) : '';

  // Sensible defaults whenever the contract changes.
  useEffect(() => {
    if (ltp == null) return;
    setPrice(ltp.toFixed(2));
    setTrigger((side === 'BUY' ? ltp * 1.05 : ltp * 0.95).toFixed(2));
    setSlPts((Math.max(1, ltp * 0.25)).toFixed(1));
    setTgtPts((Math.max(2, ltp * 0.5)).toFixed(1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!sel) {
    return (
      <div className="term-panel p-4" data-testid="order-ticket">
        <div className="term-label mb-2">Order window</div>
        <p className="text-sm leading-relaxed text-white/60">Select a contract from the option chain or your watchlist. Hover any price and press <b className="text-sky-300">B</b> to buy or <b className="text-orange-300">S</b> to sell. The <span className="font-semibold text-amber-300">ATM</span> strike ({lab.atm}) is the usual starting point.</p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-white/45">
          <div className="rounded-md border border-white/[0.06] p-2"><kbd className="rounded bg-white/10 px-1">B</kbd> / <kbd className="rounded bg-white/10 px-1">S</kbd> buy / sell selected</div>
          <div className="rounded-md border border-white/[0.06] p-2"><kbd className="rounded bg-white/10 px-1">Space</kbd> play / pause</div>
        </div>
      </div>
    );
  }

  const qty = lots * lab.lotSize;
  const px = type === 'MARKET' || type === 'SL-M' ? (ltp ?? 0) : Number(price) || 0;
  const turnover = px * qty;
  const charges = orderCharges(side, turnover);
  const position = lab.account.positions[key];
  const closing = position && Math.sign(position.qty) === (side === 'BUY' ? -1 : 1);
  const margin = side === 'SELL' && !closing ? lab.spot * qty * SHORT_MARGIN_RATE : 0;
  const required = side === 'BUY' ? turnover + charges : margin;
  const breakeven = sel.kind === 'CE' ? sel.strike + px : sel.strike - px;
  const open = sessionOpenLtp(sel.strike, sel.kind, lab.idx);
  const bid = sel.leg.bid;
  const ask = sel.leg.ask;
  const spread = bid != null && ask != null ? ask - bid : null;
  const chg = ltp != null && open ? ltp - open : 0;
  const g = sel.leg.greeks;
  const sl = Number(slPts) || 0;
  const tgt = Number(tgtPts) || 0;
  const dir = side === 'BUY' ? 1 : -1;
  const buy = side === 'BUY';

  const submit = () => {
    const ok = om.submit({
      strike: sel.strike, kind: sel.kind, side, lots, type,
      price: type === 'LIMIT' || type === 'SL' ? Number(price) : undefined,
      trigger: type === 'SL' || type === 'SL-M' ? Number(trigger) : undefined,
      bracket: bracketOn && !closing ? { sl, target: tgt } : undefined,
    });
    if (ok) setBracketOn(false);
  };

  const num = (v: string, set: (s: string) => void, label: string, testId?: string) => (
    <label className="block">
      <span className="term-label">{label}</span>
      <input value={v} onChange={(e) => set(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" data-testid={testId} className="num mt-1 w-full rounded-md border border-white/10 bg-black/30 px-2.5 py-1.5 text-sm text-white focus:border-sky-400/60 focus:outline-none" />
    </label>
  );

  return (
    <div className="term-panel overflow-hidden" data-testid="order-ticket">
      <div className={`flex items-center justify-between px-3 py-2.5 ${buy ? 'bg-sky-500/90' : 'bg-orange-500/90'}`}>
        <div className="min-w-0">
          <div className="truncate text-[0.8125rem] font-bold text-white">{buy ? 'Buy' : 'Sell'} {lab.underlying} {sel.strike} {sel.kind}</div>
          <div className="text-xs text-white/80">{lab.expiry.slice(8)} {new Date(`${lab.expiry}T00:00:00Z`).toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }).toUpperCase()} expiry{lab.expiry === lab.date ? ' · expires today' : ''} · NFO</div>
        </div>
        <div className="flex rounded-full bg-black/25 p-0.5" role="group" aria-label="Side">
          {(['BUY', 'SELL'] as const).map((s) => (
            <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)} className={`rounded-full px-3 py-1 text-xs font-bold ${side === s ? 'bg-white text-black' : 'text-white/80'}`}>{s === 'BUY' ? 'Buy' : 'Sell'}</button>
          ))}
        </div>
      </div>

      <div className="flex items-end justify-between border-b border-white/[0.06] px-3 py-2">
        <div>
          <div className="term-label">LTP</div>
          <Tick value={ltp} className="text-xl font-bold text-white" testId="ticket-ltp" />
        </div>
        <div className={`num text-right text-xs font-semibold ${chg >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{chg >= 0 ? '+' : ''}{chg.toFixed(2)}<div className="text-caption">{open ? `${((chg / open) * 100).toFixed(2)}%` : ''}</div></div>
      </div>

      <div className="space-y-3 p-3">
        <div className="grid grid-cols-4 gap-1 rounded-md bg-black/30 p-0.5" role="tablist" aria-label="Order type">
          {TYPES.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={type === t.id} title={t.help} onClick={() => setType(t.id)} data-testid={`otype-${t.id}`}
              className={`rounded px-1 py-1.5 text-xs font-bold transition-colors ${type === t.id ? 'bg-white/15 text-white' : 'text-white/45 hover:text-white'}`}>{t.label}</button>
          ))}
        </div>
        <p className="-mt-1 text-xs leading-snug text-white/40">{TYPES.find((t) => t.id === type)!.help}</p>

        <div>
          <div className="flex items-center justify-between">
            <label className="term-label" htmlFor="lots">Lots <span className="normal-case tracking-normal text-white/30">· {qty} qty</span></label>
            <div className="flex items-center gap-1">
              <button type="button" className="h-7 w-7 rounded-md border border-white/10 text-white/70 hover:bg-white/10" aria-label="Fewer lots" onClick={() => setLots(Math.max(1, lots - 1))}>−</button>
              <input id="lots" className="num h-7 w-12 rounded-md border border-white/10 bg-black/30 text-center text-sm text-white" value={lots} onChange={(e) => setLots(Math.max(1, Math.min(50, Math.floor(Number(e.target.value)) || 1)))} inputMode="numeric" />
              <button type="button" className="h-7 w-7 rounded-md border border-white/10 text-white/70 hover:bg-white/10" aria-label="More lots" onClick={() => setLots(Math.min(50, lots + 1))}>+</button>
            </div>
          </div>
          <div className="mt-1.5 flex gap-1">
            {[1, 2, 5, 10].map((n) => <button key={n} type="button" onClick={() => setLots(n)} className={`flex-1 rounded border py-0.5 text-caption font-semibold ${lots === n ? 'border-white/30 text-white' : 'border-white/[0.07] text-white/40 hover:text-white'}`}>{n}</button>)}
          </div>
        </div>

        {(type !== 'MARKET') && (
          <div className="grid grid-cols-2 gap-2">
            {(type === 'LIMIT' || type === 'SL') && num(price, setPrice, 'Limit price', 'limit-price')}
            {(type === 'SL' || type === 'SL-M') && num(trigger, setTrigger, 'Trigger price', 'trigger-price')}
          </div>
        )}

        {!closing && (
          <div className="rounded-md border border-white/[0.07] bg-black/20">
            <label className="flex cursor-pointer items-center justify-between px-2.5 py-2 text-xs font-semibold text-white/80">
              <span className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> Attach stop-loss & target</span>
              <input type="checkbox" checked={bracketOn} onChange={(e) => setBracketOn(e.target.checked)} className="h-4 w-4 accent-emerald-400" data-testid="bracket-toggle" />
            </label>
            {bracketOn && (
              <div className="space-y-2 border-t border-white/[0.06] p-2.5">
                <div className="grid grid-cols-2 gap-2">
                  {num(slPts, setSlPts, 'Stop-loss (pts)', 'sl-points')}
                  {num(tgtPts, setTgtPts, 'Target (pts)', 'target-points')}
                </div>
                <div className="num grid grid-cols-2 gap-2 text-xs">
                  <div className="text-rose-300">SL @ {sl ? Math.max(0.05, px - dir * sl).toFixed(2) : '–'} <span className="text-white/35">({sl ? inr(sl * qty) : '–'})</span></div>
                  <div className="text-right text-emerald-300">Tgt @ {tgt ? (px + dir * tgt).toFixed(2) : '–'} <span className="text-white/35">({tgt ? inr(tgt * qty) : '–'})</span></div>
                </div>
                {sl > 0 && tgt > 0 && <div className="text-xs text-white/45">Risk : reward = <b className="text-white/80">1 : {(tgt / sl).toFixed(2)}</b>. Exits are one-cancels-other.</div>}
              </div>
            )}
          </div>
        )}

        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <dt className="text-white/45">{closing ? 'Closes position' : buy ? 'Premium' : 'Premium received'}</dt><dd className="num text-right text-white">{inr(turnover, 2)}</dd>
          {margin > 0 && <><dt className="text-white/45">Margin blocked</dt><dd className="num text-right text-white">{inr(margin)}</dd></>}
          <dt className="text-white/45">Charges (est.)</dt><dd className="num text-right text-white">{inr(charges, 2)}</dd>
          <dt className="text-white/45">Breakeven at expiry</dt><dd className="num text-right text-white">{breakeven.toFixed(0)}</dd>
          <dt className="text-white/45">Available cash</dt><dd className={`num text-right ${required > lab.account.cash ? 'text-rose-300' : 'text-white'}`}>{inr(lab.account.cash)}</dd>
        </dl>

        {g && (
          <div className="grid grid-cols-4 gap-1 rounded-md border border-white/[0.06] bg-black/25 p-1.5 text-center" aria-label="Greeks">
            {[['Δ', (g.delta * qty).toFixed(0), `Position delta (₹ per ${lab.underlying} point)`], ['Γ', (g.gamma * qty).toFixed(2), 'Gamma × quantity'], ['Θ/day', (g.theta * qty).toFixed(0), 'Time decay per day in ₹'], ['Vega', (g.vega * qty).toFixed(0), '₹ per 1-pt IV change']].map(([s, v, t]) => (
              <div key={s} title={t}><div className="text-micro font-semibold uppercase tracking-wider text-white/35">{s}</div><div className="num text-xs font-semibold text-white">{v}</div></div>
            ))}
          </div>
        )}

        {side === 'SELL' && !closing && <p className="rounded-md border border-amber-400/25 bg-amber-400/[0.08] p-2 text-xs leading-relaxed text-amber-100/90">Writing an option: you collect the premium but the loss can be far larger. Margin is blocked first.</p>}
        {daysLeft(lab.idx) < 8 && buy && !closing && <p className="flex items-start gap-1.5 text-xs text-white/40"><Info className="mt-0.5 h-3 w-3 shrink-0" />{daysLeft(lab.idx).toFixed(1)} days to expiry: theta costs this order about ₹{g ? Math.abs(g.theta * qty).toFixed(0) : '–'} a day.</p>}

        <button type="button" onClick={submit} disabled={ltp == null} data-testid="place-order"
          className={`w-full rounded-md py-2.5 text-sm font-bold text-white shadow-lg transition-colors disabled:opacity-40 ${buy ? 'bg-sky-500 hover:bg-sky-400' : 'bg-orange-500 hover:bg-orange-400'}`}>
          {buy ? 'Buy' : 'Sell'} {lots} lot{lots > 1 ? 's' : ''} {type === 'MARKET' ? 'at market' : `· ${type}`}
        </button>

        <div className="rounded-md border border-white/[0.06]" data-testid="top-of-book">
          <div className="flex items-center justify-between px-2.5 py-1.5 text-xs font-semibold text-white/60">Top of book <span className="text-caption font-normal text-white/30">recorded best bid / ask</span></div>
          <div className="num grid grid-cols-3 border-t border-white/[0.06] text-center text-xs">
            <div className="bg-sky-400/[0.06] py-1.5"><div className="text-micro uppercase tracking-wider text-white/35">Bid</div><div className="font-semibold text-sky-300" data-testid="book-bid">{bid != null ? bid.toFixed(2) : '–'}</div></div>
            <div className="py-1.5"><div className="text-micro uppercase tracking-wider text-white/35">Spread</div><div className="text-white/70">{spread != null ? spread.toFixed(2) : '–'}</div></div>
            <div className="bg-orange-400/[0.06] py-1.5"><div className="text-micro uppercase tracking-wider text-white/35">Ask</div><div className="font-semibold text-orange-300" data-testid="book-ask">{ask != null ? ask.toFixed(2) : '–'}</div></div>
          </div>
          <p className="border-t border-white/[0.06] px-2.5 py-1.5 text-caption leading-snug text-white/35">Best bid and ask as recorded from the exchange feed this minute. Paper orders fill at the recorded last price.</p>
        </div>
      </div>
    </div>
  );
}
