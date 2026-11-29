import { cloneElement, useMemo, useState } from 'react';
import type { OptionKind } from '../lib/blackScholes';
import type { Side } from '../lib/paper';
import type { ChainLeg, ChainRow } from '../lib/replay';
import type { DemoLab } from '../useDemoLab';
import { UNDERLYING_LABEL } from '../lib/timeline';
import { compact, maxPain, openOi, sessionOpenLtp } from './analytics';
import { Tick } from './Tick';

type Mode = 'oi' | 'greeks' | 'book';

function pctChg(strike: number, kind: OptionKind, ltp: number | null, idx: number) {
  const o = sessionOpenLtp(strike, kind, idx);
  return o && ltp != null ? ((ltp - o) / o) * 100 : null;
}

interface Props {
  lab: DemoLab;
  onTrade: (strike: number, kind: OptionKind, side: Side) => void;
  watch: Set<string>;
  onToggleWatch: (key: string) => void;
}

export function ProOptionChain({ lab, onTrade, watch, onToggleWatch }: Props) {
  const [mode, setMode] = useState<Mode>('oi');
  const [span, setSpan] = useState<number>(8);
  const atmIdx = lab.chain.findIndex((r) => r.isAtm);
  const rows = useMemo(() => (span >= 99 ? lab.chain : lab.chain.slice(Math.max(0, atmIdx - span), atmIdx + span + 1)), [lab.chain, atmIdx, span]);
  const maxOi = Math.max(1, ...rows.flatMap((r) => [r.ce.oi, r.pe.oi]));
  const mp = useMemo(() => maxPain(lab.chain).strike, [lab.chain]);
  const maxCe = rows.reduce((a, r) => (r.ce.oi > a.ce.oi ? r : a), rows[0])?.strike;
  const maxPe = rows.reduce((a, r) => (r.pe.oi > a.pe.oi ? r : a), rows[0])?.strike;
  const spotAfter = rows.findIndex((r) => r.strike > lab.spot);

  const cols = mode === 'oi' ? ['OI', 'OI chg', 'IV', 'Δ', 'Chg%', 'LTP'] : mode === 'book' ? ['OI', 'Spread', 'Bid', 'Ask', 'Chg%', 'LTP'] : ['Vega', 'Θ', 'Γ', 'Δ', 'IV', 'LTP'];
  const grid = 'grid grid-cols-[repeat(6,minmax(0,1fr))_92px_repeat(6,minmax(0,1fr))]';

  const cells = (r: ChainRow, leg: ChainLeg, kind: OptionKind) => {
    const itm = kind === 'CE' ? r.strike < lab.spot : r.strike > lab.spot;
    const active = lab.selected?.strike === r.strike && lab.selected.kind === kind;
    const chg = pctChg(r.strike, kind, leg.ltp, lab.idx);
    const oiChg = leg.oi - openOi(r.strike, kind, lab.idx);
    const spread = leg.bid != null && leg.ask != null ? leg.ask - leg.bid : null;
    const g = leg.greeks;
    const tint = itm ? (kind === 'CE' ? 'bg-emerald-400/[0.04]' : 'bg-rose-400/[0.04]') : '';
    const c = (content: React.ReactNode, extra = '') => <div className={`num truncate px-1.5 text-right ${tint} ${extra}`}>{content}</div>;
    const chgCell = c(chg == null ? '–' : `${chg >= 0 ? '+' : ''}${chg.toFixed(1)}`, chg == null ? 'text-white/30' : chg >= 0 ? 'text-emerald-400' : 'text-rose-400');
    const ltp = (
      <div className={`group/ltp relative px-1 ${tint}`}>
        <button type="button" onClick={() => lab.select(r.strike, kind)} disabled={leg.ltp == null} aria-label={`Select ${kind} at ${leg.ltp ?? 'no price'}`}
          className={`w-full rounded px-1.5 py-1 text-right font-semibold transition-colors disabled:text-white/20 ${active ? 'bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/60' : 'text-white hover:bg-white/[0.08]'}`}>
          <Tick value={leg.ltp} />
        </button>
        {leg.ltp != null && (
          <div className={`pointer-events-none absolute top-1/2 z-10 hidden -translate-y-1/2 gap-1 group-hover/ltp:pointer-events-auto group-hover/ltp:flex ${kind === 'CE' ? 'right-full mr-0.5' : 'left-full ml-0.5'}`}>
            <button type="button" onClick={() => onTrade(r.strike, kind, 'BUY')} className="rounded bg-sky-500 px-1.5 py-0.5 text-caption font-bold text-white shadow" aria-label={`Buy ${r.strike} ${kind}`}>B</button>
            <button type="button" onClick={() => onTrade(r.strike, kind, 'SELL')} className="rounded bg-orange-500 px-1.5 py-0.5 text-caption font-bold text-white shadow" aria-label={`Sell ${r.strike} ${kind}`}>S</button>
            <button type="button" onClick={() => onToggleWatch(`${r.strike}${kind}`)} className="rounded bg-white/15 px-1.5 py-0.5 text-caption font-bold text-white shadow" aria-label="Toggle watchlist">{watch.has(`${r.strike}${kind}`) ? '★' : '☆'}</button>
          </div>
        )}
      </div>
    );
    const oiBar = (
      <div className={`relative px-1.5 text-right ${tint}`}>
        <div className={`absolute inset-y-1 ${kind === 'CE' ? 'right-0' : 'left-0'} rounded-sm ${kind === 'CE' ? 'bg-emerald-400/15' : 'bg-rose-400/15'}`} style={{ width: `${(leg.oi / maxOi) * 100}%` }} />
        <span className={`num relative ${r.strike === (kind === 'CE' ? maxCe : maxPe) ? 'font-bold text-white' : 'text-white/60'}`}>{compact(leg.oi)}</span>
      </div>
    );
    const list =
      mode === 'oi'
        ? [oiBar, c(oiChg === 0 ? '0' : `${oiChg > 0 ? '+' : '−'}${compact(Math.abs(oiChg))}`, oiChg > 0 ? 'text-emerald-300/80' : oiChg < 0 ? 'text-rose-300/80' : 'text-white/35'), c(leg.iv != null ? (leg.iv * 100).toFixed(1) : '–', 'text-white/55'), c(g ? g.delta.toFixed(2) : '–', 'text-white/55'), chgCell, ltp]
        : mode === 'book'
        ? [oiBar, c(spread != null ? spread.toFixed(2) : '–', 'text-white/45'), c(leg.bid != null ? leg.bid.toFixed(2) : '–', 'text-sky-300/90'), c(leg.ask != null ? leg.ask.toFixed(2) : '–', 'text-orange-300/90'), chgCell, ltp]
        : [c(g ? g.vega.toFixed(2) : '–', 'text-white/55'), c(g ? g.theta.toFixed(2) : '–', 'text-rose-300/80'), c(g ? g.gamma.toFixed(4) : '–', 'text-white/55'), c(g ? g.delta.toFixed(2) : '–', 'text-white/70'), c(leg.iv != null ? (leg.iv * 100).toFixed(1) : '–', 'text-white/55'), ltp];
    return (kind === 'CE' ? list : [...list].reverse()).map((el, i) => cloneElement(el, { key: `${kind}-${i}` }));
  };

  const head = 'px-1.5 text-right text-caption font-semibold uppercase tracking-wider text-white/35';
  return (
    <div data-testid="option-chain">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-3 py-2 text-xs">
        <div className="flex rounded-md border border-white/10 p-0.5" role="group" aria-label="Chain columns">
          {(['oi', 'book', 'greeks'] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`rounded px-2 py-0.5 font-semibold ${mode === m ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white'}`}>{m === 'oi' ? 'LTP & OI' : m === 'book' ? 'Bid / Ask' : 'Greeks'}</button>)}
        </div>
        <div className="flex rounded-md border border-white/10 p-0.5" role="group" aria-label="Strikes shown">
          {[[5, '±5'], [8, '±8'], [99, 'All']].map(([v, t]) => <button key={v} type="button" aria-pressed={span === v} onClick={() => setSpan(v as number)} className={`rounded px-2 py-0.5 font-semibold ${span === v ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white'}`}>{t}</button>)}
        </div>
        <span className="ml-auto text-white/40">Max pain <b className="num text-amber-300">{mp}</b> · Chg vs session open · hover a price for B / S</span>
      </div>
      <div className="term-scroll max-h-[520px] overflow-auto">
        <div className="min-w-[760px] text-xs">
          <div className={`${grid} sticky top-0 z-20 border-b border-white/[0.06] bg-[#0e131b] py-1.5`}>
            <div className="col-span-6 pb-1 text-center text-caption font-bold uppercase tracking-[0.2em] text-emerald-300/70">Calls</div>
            <div />
            <div className="col-span-6 pb-1 text-center text-caption font-bold uppercase tracking-[0.2em] text-rose-300/70">Puts</div>
            {cols.map((h) => <div key={`c${h}`} className={head}>{h}</div>)}
            <div className="text-center text-caption font-semibold uppercase tracking-wider text-white/60">Strike</div>
            {[...cols].reverse().map((h) => <div key={`p${h}`} className={head}>{h}</div>)}
          </div>
          {rows.flatMap((r, n) => [
              n === spotAfter && n > 0 ? (
                <div key="spot-line" className="relative h-0">
                  <div className="absolute inset-x-0 -top-px z-10 h-0.5 bg-sky-400/70" />
                  <span className="num absolute left-1/2 -top-2.5 z-10 -translate-x-1/2 rounded bg-sky-500 px-2 py-px text-caption font-bold text-white shadow">{lab.underlying} {lab.spot.toFixed(2)}</span>
                </div>
              ) : null,
              <div key={r.strike} className={`${grid} items-center border-b border-white/[0.03] py-[3px] ${r.isAtm ? 'bg-amber-400/[0.05]' : ''}`}>
                {cells(r, r.ce, 'CE')}
                <div className={`num text-center font-bold ${r.isAtm ? 'text-amber-300' : 'text-white/85'}`}>
                  {r.strike}
                  <div className="flex justify-center gap-1 text-micro font-semibold tracking-wider">
                    {r.isAtm && <span className="text-amber-300/80">ATM</span>}
                    {r.strike === mp && <span className="text-fuchsia-300/80">MAX PAIN</span>}
                  </div>
                </div>
                {cells(r, r.pe, 'PE')}
              </div>,
          ])}
        </div>
      </div>
      {rows.length === 0 && <p className="px-3 py-6 text-center text-sm text-white/40">Loading the recorded chain for {lab.dateLabel}…</p>}
      <p className="border-t border-white/[0.05] px-3 py-2 text-xs text-white/35">{UNDERLYING_LABEL[lab.underlying]} · expiry {lab.expiry} · recorded last price, best bid / ask and OI at {lab.dateLabel} {lab.time} IST. Shaded = in the money. Bold OI = highest call (resistance) / put (support) open interest.</p>
    </div>
  );
}
