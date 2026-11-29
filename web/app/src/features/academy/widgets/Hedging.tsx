import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { bsPrice } from '@/features/demo/lib/blackScholes';
import { annualHedgeCost, hedgeLots, hedgeScenario, portfolioBeta, type Holding } from '../lib/hedging';
import { Seg, Slider, Stat, ToolFrame } from './Bits';
import { axisTick, inr, pct, tipStyle } from './ui';

const SAMPLE: Holding[] = [
  { name: 'Large private bank', value: 900000, beta: 1.15 },
  { name: 'IT services major', value: 700000, beta: 0.85 },
  { name: 'FMCG leader', value: 500000, beta: 0.6 },
  { name: 'Auto maker', value: 600000, beta: 1.2 },
  { name: 'Metals company', value: 300000, beta: 1.5 },
];

/** Portfolio beta and index-hedge calculator with a crash/rally scenario chart. */
export function HedgeCalculator() {
  const [h, setH] = useState<Holding[]>(SAMPLE);
  const [index, setIndex] = useState(24000);
  const [lotSize] = useState(65);
  const [inst, setInst] = useState<'futures' | 'put' | 'collar'>('put');
  const [otm, setOtm] = useState(3);
  const [days, setDays] = useState(30);
  const [iv, setIv] = useState(15);
  const [ratio, setRatio] = useState(100);
  const value = h.reduce((a, x) => a + x.value, 0);
  const beta = portfolioBeta(h);
  const size = hedgeLots({ portfolioValue: value, beta, indexLevel: index, lotSize, hedgeRatio: ratio / 100 });
  const putStrike = Math.round((index * (1 - otm / 100)) / 50) * 50;
  const callStrike = Math.round((index * (1 + (otm + 2) / 100)) / 50) * 50;
  const putPremium = bsPrice(index, putStrike, days / 365, 0.065, (iv + 2) / 100, 'PE');
  const callPremium = bsPrice(index, callStrike, days / 365, 0.065, (iv - 1) / 100, 'CE');
  const lots = Math.max(1, size.lots);
  const data = (() => {
    const out: Record<string, number>[] = [];
    for (let m = -20; m <= 15; m += 1) {
      const base = { portfolioValue: value, beta, indexLevel: index, lotSize, lots, indexMove: m / 100, putStrike, putPremium, callStrike, callPremium };
      out.push({ m, none: Math.round(hedgeScenario({ ...base, instrument: 'none' }).net), hedged: Math.round(hedgeScenario({ ...base, instrument: inst }).net) });
    }
    return out;
  })();
  const cost = inst === 'futures' ? 0 : (inst === 'put' ? putPremium : putPremium - callPremium) * lots * lotSize;
  const edit = (i: number, patch: Partial<Holding>) => setH(h.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  return (
    <ToolFrame title="Portfolio hedging calculator (beta)" testId="hedge-calculator" note="Betas shown are illustrative; use betas measured against NIFTY over a year or more for your own holdings (many brokers publish them). The hedge protects only the part of your portfolio's move that follows the index: stock-specific news is not hedged. Option premiums are Black-Scholes estimates with a small skew added to puts.">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-xs">
          <thead className="text-left text-caption uppercase tracking-wider text-white/40"><tr><th className="py-1">Holding</th><th>Value (₹)</th><th>Beta</th><th /></tr></thead>
          <tbody>
            {h.map((x, i) => (
              <tr key={i} className="border-t border-white/[0.05]">
                <td className="py-1"><input value={x.name} onChange={(e) => edit(i, { name: e.target.value })} aria-label="Holding name" className="w-full rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-white" /></td>
                <td><input type="number" value={x.value} step={10000} onChange={(e) => edit(i, { value: Number(e.target.value) || 0 })} aria-label="Holding value" className="num w-28 rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-white" /></td>
                <td><input type="number" value={x.beta} step={0.05} onChange={(e) => edit(i, { beta: Number(e.target.value) || 0 })} aria-label="Holding beta" className="num w-20 rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-white" /></td>
                <td className="text-right"><button type="button" aria-label="Remove holding" onClick={() => setH(h.filter((_, k) => k !== i))} className="rounded p-1 text-white/35 hover:text-white"><Trash2 className="h-3.5 w-3.5" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={() => setH([...h, { name: 'New holding', value: 200000, beta: 1 }])} className="mt-2 inline-flex items-center gap-1 rounded-md border border-dashed border-white/15 px-2.5 py-1 text-xs text-white/60 hover:text-white"><Plus className="h-3.5 w-3.5" /> Add holding</button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Seg label="Hedge instrument" value={inst} onChange={setInst} options={[{ v: 'put', label: 'Buy NIFTY puts' }, { v: 'futures', label: 'Sell NIFTY futures' }, { v: 'collar', label: 'Collar (put + sold call)' }]} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Slider label="NIFTY" value={index} min={18000} max={28000} step={50} onChange={setIndex} />
        <Slider label="Hedge ratio" value={ratio} min={25} max={150} step={5} onChange={setRatio} fmt={(v) => `${v}%`} />
        {inst !== 'futures' && <Slider label="Put strike below spot" value={otm} min={0} max={10} step={0.5} onChange={setOtm} fmt={(v) => `${v}%`} />}
        {inst !== 'futures' && <Slider label="Days of cover" value={days} min={7} max={120} step={1} onChange={setDays} fmt={(v) => `${v}d`} />}
        {inst !== 'futures' && <Slider label="NIFTY implied vol" value={iv} min={9} max={35} step={1} onChange={setIv} fmt={(v) => `${v}%`} />}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="hedge-results">
        <Stat label="Portfolio value" value={inr(value)} />
        <Stat label="Portfolio beta" value={beta.toFixed(2)} />
        <Stat label="Index exposure (beta × value)" value={inr(size.betaExposure)} />
        <Stat label="Lots to hedge" value={`${size.lotsExact.toFixed(2)} → ${size.lots}`} className="text-amber-300" />
        {inst !== 'futures' && <Stat label="Put strike / premium" value={`${putStrike} / ₹${putPremium.toFixed(1)}`} />}
        {inst === 'collar' && <Stat label="Call sold / premium" value={`${callStrike} / ₹${callPremium.toFixed(1)}`} />}
        <Stat label="Hedge cost now" value={inr(cost)} className="text-rose-300" />
        {inst === 'put' && <Stat label="Cost if rolled all year" value={pct(annualHedgeCost(putPremium, lots, lotSize, 365 / days, value))} hint="Premium × rolls per year ÷ portfolio" />}
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 12, left: 4, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="m" tick={axisTick} unit="%" />
            <YAxis tick={axisTick} width={56} tickFormatter={(v: number) => `${(v / 100000).toFixed(1)}L`} />
            <Tooltip contentStyle={tipStyle} labelFormatter={(l) => `NIFTY ${Number(l) > 0 ? '+' : ''}${l}% by expiry`} formatter={(v, n) => [inr(Number(v)), n === 'none' ? 'Unhedged' : 'Hedged']} />
            <Legend wrapperStyle={{ fontSize: 13 }} formatter={(v) => (v === 'none' ? 'Unhedged' : 'Hedged')} />
            <ReferenceLine y={0} stroke="rgba(255,255,255,0.35)" />
            <Line dataKey="none" stroke="#f4617f" strokeWidth={1.6} dot={false} isAnimationActive={false} />
            <Line dataKey="hedged" stroke="#2dd4a0" strokeWidth={2.2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ToolFrame>
  );
}
