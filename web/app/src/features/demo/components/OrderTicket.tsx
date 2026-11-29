import { useState } from 'react';
import { LOT_SIZE, daysLeft } from '../lib/replay';
import { orderCharges, SHORT_MARGIN_RATE, type Side } from '../lib/paper';
import type { DemoLab } from '../useDemoLab';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;

export function OrderTicket({ lab }: { lab: DemoLab }) {
  const [side, setSide] = useState<Side>('BUY');
  const [lots, setLots] = useState(1);
  const sel = lab.selectedLeg;

  if (!sel) {
    return (
      <div className="panel p-4" data-testid="order-ticket">
        <div className="eyebrow mb-2">Order ticket</div>
        <p className="text-sm text-white/60">Pick a price in the option chain to start. Tip: the <span className="font-semibold text-amber-300">ATM</span> row ({lab.atm}) is the usual first choice. It reacts the most to the market while staying affordable.</p>
      </div>
    );
  }

  const ltp = sel.leg.ltp;
  const qty = lots * LOT_SIZE;
  const turnover = (ltp ?? 0) * qty;
  const charges = orderCharges(side, turnover);
  const breakeven = ltp == null ? null : sel.kind === 'CE' ? sel.strike + ltp : sel.strike - ltp;
  const g = sel.leg.greeks;
  const margin = lab.spot * qty * SHORT_MARGIN_RATE;

  return (
    <div className="panel" data-testid="order-ticket">
      <div className="panel-head">
        <div>
          <div className="eyebrow">Order ticket</div>
          <div className="mt-0.5 text-sm font-bold text-white">NIFTY {sel.strike} {sel.kind} <span className="font-normal text-white/45">· 30 Jun</span></div>
        </div>
        <div className="text-right">
          <div className="eyebrow">LTP</div>
          <div className="num text-lg font-bold text-white" data-testid="ticket-ltp">{ltp == null ? '–' : inr(ltp)}</div>
        </div>
      </div>

      <div className="space-y-4 p-4">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Side">
          {(['BUY', 'SELL'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={side === s}
              onClick={() => setSide(s)}
              className={`rounded-lg border py-2 text-sm font-bold transition-colors ${side === s ? (s === 'BUY' ? 'border-sky-400/60 bg-sky-500/20 text-sky-100' : 'border-orange-400/60 bg-orange-500/20 text-orange-100') : 'border-white/10 text-white/55 hover:text-white'}`}
            >
              {s === 'BUY' ? 'Buy' : 'Sell (write)'}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between">
          <label className="text-xs text-white/60" htmlFor="lots">Lots <span className="text-white/35">(1 lot = {LOT_SIZE} units)</span></label>
          <div className="flex items-center gap-1">
            <button type="button" className="btn-ghost !px-2.5 !py-1" aria-label="Fewer lots" onClick={() => setLots(Math.max(1, lots - 1))}>−</button>
            <input id="lots" className="num w-12 rounded-md border border-white/10 bg-black/30 py-1 text-center text-sm" value={lots} onChange={(e) => setLots(Math.max(1, Math.min(20, Math.floor(Number(e.target.value)) || 1)))} inputMode="numeric" />
            <button type="button" className="btn-ghost !px-2.5 !py-1" aria-label="More lots" onClick={() => setLots(Math.min(20, lots + 1))}>+</button>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          <dt className="text-white/50">{side === 'BUY' ? 'Premium to pay' : 'Premium received'}</dt><dd className="num text-right text-white">{inr(turnover)}</dd>
          <dt className="text-white/50">Est. charges</dt><dd className="num text-right text-white">{inr(charges)}</dd>
          <dt className="text-white/50">Breakeven at expiry</dt><dd className="num text-right text-white">{breakeven == null ? '–' : breakeven.toFixed(0)}</dd>
          {side === 'BUY' ? (
            <><dt className="text-white/50">Maximum loss</dt><dd className="num text-right text-rose-300">{inr(turnover + charges)}</dd></>
          ) : (
            <><dt className="text-white/50">Margin blocked</dt><dd className="num text-right text-white">{inr(margin)}</dd></>
          )}
        </dl>

        {g && (
          <div className="grid grid-cols-4 gap-2 rounded-lg border border-white/[0.07] bg-black/25 p-2 text-center" aria-label="Greeks">
            {[['Δ', g.delta.toFixed(2), 'Delta'], ['Γ', g.gamma.toFixed(4), 'Gamma'], ['Θ/day', (g.theta * qty).toFixed(0), 'Theta'], ['Vega', (g.vega * qty).toFixed(0), 'Vega']].map(([s, v, n]) => (
              <div key={n} title={`${n} for ${qty} units`}>
                <div className="text-caption font-semibold uppercase tracking-wider text-white/40">{s}</div>
                <div className="num text-xs font-semibold text-white">{v}</div>
              </div>
            ))}
          </div>
        )}
        {side === 'SELL' && <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-2 text-xs leading-relaxed text-amber-100">Writing an option earns a small, capped premium but the loss can be very large. Real brokers block margin first. Here it is simulated, so you can learn the risk safely.</p>}
        {daysLeft(lab.idx) < 8 && side === 'BUY' && <p className="text-xs text-white/45">{daysLeft(lab.idx).toFixed(1)} days to expiry: time decay (theta) works against buyers every day.</p>}

        <button type="button" className={side === 'BUY' ? 'btn-primary w-full !bg-sky-400 !text-[#04101b] hover:!bg-sky-300' : 'btn-danger w-full'} disabled={ltp == null} onClick={() => lab.placeOrder(sel.strike, sel.kind, side, lots)} data-testid="place-order">
          {side === 'BUY' ? 'Buy' : 'Sell'} {lots} lot{lots > 1 ? 's' : ''} at market
        </button>
      </div>
    </div>
  );
}
