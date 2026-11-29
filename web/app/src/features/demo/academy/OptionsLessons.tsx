import { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { bsPrice, type OptionKind } from '../lib/blackScholes';
import { orderCharges } from '../lib/paper';
import { LOT_SIZE, RATE, daysLeft, pcrAt, yearsLeft } from '../lib/replay';
import type { DemoLab } from '../useDemoLab';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

/** Live Greeks what-if: the replay's own ATM contract, re-priced under a scenario. */
export function GreeksPlayground({ lab }: { lab: DemoLab }) {
  const [kind, setKind] = useState<OptionKind>('CE');
  const [move, setMove] = useState(100);
  const [days, setDays] = useState(1);
  const [ivMove, setIvMove] = useState(0);
  const row = lab.chain.find((r) => r.isAtm);
  const leg = row ? (kind === 'CE' ? row.ce : row.pe) : null;
  if (!row || !leg || !leg.greeks || leg.iv == null || leg.ltp == null) return <p className="panel p-4 text-sm text-white/60">No priced ATM contract at this moment. Step the replay forward and come back.</p>;

  const g = leg.greeks;
  const t = yearsLeft(lab.idx);
  const d = Math.min(days, daysLeft(lab.idx));
  const newPrice = bsPrice(lab.spot + move, row.strike, Math.max(0, t - d / 365), RATE, Math.max(0.01, leg.iv + ivMove / 100), kind);
  const parts = [
    { k: 'Delta (direction)', v: g.delta * move },
    { k: 'Gamma (curvature)', v: 0.5 * g.gamma * move * move },
    { k: 'Theta (time)', v: g.theta * d },
    { k: 'Vega (volatility)', v: g.vega * ivMove },
  ];
  const sl = (label: string, v: number, set: (n: number) => void, min: number, max: number, step: number, unit: string) => (
    <label className="flex items-center gap-3 text-xs text-white/60">
      <span className="w-28">{label}</span>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(Number(e.target.value))} className="flex-1 accent-emerald-400" aria-label={label} />
      <span className="num w-16 text-right text-white">{v > 0 && unit !== ' d' ? '+' : ''}{v}{unit}</span>
    </label>
  );
  return (
    <div className="panel space-y-4 p-4" data-testid="greeks-playground">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1" role="group" aria-label="Contract type">
          {(['CE', 'PE'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`rounded-md border px-3 py-1.5 text-xs font-semibold ${kind === k ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-100' : 'border-white/10 text-white/60'}`}>{row.strike} {k}</button>
          ))}
        </div>
        <span className="text-xs text-white/50">Now at {lab.time}: price <b className="num text-white">₹{leg.ltp.toFixed(2)}</b>, implied vol <b className="num text-white">{(leg.iv * 100).toFixed(1)}%</b></span>
      </div>
      <div className="space-y-2">
        {sl('NIFTY moves', move, setMove, -300, 300, 10, ' pts')}
        {sl('Days pass', days, setDays, 0, 5, 0.5, ' d')}
        {sl('Implied vol', ivMove, setIvMove, -6, 6, 0.5, ' pts')}
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_1.2fr]">
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-4 text-center">
          <div className="eyebrow">Estimated new price</div>
          <div className="num mt-1 text-3xl font-bold text-white">₹{newPrice.toFixed(2)}</div>
          <div className={`num text-sm font-semibold ${newPrice >= leg.ltp ? 'pos' : 'neg'}`}>{newPrice >= leg.ltp ? '+' : '−'}₹{Math.abs(newPrice - leg.ltp).toFixed(2)} per unit · {newPrice >= leg.ltp ? '+' : '−'}{inr(Math.abs((newPrice - leg.ltp) * LOT_SIZE))} per lot</div>
        </div>
        <table className="w-full text-xs">
          <tbody>
            {parts.map((p) => (
              <tr key={p.k} className="border-b border-white/[0.05]"><td className="py-1.5 text-white/60">{p.k}</td><td className={`num py-1.5 text-right font-semibold ${p.v >= 0 ? 'pos' : 'neg'}`}>{p.v >= 0 ? '+' : '−'}₹{Math.abs(p.v).toFixed(2)}</td></tr>
            ))}
            <tr><td className="py-1.5 text-white/40">Greeks now</td><td className="num py-1.5 text-right text-white/50">Δ {g.delta.toFixed(2)} · Γ {g.gamma.toFixed(4)} · Θ {g.theta.toFixed(1)}/d · V {g.vega.toFixed(1)}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-white/45">The full re-price uses Black-Scholes. The four lines are the first-order Greek approximations, so they will not add up exactly for big moves: that gap is the part Greeks cannot see.</p>
    </div>
  );
}

/** ITM / ATM / OTM with live numbers. */
export function MoneynessTable({ lab }: { lab: DemoLab }) {
  const atmIdx = lab.chain.findIndex((r) => r.isAtm);
  const picks = [
    { name: 'In the money (ITM)', row: lab.chain[Math.max(0, atmIdx - 4)] },
    { name: 'At the money (ATM)', row: lab.chain[atmIdx] },
    { name: 'Out of the money (OTM)', row: lab.chain[Math.min(lab.chain.length - 1, atmIdx + 4)] },
  ];
  const pcr = pcrAt(lab.idx);
  return (
    <div className="panel p-4" data-testid="moneyness">
      <div className="eyebrow mb-2">Call options right now · NIFTY {lab.spot.toFixed(0)} at {lab.time}</div>
      <table className="w-full text-xs">
        <thead className="text-left text-caption uppercase tracking-wider text-white/40"><tr><th className="py-1">Kind</th><th className="text-right">Strike</th><th className="text-right">Price</th><th className="text-right">Intrinsic</th><th className="text-right">Time value</th><th className="text-right">Delta</th></tr></thead>
        <tbody>
          {picks.map(({ name, row }) => (
            <tr key={name} className="border-t border-white/[0.05]">
              <td className="py-1.5 text-white/75">{name}</td>
              <td className="num text-right text-white">{row.strike}</td>
              <td className="num text-right text-white">{row.ce.ltp?.toFixed(2) ?? '–'}</td>
              <td className="num text-right text-white/60">{row.ce.intrinsic.toFixed(2)}</td>
              <td className="num text-right text-white/60">{row.ce.ltp != null ? Math.max(0, row.ce.ltp - row.ce.intrinsic).toFixed(2) : '–'}</td>
              <td className="num text-right text-white/60">{row.ce.greeks?.delta.toFixed(2) ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs leading-relaxed text-white/50">Price = intrinsic value (what it is worth if exercised now) + time value (what you pay for the chance it gets better). OTM options are all time value, which decays to zero by expiry. {pcr != null && <>Put/Call open-interest ratio across the strikes now: <b className="num text-white/80">{pcr.toFixed(2)}</b>. Above ~1 means more put positioning than call positioning, which traders read as cautious or as a floor, depending on context.</>}</p>
    </div>
  );
}

/** Theta decay curve + position sizing + charges. */
export function RiskToolkit({ lab }: { lab: DemoLab }) {
  const atm = lab.chain.find((r) => r.isAtm);
  const iv = atm?.ce.iv ?? 0.14;
  const premium = atm?.ce.ltp ?? 100;
  const [capital, setCapital] = useState(500000);
  const [riskPct, setRiskPct] = useState(1);
  const [stopPct, setStopPct] = useState(30);

  const spot = lab.spot;
  const strike = atm?.strike ?? spot;
  // 31 points: cheap enough to compute on every render.
  const decay = Array.from({ length: 31 }, (_, k) => ({ d: 30 - k, p: bsPrice(spot, strike, (30 - k) / 365, RATE, iv, 'CE') }));

  const riskCash = (capital * riskPct) / 100;
  const lossPerLot = premium * (stopPct / 100) * LOT_SIZE;
  const lots = lossPerLot > 0 ? Math.floor(riskCash / lossPerLot) : 0;
  const roundTrip = orderCharges('BUY', premium * LOT_SIZE) + orderCharges('SELL', premium * LOT_SIZE);

  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="risk-toolkit">
      <div className="panel p-4">
        <div className="eyebrow mb-1">Time decay of an ATM call (price held flat)</div>
        <div className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={decay} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs><linearGradient id="dcy" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f4617f" stopOpacity={0.35} /><stop offset="100%" stopColor="#f4617f" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="d" reversed tick={{ fill: '#8b95a7', fontSize: 12 }} label={{ value: 'days to expiry', position: 'insideBottom', offset: -2, fill: '#8b95a7', fontSize: 12 }} />
              <YAxis tick={{ fill: '#8b95a7', fontSize: 12 }} width={40} />
              <Tooltip contentStyle={{ background: '#10151d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 14 }} formatter={(v) => [`₹${Number(v).toFixed(1)}`, 'Option price']} labelFormatter={(l) => `${l} days left`} />
              <Area dataKey="p" stroke="#f4617f" fill="url(#dcy)" strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-1 text-xs text-white/50">The curve steepens near expiry: the last few days burn value fastest. That is why buying options and simply waiting rarely works.</p>
      </div>

      <div className="panel space-y-3 p-4">
        <div className="eyebrow">Position-size calculator</div>
        <label className="flex items-center gap-3 text-xs text-white/60"><span className="w-28">Capital</span><input type="range" min={100000} max={2000000} step={50000} value={capital} onChange={(e) => setCapital(Number(e.target.value))} className="flex-1 accent-emerald-400" aria-label="Capital" /><span className="num w-20 text-right text-white">{inr(capital)}</span></label>
        <label className="flex items-center gap-3 text-xs text-white/60"><span className="w-28">Risk per trade</span><input type="range" min={0.5} max={5} step={0.5} value={riskPct} onChange={(e) => setRiskPct(Number(e.target.value))} className="flex-1 accent-emerald-400" aria-label="Risk per trade" /><span className="num w-20 text-right text-white">{riskPct}%</span></label>
        <label className="flex items-center gap-3 text-xs text-white/60"><span className="w-28">Stop-loss on premium</span><input type="range" min={10} max={60} step={5} value={stopPct} onChange={(e) => setStopPct(Number(e.target.value))} className="flex-1 accent-emerald-400" aria-label="Stop-loss" /><span className="num w-20 text-right text-white">{stopPct}%</span></label>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-3 text-sm">
          <div className="text-white/60">Risking {inr(riskCash)} with a {stopPct}% stop on a ₹{premium.toFixed(0)} option means at most</div>
          <div className="num text-2xl font-bold text-white" data-testid="max-lots">{lots} lot{lots === 1 ? '' : 's'}</div>
          <div className="text-xs text-white/40">(each lot risks {inr(lossPerLot)})</div>
        </div>
        <p className="text-xs text-white/55">Round-trip charges for 1 lot at this price ≈ <b className="num text-white/80">₹{roundTrip.toFixed(0)}</b>, so the option must move ≈ <b className="num text-white/80">{(roundTrip / LOT_SIZE).toFixed(1)}</b> points just to break even.</p>
      </div>
    </div>
  );
}

const TERMS: [string, string][] = [
  ['Call option (CE)', 'The right, not the obligation, to buy the underlying at the strike price on or before expiry. Gains when the market rises.'],
  ['Put option (PE)', 'The right to sell at the strike. Gains when the market falls.'],
  ['Strike price', 'The fixed price written into the contract.'],
  ['Premium', 'The price of the option, paid by the buyer to the seller (writer).'],
  ['Expiry', 'The date the contract ends. NIFTY weekly options expire on Tuesdays.'],
  ['Lot size', 'The number of units in one contract. NIFTY is 65 units per lot in this project.'],
  ['ITM / ATM / OTM', 'In / at / out of the money: whether exercising now would have value (ITM), be break-even (ATM) or be worthless (OTM).'],
  ['Intrinsic value', 'The in-the-money amount: max(spot − strike, 0) for a call.'],
  ['Time value', 'Premium minus intrinsic value. Decays to zero at expiry.'],
  ['Implied volatility (IV)', 'The volatility that makes the Black-Scholes price equal the market price. High IV means expensive options.'],
  ['Delta (Δ)', 'Price change of the option for a 1-point move in the index. Also a rough probability of finishing in the money.'],
  ['Gamma (Γ)', 'How fast delta changes. Highest for ATM options near expiry.'],
  ['Theta (Θ)', 'Daily time decay. Negative for option buyers, positive for sellers.'],
  ['Vega', 'Price change for a 1-point rise in implied volatility.'],
  ['Open interest (OI)', 'The number of contracts still open. Rising OI with a price move suggests new money is entering.'],
  ['Put/Call ratio (PCR)', 'Put OI divided by call OI: a rough sentiment gauge.'],
  ['Bid / ask', 'The best price buyers will pay / sellers will accept. The gap is the spread, a hidden cost.'],
  ['LTP', 'Last traded price.'],
  ['Breakeven', 'The index level at expiry where a position makes zero: strike + premium for a long call, strike − premium for a long put.'],
  ['Writing / selling', 'Taking the other side: you collect the premium but take the risk. Needs margin.'],
  ['Margin', 'Cash a broker blocks to cover potential losses on short positions.'],
  ['Square off', 'Closing an open position by doing the opposite trade.'],
  ['Stop-loss', 'A pre-decided exit price that limits the loss on a trade.'],
  ['STT', 'Securities Transaction Tax, charged on the premium when you sell an option.'],
  ['Candlestick', 'A bar showing open, high, low and close for one time period.'],
  ['Wick / shadow', 'The thin line above or below the body showing the high and low.'],
  ['Support / resistance', 'Price areas where buying (support) or selling (resistance) has repeatedly stopped a move.'],
  ['Trend', 'A sequence of higher highs and higher lows (up) or lower highs and lower lows (down).'],
  ['EMA', 'Exponential moving average: a smoothed price line that reacts faster to recent prices.'],
];

export function Glossary() {
  const [q, setQ] = useState('');
  const list = TERMS.filter(([t, d]) => (t + d).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="panel p-4" data-testid="glossary">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search terms: theta, strike, wick…" aria-label="Search glossary" className="mb-3 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-primary/50" />
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {list.map(([t, d]) => (<div key={t}><dt className="text-sm font-semibold text-white">{t}</dt><dd className="text-[0.8125rem] leading-relaxed text-white/60">{d}</dd></div>))}
        {list.length === 0 && <p className="text-sm text-white/50">No matching term.</p>}
      </dl>
    </div>
  );
}
