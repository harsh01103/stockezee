import { spotAt } from '../lib/replay';
import { UNDERLYING_LABEL, UNDERLYINGS } from '../lib/timeline';
import type { DemoLab } from '../useDemoLab';
import { inr, pcr } from './analytics';

interface Item {
  k: string;
  v: string;
  c?: string;
}

/** A scrolling quote strip, like a broker terminal's ticker, built from the recorded prices at the replay clock. */
export function Ticker({ lab }: { lab: DemoLab }) {
  const items: Item[] = [];
  for (const u of UNDERLYINGS) {
    const px = spotAt(lab.idx, u);
    const open = lab.day[u]?.open;
    const chg = open ? ((px - open) / open) * 100 : 0;
    items.push({ k: UNDERLYING_LABEL[u], v: `${px.toFixed(2)} ${chg >= 0 ? '▲' : '▼'} ${Math.abs(chg).toFixed(2)}%`, c: chg >= 0 ? 'text-emerald-400' : 'text-rose-400' });
  }
  const atm = lab.chain.find((r) => r.isAtm);
  if (atm) {
    items.push({ k: `${lab.underlying} ${atm.strike} CE`, v: atm.ce.ltp != null ? atm.ce.ltp.toFixed(2) : '–' });
    items.push({ k: `${lab.underlying} ${atm.strike} PE`, v: atm.pe.ltp != null ? atm.pe.ltp.toFixed(2) : '–' });
    if (atm.ce.ltp != null && atm.pe.ltp != null) items.push({ k: 'ATM straddle', v: (atm.ce.ltp + atm.pe.ltp).toFixed(2) });
  }
  const ratio = pcr(lab.chain);
  if (ratio != null) items.push({ k: 'PCR', v: ratio.toFixed(2) });
  items.push({ k: 'Expiry', v: lab.expiry === lab.date ? 'today' : lab.expiry });
  const last = lab.engine?.events[0];
  if (last) {
    const t = last.trade;
    items.push({ k: 'Engine', v: `${last.type === 'exit' ? 'exited' : t.side === 'BUY' ? 'bought' : 'sold'} ${t.underlying} ${t.strike} ${t.option_type}${last.type === 'exit' ? ` ${inr(t.net_pnl, 0)}` : ''}`, c: 'text-fuchsia-300' });
  }
  items.push({ k: 'Your P&L', v: inr(lab.pnl, 0), c: lab.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400' });

  const row = (aria: boolean) => (
    <div className="flex shrink-0 items-center gap-6 pr-6" aria-hidden={aria || undefined}>
      {items.map((it) => (
        <span key={it.k} className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-white/40">{it.k}</span>
          <span className={`num font-semibold ${it.c ?? 'text-white/85'}`}>{it.v}</span>
        </span>
      ))}
    </div>
  );

  return (
    <div className="term-panel relative overflow-hidden py-1.5 text-xs" data-testid="ticker" aria-label="Market ticker">
      <style>{'@keyframes demo-ticker{from{transform:translateX(0)}to{transform:translateX(-50%)}}@media (prefers-reduced-motion: reduce){.demo-ticker{animation:none!important}}'}</style>
      <div className="demo-ticker flex w-max" style={{ animation: `demo-ticker ${lab.playing ? 40 : 80}s linear infinite` }}>
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
