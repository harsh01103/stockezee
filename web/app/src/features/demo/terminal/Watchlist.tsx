import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { OptionKind } from '../lib/blackScholes';
import type { Side } from '../lib/paper';
import { getTimeline, ltpAt, spotAt } from '../lib/replay';
import { UNDERLYING_LABEL, UNDERLYINGS } from '../lib/timeline';
import type { DemoLab } from '../useDemoLab';
import { sessionOpenLtp } from './analytics';
import { Tick } from './Tick';

export const parseKey = (k: string) => ({ strike: Number(k.slice(0, -2)), kind: k.slice(-2) as OptionKind });

function Spark({ strike, kind, idx }: { strike: number; kind: OptionKind; idx: number }) {
  const pts = useMemo(() => {
    const out: number[] = [];
    for (let i = Math.max(getTimeline().dayStart(idx), idx - 60); i <= idx; i++) {
      const v = ltpAt(i, strike, kind);
      if (v != null) out.push(v);
    }
    return out;
  }, [strike, kind, idx]);
  if (pts.length < 2) return <span className="h-5 w-14" />;
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * 56).toFixed(1)},${(18 - ((v - lo) / (hi - lo || 1)) * 16).toFixed(1)}`).join(' ');
  const up = pts[pts.length - 1] >= pts[0];
  return <svg viewBox="0 0 56 20" className="h-5 w-14" aria-hidden><path d={d} fill="none" stroke={up ? '#26d29a' : '#f4617f'} strokeWidth={1.4} /></svg>;
}

interface Props {
  lab: DemoLab;
  keys: string[];
  onRemove: (k: string) => void;
  onAdd: (k: string) => void;
  onTrade: (strike: number, kind: OptionKind, side: Side) => void;
  chartKey: string | null;
  onChart: (k: string | null) => void;
}

export function Watchlist({ lab, keys, onRemove, onAdd, onTrade, chartKey, onChart }: Props) {
  const [adding, setAdding] = useState(false);
  const [strike, setStrike] = useState(String(lab.atm));
  const [kind, setKind] = useState<OptionKind>('CE');

  return (
    <div className="term-panel flex h-full flex-col overflow-hidden" data-testid="watchlist">
      <div className="term-head">
        <span className="term-label">Watchlist</span>
        <button type="button" className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold text-white/60 hover:bg-white/10 hover:text-white" onClick={() => setAdding(!adding)} aria-expanded={adding}><Plus className="h-3.5 w-3.5" /> Add</button>
      </div>
      {adding && (
        <div className="flex items-center gap-1.5 border-b border-white/[0.06] p-2">
          <select value={strike} onChange={(e) => setStrike(e.target.value)} className="num min-w-0 flex-1 rounded border border-white/10 bg-black/40 px-1.5 py-1 text-xs text-white" aria-label="Strike">
            {lab.chain.map((r) => <option key={r.strike} value={r.strike}>{r.strike}{r.strike === lab.atm ? ' (ATM)' : ''}</option>)}
          </select>
          <select value={kind} onChange={(e) => setKind(e.target.value as OptionKind)} className="rounded border border-white/10 bg-black/40 px-1.5 py-1 text-xs text-white" aria-label="Type"><option>CE</option><option>PE</option></select>
          <button type="button" className="rounded bg-emerald-400 px-2 py-1 text-xs font-bold text-[#04130b]" onClick={() => { onAdd(`${strike}${kind}`); setAdding(false); }}>Add</button>
        </div>
      )}
      {UNDERLYINGS.map((u) => {
        const active = u === lab.underlying;
        const px = spotAt(lab.idx, u);
        const open = lab.day[u]?.open ?? px;
        const chg = open ? ((px - open) / open) * 100 : 0;
        return (
          <button key={u} type="button" data-testid={`watch-index-${u}`} onClick={() => (active ? onChart(null) : lab.setUnderlying(u))} className={`flex items-center justify-between border-b border-white/[0.05] px-3 py-2 text-left hover:bg-white/[0.03] ${active && chartKey == null ? 'bg-white/[0.05]' : ''}`}>
            <div><div className="text-[0.8125rem] font-semibold text-white">{UNDERLYING_LABEL[u]}</div><div className="text-caption text-white/35">INDEX{active ? ' · trading' : ' · click to switch'}</div></div>
            <div className="text-right"><Tick value={px} className="text-[0.8125rem] font-semibold text-white" /><div className={`num text-caption ${chg >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{chg >= 0 ? '+' : ''}{chg.toFixed(2)}%</div></div>
          </button>
        );
      })}
      <ul className="term-scroll flex-1 overflow-y-auto">
        {keys.map((k) => {
          const { strike: s, kind: kd } = parseKey(k);
          const ltp = ltpAt(lab.idx, s, kd);
          const open = sessionOpenLtp(s, kd, lab.idx);
          const chg = ltp != null && open ? ((ltp - open) / open) * 100 : null;
          const held = lab.account.positions[lab.contractKey(s, kd)];
          return (
            <li key={k} className={`group relative border-b border-white/[0.04] ${chartKey === k ? 'bg-white/[0.05]' : ''}`}>
              <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-white/[0.03]" onClick={() => { lab.select(s, kd); onChart(k); }}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[0.8125rem] font-semibold text-white">{s} <span className={kd === 'CE' ? 'text-emerald-300' : 'text-rose-300'}>{kd}</span>{held && <span className={`rounded px-1 text-micro font-bold ${held.qty > 0 ? 'bg-sky-500/20 text-sky-200' : 'bg-orange-500/20 text-orange-200'}`}>{held.qty > 0 ? '+' : ''}{held.qty}</span>}</div>
                  <div className="text-caption text-white/35">{s === lab.atm ? 'ATM · ' : ''}{lab.underlying === 'NIFTY' ? '' : 'BANK · '}{lab.expiry.slice(5)}{ltp == null ? ' · not listed today' : ''}</div>
                </div>
                <Spark strike={s} kind={kd} idx={lab.idx} />
                <div className="w-16 text-right">
                  <Tick value={ltp} className="text-[0.8125rem] font-semibold text-white" />
                  <div className={`num text-caption ${chg == null ? 'text-white/30' : chg >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{chg == null ? '–' : `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%`}</div>
                </div>
              </button>
              <div className="absolute right-2 top-1/2 hidden -translate-y-1/2 gap-1 rounded-md bg-[#0e131b] p-0.5 shadow-lg group-hover:flex">
                <button type="button" onClick={() => onTrade(s, kd, 'BUY')} className="rounded bg-sky-500 px-2 py-1 text-caption font-bold text-white" aria-label={`Buy ${s} ${kd}`}>B</button>
                <button type="button" onClick={() => onTrade(s, kd, 'SELL')} className="rounded bg-orange-500 px-2 py-1 text-caption font-bold text-white" aria-label={`Sell ${s} ${kd}`}>S</button>
                <button type="button" onClick={() => onRemove(k)} className="rounded bg-white/10 px-1.5 py-1 text-white/70" aria-label={`Remove ${s} ${kd}`}><X className="h-3 w-3" /></button>
              </div>
            </li>
          );
        })}
        {keys.length === 0 && <li className="p-4 text-xs text-white/40">Empty. Add contracts with + or the ☆ in the option chain.</li>}
      </ul>
    </div>
  );
}
