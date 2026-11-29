import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { describe, histogram, simulatePaths, touchProbability } from '../lib/montecarlo';
import { PRESETS, atmOf, buildPreset, metrics, nearestDte, pnlOnPrices } from '../lib/strategy';
import { Seg, Slider, Stat, ToolFrame } from './Bits';
import { axisTick, inr, pct, tipStyle } from './ui';

/** Simulates index paths and the resulting strategy P&L distribution at the nearest expiry. */
export function MonteCarloSim() {
  const [presetId, setPresetId] = useState('short-strangle');
  const [spot, setSpot] = useState(24000);
  const [iv, setIv] = useState(14);
  const [realised, setRealised] = useState(14);
  const [drift, setDrift] = useState(0);
  const [dte, setDte] = useState(10);
  const [paths, setPaths] = useState(1000);
  const [tails, setTails] = useState<'normal' | 'fat'>('normal');
  const [seed, setSeed] = useState(7);
  const res = useMemo(() => {
    const legs = buildPreset(PRESETS.find((p) => p.id === presetId)!, atmOf(spot), iv / 100, dte);
    const days = nearestDte(legs) || dte;
    const sim = simulatePaths({ spot, drift: drift / 100, sigma: realised / 100, days, stepsPerDay: 1, paths, seed, jumpProb: tails === 'fat' ? 0.03 : 0, jumpSd: 0.025 });
    const terminal = sim.map((p) => p[p.length - 1]);
    const pnl = pnlOnPrices(legs, terminal, iv / 100, days);
    const d = describe(pnl);
    const m = metrics(legs, { spot, iv: iv / 100, elapsed: 0 });
    const be = m.breakevens;
    return { sim: sim.slice(0, 40), pnl, d, hist: histogram(pnl, 30), be, touch: be.map((b) => touchProbability(sim, b)), modelPop: m.pop, days };
  }, [presetId, spot, iv, realised, drift, dte, paths, tails, seed]);
  const W = 640;
  const H = 200;
  const all = res.sim.flat();
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const n = res.sim[0]?.length ?? 1;
  const px = (k: number) => 30 + (k * (W - 40)) / Math.max(1, n - 1);
  const py = (v: number) => 10 + (1 - (v - lo) / (hi - lo || 1)) * (H - 20);
  return (
    <ToolFrame title="Monte Carlo path simulator" testId="monte-carlo" note="Paths follow geometric Brownian motion at the 'realised' volatility; option prices use the 'implied' volatility. When realised is below implied, option sellers tend to win on average, and vice versa. The fat-tails switch adds occasional jumps, which is closer to real NIFTY behaviour around events. Change the seed to see how much a single run varies.">
      <div className="flex flex-wrap gap-1.5">
        {['long-call', 'long-put', 'short-strangle', 'short-straddle', 'iron-condor', 'long-straddle', 'bull-call', 'butterfly'].map((id) => (
          <button key={id} type="button" aria-pressed={presetId === id} onClick={() => setPresetId(id)} className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${presetId === id ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-100' : 'border-white/10 text-white/60 hover:text-white'}`}>{PRESETS.find((p) => p.id === id)!.name}</button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Slider label="NIFTY" value={spot} min={20000} max={27000} step={50} onChange={setSpot} />
        <Slider label="Days to expiry" value={dte} min={1} max={45} step={1} onChange={setDte} fmt={(v) => `${v}d`} />
        <Slider label="Implied vol (pricing)" value={iv} min={8} max={40} step={1} onChange={setIv} fmt={(v) => `${v}%`} />
        <Slider label="Realised vol (paths)" value={realised} min={5} max={45} step={1} onChange={setRealised} fmt={(v) => `${v}%`} />
        <Slider label="Annual drift" value={drift} min={-30} max={30} step={1} onChange={setDrift} fmt={(v) => `${v}%`} />
        <Slider label="Paths" value={paths} min={200} max={4000} step={200} onChange={setPaths} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Seg label="Tails" value={tails} onChange={setTails} options={[{ v: 'normal', label: 'Normal' }, { v: 'fat', label: 'Fat tails (jumps)' }]} />
        <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setSeed(seed + 1)} data-testid="mc-rerun">Re-run (seed {seed})</button>
      </div>
      <div className="overflow-x-auto rounded-lg bg-black/30">
        <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[520px]" role="img" aria-label="Simulated index paths">
          {res.be.map((b) => b > lo && b < hi && <line key={b} x1={30} x2={W - 10} y1={py(b)} y2={py(b)} stroke="#f5b84b" strokeDasharray="4 3" />)}
          {res.sim.map((p, k) => <polyline key={k} fill="none" stroke={p[p.length - 1] >= spot ? 'rgba(45,212,160,0.45)' : 'rgba(244,97,127,0.45)'} strokeWidth={1} points={p.map((v, j) => `${px(j)},${py(v)}`).join(' ')} />)}
          <text x={4} y={py(hi) + 4} fontSize="11" fill="rgba(255,255,255,0.5)">{Math.round(hi)}</text>
          <text x={4} y={py(lo)} fontSize="11" fill="rgba(255,255,255,0.5)">{Math.round(lo)}</text>
        </svg>
      </div>
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={res.hist.map((h) => ({ x: Math.round((h.from + h.to) / 2), count: h.count, pos: (h.from + h.to) / 2 >= 0 }))} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="x" tick={axisTick} tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`} />
            <YAxis tick={axisTick} width={32} />
            <Tooltip contentStyle={tipStyle} labelFormatter={(l) => `P&L ≈ ${inr(Number(l))}`} />
            <Bar dataKey="count" fill="#60a5fa" isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="mc-stats">
        <Stat label="Simulated win rate" value={pct(res.d.positive)} />
        <Stat label="Model PoP (lognormal, IV)" value={pct(res.modelPop)} />
        <Stat label="Average P&L" value={inr(res.d.mean)} className={res.d.mean >= 0 ? 'text-emerald-300' : 'text-rose-300'} />
        <Stat label="Median P&L" value={inr(res.d.p50)} />
        <Stat label="Worst 5% (P&L)" value={inr(res.d.p5)} className="text-rose-300" />
        <Stat label="Best 5% (P&L)" value={inr(res.d.p95)} className="text-emerald-300" />
        <Stat label="Chance a breakeven is touched" value={res.touch.length ? pct(Math.max(...res.touch)) : '–'} hint="Before expiry, on any day" />
        <Stat label="Days simulated" value={res.days} />
      </div>
    </ToolFrame>
  );
}
