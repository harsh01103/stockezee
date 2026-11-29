import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { payoffAtExpiry, type OptionKind } from '../lib/blackScholes';

export function PayoffExplorer() {
  const [kind, setKind] = useState<OptionKind>('CE');
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [strike] = useState(24000);
  const [premium, setPremium] = useState(120);
  const [spot, setSpot] = useState(24150);

  const data = useMemo(() => {
    const out: { s: number; pnl: number }[] = [];
    for (let s = 23500; s <= 24500; s += 25) out.push({ s, pnl: payoffAtExpiry(s, strike, premium, kind, side) });
    return out;
  }, [kind, side, strike, premium]);
  const now = payoffAtExpiry(spot, strike, premium, kind, side);
  const be = kind === 'CE' ? strike + premium : strike - premium;
  const units = 65;

  const btn = (active: boolean) => `rounded-md px-3 py-1.5 text-xs font-semibold border ${active ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-100' : 'border-white/10 text-white/60 hover:text-white'}`;
  return (
    <div className="panel p-4" data-testid="payoff-explorer">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="group" aria-label="Option type">
          <button className={btn(kind === 'CE')} onClick={() => setKind('CE')} type="button">Call (CE)</button>
          <button className={btn(kind === 'PE')} onClick={() => setKind('PE')} type="button">Put (PE)</button>
        </div>
        <div className="flex gap-1" role="group" aria-label="Position">
          <button className={btn(side === 'BUY')} onClick={() => setSide('BUY')} type="button">Buy</button>
          <button className={btn(side === 'SELL')} onClick={() => setSide('SELL')} type="button">Sell</button>
        </div>
        <label className="ml-auto flex items-center gap-2 text-xs text-white/60">Premium ₹{premium}
          <input type="range" min={20} max={300} step={5} value={premium} onChange={(e) => setPremium(Number(e.target.value))} className="accent-emerald-400" aria-label="Premium" />
        </label>
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="s" tick={{ fill: '#8b95a7', fontSize: 12 }} type="number" domain={['dataMin', 'dataMax']} />
            <YAxis tick={{ fill: '#8b95a7', fontSize: 12 }} width={44} />
            <Tooltip contentStyle={{ background: '#10151d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 14 }} formatter={(v) => [`₹${Number(v).toFixed(0)} per unit`, 'Profit / loss']} labelFormatter={(l) => `NIFTY at expiry: ${l}`} />
            <ReferenceLine y={0} stroke="rgba(255,255,255,0.35)" />
            <ReferenceLine x={strike} stroke="#f5b84b" strokeDasharray="4 4" label={{ value: 'Strike', fill: '#f5b84b', fontSize: 12, position: 'top' }} />
            <ReferenceLine x={spot} stroke="#60a5fa" label={{ value: 'You', fill: '#60a5fa', fontSize: 12, position: 'insideTopRight' }} />
            <Line type="linear" dataKey="pnl" stroke="#2dd4a0" strokeWidth={2.5} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex items-center gap-3 text-xs text-white/60">
        <label htmlFor="exp-spot" className="whitespace-nowrap">NIFTY at expiry: <span className="num text-white">{spot}</span></label>
        <input id="exp-spot" type="range" min={23500} max={24500} step={10} value={spot} onChange={(e) => setSpot(Number(e.target.value))} className="flex-1 accent-sky-400" />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="eyebrow">P&L per unit</dt><dd className={`num font-bold ${now >= 0 ? 'pos' : 'neg'}`}>₹{now.toFixed(0)}</dd></div>
        <div><dt className="eyebrow">1 lot (65)</dt><dd className={`num font-bold ${now >= 0 ? 'pos' : 'neg'}`}>₹{(now * units).toLocaleString('en-IN')}</dd></div>
        <div><dt className="eyebrow">Breakeven</dt><dd className="num font-bold text-white">{be}</dd></div>
        <div><dt className="eyebrow">{side === 'BUY' ? 'Max loss' : 'Max gain'}</dt><dd className="num font-bold text-white">₹{(premium * units).toLocaleString('en-IN')}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-white/50">
        {side === 'BUY' ? 'Buyers risk only the premium; the upside is large.' : 'Sellers keep the premium if the market stays put, but the loss on the wrong side is very large.'} Strike fixed at {strike} for this illustration.
      </p>
    </div>
  );
}
