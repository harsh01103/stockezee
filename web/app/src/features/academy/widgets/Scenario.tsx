import { useMemo, useState } from 'react';
import { PRESETS, atmOf, buildPreset } from '../lib/strategy';
import { extremes, scenarioGrid, spotLadder } from '../lib/scenario';
import { Seg, Slider, Stat, ToolFrame } from './Bits';
import { inr } from './ui';

const cellTone = (v: number, max: number) => {
  const a = Math.min(1, Math.abs(v) / (max || 1));
  return v >= 0 ? `rgba(45,212,160,${0.08 + a * 0.45})` : `rgba(244,97,127,${0.08 + a * 0.45})`;
};

/** Price × days grid of P&L for a strategy, with an IV shift selector. */
export function ScenarioGrid({ initial = 'iron-condor' }: { initial?: string }) {
  const [presetId, setPresetId] = useState(initial);
  const [spot, setSpot] = useState(24000);
  const [iv, setIv] = useState(14);
  const [dte, setDte] = useState(14);
  const [shift, setShift] = useState(0);
  const legs = useMemo(() => buildPreset(PRESETS.find((p) => p.id === presetId)!, atmOf(spot), iv / 100, dte), [presetId, spot, iv, dte]);
  const spots = spotLadder(spot, 0.05, 11);
  const days = [0, Math.round(dte * 0.25), Math.round(dte * 0.5), Math.round(dte * 0.75), dte].filter((d, i, a) => a.indexOf(d) === i);
  const all = scenarioGrid({ legs, baseIv: iv / 100, spots, ivShifts: [-5, 0, 5], days });
  const cells = all.filter((c) => c.ivShift === shift);
  const max = Math.max(...cells.map((c) => Math.abs(c.pnl)));
  const { worst, best } = extremes(all);
  return (
    <ToolFrame title="Scenario grid: price × volatility × days" testId="scenario-grid" note="Each cell is the position's P&L (₹, 1 lot = 65 units) if NIFTY is at that level after that many days, with IV moved by the selected amount. Professional desks read a grid like this before every trade: it shows where the position is hurt, not just where it profits at expiry.">
      <div className="flex flex-wrap gap-1.5">
        {[...new Set([initial, 'long-call', 'bull-call', 'short-straddle', 'short-strangle', 'iron-condor', 'long-straddle', 'butterfly', 'calendar', 'call-ratio', 'covered-call'])].map((id) => {
          const p = PRESETS.find((x) => x.id === id)!;
          return <button key={id} type="button" aria-pressed={presetId === id} onClick={() => setPresetId(id)} className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${presetId === id ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-100' : 'border-white/10 text-white/60 hover:text-white'}`}>{p.name}</button>;
        })}
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Slider label="NIFTY" value={spot} min={20000} max={27000} step={50} onChange={setSpot} />
        <Slider label="Implied vol" value={iv} min={8} max={40} step={1} onChange={setIv} fmt={(v) => `${v}%`} />
        <Slider label="Days to expiry" value={dte} min={2} max={45} step={1} onChange={setDte} fmt={(v) => `${v}d`} />
      </div>
      <div className="flex items-center gap-3 text-xs text-white/60">IV change <Seg label="IV shift" value={shift} onChange={setShift} options={[{ v: -5, label: '−5 pts' }, { v: 0, label: 'Unchanged' }, { v: 5, label: '+5 pts' }]} /></div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-separate border-spacing-0.5 text-xs" data-testid="scenario-table">
          <thead><tr><th className="px-2 py-1 text-left text-white/40">NIFTY \ days passed</th>{days.map((d) => <th key={d} className="num px-2 py-1 text-white/60">{d === dte ? `${d} (expiry)` : d}</th>)}</tr></thead>
          <tbody>
            {spots.map((s) => (
              <tr key={s}>
                <td className={`num px-2 py-1 font-semibold ${s === atmOf(spot) ? 'text-sky-300' : 'text-white'}`}>{s}</td>
                {days.map((d) => {
                  const c = cells.find((x) => x.spot === s && x.day === d)!;
                  return <td key={d} className="num rounded px-2 py-1 text-right text-white" style={{ background: cellTone(c.pnl, max) }}>{Math.round(c.pnl).toLocaleString('en-IN')}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Worst cell (all IV shifts)" value={`${inr(worst.pnl)} at ${worst.spot}, day ${worst.day}, IV ${worst.ivShift >= 0 ? '+' : ''}${worst.ivShift}`} className="text-rose-300" />
        <Stat label="Best cell (all IV shifts)" value={`${inr(best.pnl)} at ${best.spot}, day ${best.day}, IV ${best.ivShift >= 0 ? '+' : ''}${best.ivShift}`} className="text-emerald-300" />
      </div>
    </ToolFrame>
  );
}
