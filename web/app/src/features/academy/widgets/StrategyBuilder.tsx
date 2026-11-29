import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { LOT, PRESETS, STEP, atmOf, buildPreset, expectedPnl, metrics, nearestDte, netGreeks, netPremium, theoPremium, timeCurves, type LegKind, type StratLeg } from '../lib/strategy';
import { axisTick, inr, tipStyle } from './ui';

export function MiniSlider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; fmt?: (n: number) => string }) {
  return (
    <label className="flex items-center gap-3 text-xs text-white/60">
      <span className="w-28 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 accent-emerald-400" aria-label={label} />
      <span className="num w-20 shrink-0 text-right text-white">{fmt ? fmt(value) : value}</span>
    </label>
  );
}

interface Props {
  /** Preset ids to offer (defaults to all). */
  presets?: string[];
  initial?: string;
  spot?: number;
  iv?: number;
  dte?: number;
  compact?: boolean;
}

const CURVE_COLOURS = ['#c084fc', '#60a5fa', '#f5b84b'];
const GROUPS = ['Bullish', 'Bearish', 'Neutral', 'Volatile', 'Hedging'] as const;
const groupTone: Record<(typeof GROUPS)[number], string> = { Bullish: 'text-emerald-300', Bearish: 'text-rose-300', Neutral: 'text-amber-300', Volatile: 'text-purple-300', Hedging: 'text-sky-300' };

/**
 * Multi-leg strategy builder: any mix of calls, puts and futures with their own strikes, lots and
 * expiries. Shows the expiry payoff, P&L curves before expiry, net Greeks, breakevens, probability
 * of profit and the model's expected P&L.
 */
export function StrategyBuilder({ presets, initial = 'long-call', spot: spot0 = 23800, iv: iv0 = 0.14, dte: dte0 = 7, compact }: Props) {
  const list = presets ? PRESETS.filter((p) => presets.includes(p.id)) : PRESETS;
  const first = PRESETS.find((p) => p.id === initial) ?? PRESETS[0];
  const [presetId, setPresetId] = useState(first.id);
  const [iv, setIv] = useState(iv0);
  const [dte, setDte] = useState(dte0);
  const [spot, setSpot] = useState(atmOf(spot0));
  const [elapsed, setElapsed] = useState(0);
  const [showTime, setShowTime] = useState(true);
  const [legs, setLegs] = useState<StratLeg[]>(() => buildPreset(first, atmOf(spot0), iv0, dte0));
  const [nextId, setNextId] = useState(10);

  const load = (id: string, s = spot, v = iv, d = dte) => {
    setPresetId(id);
    setLegs(buildPreset(PRESETS.find((p) => p.id === id)!, s, v, d));
    setElapsed(0);
  };
  const preset = PRESETS.find((p) => p.id === presetId);
  const minDte = legs.some((l) => l.kind !== 'FUT') ? nearestDte(legs) : 30;
  const el = Math.min(elapsed, minDte);
  const m = { spot, iv, elapsed: el };
  const lo = Math.round(spot * 0.94);
  const hi = Math.round(spot * 1.06);
  const days = showTime ? [el, el + (minDte - el) / 3, el + ((minDte - el) * 2) / 3, minDte] : [el, minDte];
  const rows = legs.length ? timeCurves(legs, iv, lo, hi, days, 120) : [];
  const mt = legs.length ? metrics(legs, m) : null;
  const g = netGreeks(legs.map((l) => ({ ...l, dte: Math.max(0.01, l.dte - el) })), spot, iv);
  const net = netPremium(legs);
  const ev = legs.length ? expectedPnl(legs, spot, iv) : 0;

  const update = (id: number, patch: Partial<StratLeg>) =>
    setLegs((ls) =>
      ls.map((l) => {
        if (l.id !== id) return l;
        const n = { ...l, ...patch };
        if ('strike' in patch || 'kind' in patch || 'dte' in patch) n.premium = theoPremium(n.kind, spot, n.strike, n.dte, iv);
        return n;
      }),
    );
  const strikes = Array.from({ length: 31 }, (_, i) => atmOf(spot) + (i - 15) * STEP);
  const last = days.length - 1;

  return (
    <div className="panel space-y-4 p-4" data-testid="strategy-builder">
      {!compact && (
        <div className="space-y-2">
          {GROUPS.map((grp) => {
            const items = list.filter((p) => p.group === grp);
            if (!items.length) return null;
            return (
              <div key={grp} className="flex flex-wrap items-center gap-1.5">
                <span className={`w-16 text-caption font-bold uppercase tracking-wider ${groupTone[grp]}`}>{grp}</span>
                {items.map((p) => (
                  <button key={p.id} type="button" aria-pressed={presetId === p.id} onClick={() => load(p.id)} className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${presetId === p.id ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-100' : 'border-white/10 text-white/60 hover:text-white'}`}>{p.name}</button>
                ))}
              </div>
            );
          })}
        </div>
      )}
      {compact && list.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {list.map((p) => <button key={p.id} type="button" aria-pressed={presetId === p.id} onClick={() => load(p.id)} className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${presetId === p.id ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-100' : 'border-white/10 text-white/60 hover:text-white'}`}>{p.name}</button>)}
        </div>
      )}
      {preset && <p className="text-[0.8125rem] text-white/60"><b className="text-white">{preset.name}:</b> {preset.view}</p>}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-xs">
          <thead className="text-left text-caption uppercase tracking-wider text-white/35"><tr><th className="py-1">Side</th><th>Type</th><th>Strike</th><th>Lots</th><th>Expiry (days)</th><th className="text-right">Premium</th><th /></tr></thead>
          <tbody>
            {legs.map((l) => (
              <tr key={l.id} className="border-t border-white/[0.05]">
                <td className="py-1.5"><button type="button" onClick={() => update(l.id, { side: l.side === 'BUY' ? 'SELL' : 'BUY' })} className={`w-14 rounded px-2 py-0.5 text-xs font-bold ${l.side === 'BUY' ? 'bg-sky-500/20 text-sky-200' : 'bg-orange-500/20 text-orange-200'}`}>{l.side}</button></td>
                <td><select value={l.kind} onChange={(e) => update(l.id, { kind: e.target.value as LegKind, strike: e.target.value === 'FUT' ? 0 : l.strike || atmOf(spot) })} className="rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-white" aria-label="Leg type"><option value="CE">CE</option><option value="PE">PE</option><option value="FUT">FUT</option></select></td>
                <td>{l.kind === 'FUT' ? <span className="text-white/40">—</span> : <select value={l.strike} onChange={(e) => update(l.id, { strike: Number(e.target.value) })} className="num rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-white" aria-label="Strike">{(strikes.includes(l.strike) ? strikes : [...strikes, l.strike].sort((a, b) => a - b)).map((s) => <option key={s} value={s}>{s}{s === atmOf(spot) ? ' ATM' : ''}</option>)}</select>}</td>
                <td><input type="number" min={1} max={20} value={l.lots} onChange={(e) => update(l.id, { lots: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })} className="num w-14 rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-white" aria-label="Lots" /></td>
                <td>{l.kind === 'FUT' ? <span className="text-white/40">—</span> : <input type="number" min={1} max={400} value={l.dte} onChange={(e) => update(l.id, { dte: Math.max(1, Math.min(400, Number(e.target.value) || 1)) })} className="num w-16 rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-white" aria-label="Days to expiry" />}</td>
                <td className="num text-right text-white">{l.premium.toFixed(2)}</td>
                <td className="text-right"><button type="button" onClick={() => setLegs(legs.filter((x) => x.id !== l.id))} className="rounded p-1 text-white/35 hover:bg-white/10 hover:text-white" aria-label="Remove leg"><Trash2 className="h-3.5 w-3.5" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={() => { setLegs([...legs, { id: nextId, side: 'BUY', kind: 'CE', strike: atmOf(spot), lots: 1, dte, premium: theoPremium('CE', spot, atmOf(spot), dte, iv) }]); setNextId(nextId + 1); }} className="mt-2 inline-flex items-center gap-1 rounded-md border border-dashed border-white/15 px-2.5 py-1 text-xs text-white/60 hover:text-white"><Plus className="h-3.5 w-3.5" /> Add leg</button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <MiniSlider label="NIFTY now" value={spot} min={20000} max={27000} step={50} onChange={(s) => { setSpot(s); load(presetId, s); }} />
        <MiniSlider label="Implied vol" value={Math.round(iv * 100)} min={8} max={45} step={1} onChange={(v) => { setIv(v / 100); load(presetId, spot, v / 100); }} fmt={(v) => `${v}%`} />
        <MiniSlider label="Days to expiry" value={dte} min={1} max={Math.max(60, dte0)} step={1} onChange={(d) => { setDte(d); load(presetId, spot, iv, d); }} fmt={(v) => `${v}d`} />
        <MiniSlider label="Days pass" value={el} min={0} max={minDte} step={0.5} onChange={setElapsed} fmt={(v) => `${v}d`} />
      </div>
      <label className="flex items-center gap-2 text-xs text-white/60"><input type="checkbox" checked={showTime} onChange={(e) => setShowTime(e.target.checked)} className="accent-emerald-400" /> Show P&L curves over time (today → expiry)</label>

      {legs.length > 0 && mt && (
        <>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <defs><linearGradient id="sb-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#26d29a" stopOpacity={0.25} /><stop offset="100%" stopColor="#26d29a" stopOpacity={0.02} /></linearGradient></defs>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="s" type="number" domain={['dataMin', 'dataMax']} tick={axisTick} />
                <YAxis tick={axisTick} width={52} tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`} />
                <Tooltip contentStyle={tipStyle} labelFormatter={(l) => `NIFTY ${l}`} formatter={(v, n) => [inr(Number(v)), String(n)]} />
                <Legend wrapperStyle={{ fontSize: 13 }} />
                <ReferenceLine y={0} stroke="rgba(255,255,255,0.35)" />
                <ReferenceLine x={spot} stroke="#60a5fa" label={{ value: 'Spot', fill: '#60a5fa', fontSize: 12, position: 'top' }} />
                {mt.breakevens.map((b) => <ReferenceLine key={b} x={b} stroke="#f5b84b" strokeDasharray="3 3" />)}
                <Area type="linear" dataKey={`d${last}`} name="At expiry" stroke="#26d29a" fill="url(#sb-fill)" strokeWidth={2.2} isAnimationActive={false} />
                {days.slice(0, last).map((d, j) => (
                  <Line key={j} type="monotone" dataKey={`d${j}`} name={`After ${d.toFixed(1)}d`} stroke={CURVE_COLOURS[j % 3]} strokeWidth={1.5} strokeDasharray={j === 0 ? undefined : '5 3'} dot={false} isAnimationActive={false} />
                ))}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4" data-testid="strategy-metrics">
            {[
              [net >= 0 ? 'Net credit' : 'Net debit', inr(Math.abs(net)), net >= 0 ? 'pos' : 'text-white'],
              ['Max profit', inr(mt.maxProfit), 'pos'],
              ['Max loss', inr(mt.maxLoss), 'neg'],
              ['Breakeven', mt.breakevens.length ? mt.breakevens.join(' / ') : '–', 'text-amber-300'],
              ['Prob. of profit', `${Math.round(mt.pop * 100)}%`, 'text-white'],
              ['Model expected P&L', inr(ev), ev >= 0 ? 'pos' : 'neg'],
              ['Net delta (units)', g.delta.toFixed(1), 'text-white'],
              ['Net gamma', g.gamma.toFixed(3), 'text-white'],
              ['Theta / day', inr(g.theta), g.theta >= 0 ? 'pos' : 'neg'],
              ['Vega (1 pt IV)', inr(g.vega), 'text-white'],
            ].map(([k, v, c]) => (
              <div key={k} className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5"><dt className="eyebrow">{k}</dt><dd className={`num mt-0.5 font-bold ${c}`}>{v}</dd></div>
            ))}
          </dl>
          <p className="text-xs leading-relaxed text-white/40">Premiums are Black-Scholes values at the chosen IV; 1 lot = {LOT} units. Probability of profit and expected P&L assume a lognormal market at that IV with a risk-neutral drift. With fair premiums the expected P&L is close to zero before costs: an edge has to come from your view or from mispricing, not from the shape. Greeks are for the position after the "days pass" slider.</p>
        </>
      )}
    </div>
  );
}
