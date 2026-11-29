import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, Circle } from 'lucide-react';
import { intrinsicValue, payoffAtExpiry, type OptionKind } from '@/features/demo/lib/blackScholes';
import { orderCharges, SHORT_MARGIN_RATE } from '@/features/demo/lib/paper';
import type { DemoLab } from '@/features/demo/useDemoLab';
import { maxPain } from '@/features/demo/terminal/analytics';
import { MiniSlider } from './StrategyBuilder';

const tip = { background: '#10151d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 14 };
const axis = { fill: '#7d889b', fontSize: 12 };
const inr = (n: number) => `${n < 0 ? '−' : ''}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;
const btn = (on: boolean) => `rounded-md border px-3 py-1 text-xs font-semibold ${on ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-100' : 'border-white/10 text-white/60 hover:text-white'}`;
const LOT = 65;

function MiniPayoff({ kind, side }: { kind: OptionKind; side: 'BUY' | 'SELL' }) {
  const pts = Array.from({ length: 21 }, (_, i) => payoffAtExpiry(23500 + i * 50, 24000, 100, kind, side));
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${i * 6},${30 - v / 12}`).join(' ');
  return (
    <svg viewBox="0 0 120 60" className="h-14 w-full" aria-hidden>
      <line x1="0" x2="120" y1="30" y2="30" stroke="rgba(255,255,255,0.2)" />
      <path d={d} fill="none" stroke={side === 'BUY' ? '#26d29a' : '#f4617f'} strokeWidth="2.2" />
    </svg>
  );
}

/** The four basic positions. */
export function RightsMatrix() {
  const [pick, setPick] = useState<[OptionKind, 'BUY' | 'SELL']>(['CE', 'BUY']);
  const info: Record<string, { view: string; right: string; profit: string; loss: string }> = {
    'CE-BUY': { view: 'Bullish: you want NIFTY to rise above strike + premium.', right: 'Right to buy at the strike.', profit: 'Unlimited (rises with the market).', loss: 'Limited to the premium paid.' },
    'CE-SELL': { view: 'Neutral to bearish: you want NIFTY to stay below the strike.', right: 'Obligation to sell at the strike if exercised.', profit: 'Limited to the premium received.', loss: 'Unlimited if the market rallies.' },
    'PE-BUY': { view: 'Bearish: you want NIFTY to fall below strike − premium.', right: 'Right to sell at the strike.', profit: 'Large (up to strike − premium, if the index went to zero).', loss: 'Limited to the premium paid.' },
    'PE-SELL': { view: 'Neutral to bullish: you want NIFTY to stay above the strike.', right: 'Obligation to buy at the strike if exercised.', profit: 'Limited to the premium received.', loss: 'Large if the market crashes.' },
  };
  const k = `${pick[0]}-${pick[1]}`;
  return (
    <div className="panel p-4" data-testid="rights-matrix">
      <div className="grid grid-cols-2 gap-2">
        {(['CE', 'PE'] as const).flatMap((kind) => (['BUY', 'SELL'] as const).map((side) => {
          const on = pick[0] === kind && pick[1] === side;
          return (
            <button key={kind + side} type="button" onClick={() => setPick([kind, side])} aria-pressed={on} className={`rounded-lg border p-3 text-left transition-colors ${on ? 'border-emerald-400/60 bg-emerald-400/10' : 'border-white/10 hover:border-white/25'}`}>
              <div className="text-sm font-bold text-white">{side === 'BUY' ? 'Buy' : 'Sell'} a {kind === 'CE' ? 'Call' : 'Put'}</div>
              <div className="text-xs text-white/45">{side === 'BUY' ? 'Option buyer · pays premium' : 'Option writer · receives premium'}</div>
              <MiniPayoff kind={kind} side={side} />
            </button>
          );
        }))}
      </div>
      <dl className="mt-3 grid gap-2 text-[0.8125rem] sm:grid-cols-2">
        <div><dt className="eyebrow">Market view</dt><dd className="text-white/80">{info[k].view}</dd></div>
        <div><dt className="eyebrow">Right or obligation</dt><dd className="text-white/80">{info[k].right}</dd></div>
        <div><dt className="eyebrow">Max profit</dt><dd className="text-emerald-300">{info[k].profit}</dd></div>
        <div><dt className="eyebrow">Max loss</dt><dd className="text-rose-300">{info[k].loss}</dd></div>
      </dl>
    </div>
  );
}

/** Contract size, premium outlay and leverage. */
export function ContractCalc() {
  const [spot, setSpot] = useState(24000);
  const [premium, setPremium] = useState(120);
  const [lots, setLots] = useState(1);
  const units = lots * LOT;
  const notional = spot * units;
  const outlay = premium * units;
  return (
    <div className="panel space-y-3 p-4" data-testid="contract-calc">
      <MiniSlider label="NIFTY" value={spot} min={20000} max={26000} step={50} onChange={setSpot} />
      <MiniSlider label="Premium / unit" value={premium} min={5} max={500} step={5} onChange={setPremium} fmt={(v) => `₹${v}`} />
      <MiniSlider label="Lots" value={lots} min={1} max={10} step={1} onChange={setLots} />
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[['Units', units.toLocaleString('en-IN')], ['Exposure (notional)', inr(notional)], ['Premium you pay', inr(outlay)], ['Exposure per ₹1', `${(notional / outlay).toFixed(0)}×`]].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5"><div className="eyebrow">{k}</div><div className="num font-bold text-white">{v}</div></div>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-white/50">A 1% NIFTY move on this exposure is about {inr(notional * 0.01)}. Leverage is why options feel exciting, and why sizing matters more than direction.</p>
    </div>
  );
}

/** Insurance analogy: a put on a portfolio. */
export function InsuranceAnalogy() {
  const [crash, setCrash] = useState(-12);
  const portfolio = 1_500_000;
  const premiumPct = 1.2;
  const strikePct = -3;
  const lossUnhedged = portfolio * (crash / 100);
  const protection = Math.max(0, (strikePct - crash) / 100) * portfolio;
  const hedged = lossUnhedged + protection - (portfolio * premiumPct) / 100;
  return (
    <div className="panel space-y-3 p-4" data-testid="insurance">
      <p className="text-[0.8125rem] text-white/65">You hold a ₹15 lakh NIFTY portfolio. You buy a put 3% below today's level for 1.2% of the portfolio, like an insurance premium with a 3% deductible.</p>
      <MiniSlider label="Market move" value={crash} min={-25} max={15} step={1} onChange={setCrash} fmt={(v) => `${v > 0 ? '+' : ''}${v}%`} />
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-3"><div className="eyebrow">Without the put</div><div className={`num text-lg font-bold ${lossUnhedged >= 0 ? 'pos' : 'neg'}`}>{inr(lossUnhedged)}</div></div>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-3"><div className="eyebrow">With the put</div><div className={`num text-lg font-bold ${hedged >= 0 ? 'pos' : 'neg'}`}>{inr(hedged)}</div></div>
      </div>
      <p className="text-xs text-white/50">However far the market falls, the hedged loss never exceeds deductible + premium ({inr(portfolio * 0.042)}). In a rally you give up only the premium. That asymmetry is what you buy with an option.</p>
    </div>
  );
}

/** Max pain curve from the live chain. */
export function MaxPainChart({ lab }: { lab: DemoLab }) {
  const mp = maxPain(lab.chain);
  const data = mp.pain.map((p) => ({ k: p.strike, v: p.value / 1e7 }));
  return (
    <div className="panel p-4" data-testid="max-pain">
      <div className="eyebrow mb-1">Total payout option writers would owe if NIFTY expired at each strike (₹ crore × units, from recorded OI)</div>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.04)" vertical={false} />
            <XAxis dataKey="k" tick={axis} interval={1} />
            <YAxis tick={axis} width={40} />
            <Tooltip contentStyle={tip} labelFormatter={(l) => `Expiry at ${l}`} formatter={(v) => [Number(v).toFixed(1), 'Writer payout']} />
            <ReferenceLine x={mp.strike} stroke="#e879f9" label={{ value: 'Max pain', fill: '#e879f9', fontSize: 12, position: 'top' }} />
            <ReferenceLine x={lab.atm} stroke="#f5b84b" strokeDasharray="3 3" />
            <Bar dataKey="v" fill="#60a5fa" radius={[2, 2, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-xs text-white/50">Right now max pain is <b className="num text-fuchsia-300">{mp.strike}</b> with NIFTY at <b className="num text-white">{lab.spot.toFixed(0)}</b>. Some traders expect expiry to drift toward it; evidence is mixed, so treat it as context, never as a signal on its own.</p>
    </div>
  );
}

const PATH = [100, 104, 108, 103, 97, 94, 99, 106, 112, 109, 101, 95, 90, 93, 98];

/** Limit vs stop orders on a fixed price path. */
export function OrderTypesSim() {
  const [limit, setLimit] = useState(96);
  const [stop, setStop] = useState(92);
  const [target, setTarget] = useState(110);
  const fillAt = PATH.findIndex((p) => p <= limit);
  let exitAt = -1;
  let exitKind: 'stop' | 'target' | null = null;
  if (fillAt >= 0) {
    for (let i = fillAt + 1; i < PATH.length; i++) {
      if (PATH[i] <= stop) { exitAt = i; exitKind = 'stop'; break; }
      if (PATH[i] >= target) { exitAt = i; exitKind = 'target'; break; }
    }
  }
  const data = PATH.map((p, i) => ({ i, p }));
  const result = fillAt < 0 ? 'Your limit buy never filled: price never came down to it. No trade, no loss.' : exitAt < 0 ? `Bought at ₹${PATH[fillAt]} on step ${fillAt + 1}. Neither exit was hit: the position is still open.` : `Bought at ₹${PATH[fillAt]} (step ${fillAt + 1}), then the ${exitKind === 'stop' ? 'stop-loss' : 'target'} filled at ₹${PATH[exitAt]} (step ${exitAt + 1}): ${PATH[exitAt] - PATH[fillAt] >= 0 ? '+' : ''}${PATH[exitAt] - PATH[fillAt]} per unit.`;
  return (
    <div className="panel space-y-3 p-4" data-testid="order-sim">
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 40, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="i" tick={axis} tickFormatter={(v: number) => String(v + 1)} />
            <YAxis tick={axis} width={34} domain={[85, 115]} />
            <ReferenceLine y={limit} stroke="#f5b84b" strokeDasharray="4 3" label={{ value: 'Limit buy', fill: '#f5b84b', fontSize: 12, position: 'right' }} />
            <ReferenceLine y={stop} stroke="#f4617f" strokeDasharray="4 3" label={{ value: 'Stop', fill: '#f4617f', fontSize: 12, position: 'right' }} />
            <ReferenceLine y={target} stroke="#26d29a" strokeDasharray="4 3" label={{ value: 'Target', fill: '#26d29a', fontSize: 12, position: 'right' }} />
            {fillAt >= 0 && <ReferenceLine x={fillAt} stroke="#60a5fa" />}
            {exitAt >= 0 && <ReferenceLine x={exitAt} stroke={exitKind === 'stop' ? '#f4617f' : '#26d29a'} />}
            <Line dataKey="p" stroke="#e5e7eb" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <MiniSlider label="Limit buy" value={limit} min={88} max={104} step={1} onChange={setLimit} fmt={(v) => `₹${v}`} />
        <MiniSlider label="Stop-loss" value={stop} min={85} max={100} step={1} onChange={setStop} fmt={(v) => `₹${v}`} />
        <MiniSlider label="Target" value={target} min={100} max={115} step={1} onChange={setTarget} fmt={(v) => `₹${v}`} />
      </div>
      <p className="rounded-lg border border-white/[0.07] bg-black/25 p-3 text-[0.8125rem] text-white/80" data-testid="order-sim-result">{result}</p>
    </div>
  );
}

/** Charges breakdown, built on the same formula the terminal uses. */
export function ChargesCalc() {
  const [premium, setPremium] = useState(120);
  const [lots, setLots] = useState(2);
  const [spread, setSpread] = useState(0.5);
  const t = premium * lots * LOT;
  const buy = orderCharges('BUY', t);
  const sell = orderCharges('SELL', t);
  const stt = t * 0.00125;
  const exch = t * 0.0003503 * 2;
  const slippage = spread * lots * LOT;
  const total = buy + sell + slippage;
  return (
    <div className="panel space-y-3 p-4" data-testid="charges-calc">
      <MiniSlider label="Premium" value={premium} min={5} max={400} step={5} onChange={setPremium} fmt={(v) => `₹${v}`} />
      <MiniSlider label="Lots" value={lots} min={1} max={20} step={1} onChange={setLots} />
      <MiniSlider label="Bid-ask spread" value={spread} min={0.05} max={3} step={0.05} onChange={setSpread} fmt={(v) => `₹${v.toFixed(2)}`} />
      <table className="w-full text-xs">
        <tbody>
          {[['Brokerage (₹20 × 2 orders)', 40], ['STT on the sell side (simulator rate 0.125%)', stt], ['Exchange transaction charges (both sides)', exch], ['GST, SEBI fee, stamp duty', buy + sell - 40 - stt - exch], ['Bid-ask spread crossed (slippage)', slippage]].map(([k, v]) => (
            <tr key={k as string} className="border-b border-white/[0.05]"><td className="py-1.5 text-white/60">{k}</td><td className="num py-1.5 text-right text-white">₹{(v as number).toFixed(2)}</td></tr>
          ))}
          <tr><td className="py-2 font-bold text-white">Round-trip cost</td><td className="num py-2 text-right font-bold text-rose-300">₹{total.toFixed(2)}</td></tr>
        </tbody>
      </table>
      <p className="text-xs text-white/50">The option must move <b className="num text-white/80">₹{(total / (lots * LOT)).toFixed(2)}</b> per unit in your favour just to break even. Ten round trips a day for a month at this size: <b className="num text-white/80">{inr(total * 10 * 21)}</b>. Rates are approximate and change; your broker's contract note is the final word.</p>
    </div>
  );
}

/** Expiry settlement for one position. */
export function ExpirySettlement() {
  const [kind, setKind] = useState<OptionKind>('CE');
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [settle, setSettle] = useState(24080);
  const strike = 24000;
  const premium = 60;
  const value = intrinsicValue(settle, strike, kind);
  const pnl = payoffAtExpiry(settle, strike, premium, kind, side) * LOT;
  return (
    <div className="panel space-y-3 p-4" data-testid="expiry-settlement">
      <div className="flex flex-wrap gap-2">
        <div className="flex gap-1"><button type="button" className={btn(kind === 'CE')} onClick={() => setKind('CE')}>24000 CE</button><button type="button" className={btn(kind === 'PE')} onClick={() => setKind('PE')}>24000 PE</button></div>
        <div className="flex gap-1"><button type="button" className={btn(side === 'BUY')} onClick={() => setSide('BUY')}>Bought @ ₹60</button><button type="button" className={btn(side === 'SELL')} onClick={() => setSide('SELL')}>Sold @ ₹60</button></div>
      </div>
      <MiniSlider label="Final settlement" value={settle} min={23800} max={24200} step={5} onChange={setSettle} />
      <div className="grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5"><div className="eyebrow">Status</div><div className={`font-bold ${value > 0 ? 'text-emerald-300' : 'text-white/60'}`}>{value > 0 ? 'Expires ITM' : 'Expires worthless'}</div></div>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5"><div className="eyebrow">Settlement value</div><div className="num font-bold text-white">₹{value.toFixed(2)}</div></div>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5"><div className="eyebrow">Your P&L (1 lot)</div><div className={`num font-bold ${pnl >= 0 ? 'pos' : 'neg'}`}>{inr(pnl)}</div></div>
      </div>
      <p className="text-xs leading-relaxed text-white/50">NIFTY options are European and cash-settled: nothing is delivered. At expiry every ITM contract is settled automatically at its intrinsic value against the official closing price; OTM contracts simply expire. Notice a {kind} can expire ITM and still lose money if the move was smaller than the premium.</p>
    </div>
  );
}

/** Buyer vs seller capital and outcome profile. */
export function MarginCompare() {
  const [spot] = useState(24000);
  const premium = 110;
  const margin = spot * LOT * SHORT_MARGIN_RATE;
  return (
    <div className="panel grid gap-3 p-4 sm:grid-cols-2" data-testid="margin-compare">
      <div className="rounded-lg border border-sky-400/25 bg-sky-400/[0.05] p-3">
        <div className="text-sm font-bold text-sky-200">Buy 1 lot ATM call</div>
        <div className="num mt-2 text-2xl font-bold text-white">{inr(premium * LOT)}</div>
        <div className="text-xs text-white/50">capital needed = premium</div>
        <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-white/65"><li>Max loss: {inr(premium * LOT)}</li><li>Wins only if NIFTY moves enough, fast enough</li></ul>
      </div>
      <div className="rounded-lg border border-orange-400/25 bg-orange-400/[0.05] p-3">
        <div className="text-sm font-bold text-orange-200">Sell 1 lot ATM call</div>
        <div className="num mt-2 text-2xl font-bold text-white">≈ {inr(margin)}</div>
        <div className="text-xs text-white/50">margin blocked (~{Math.round(SHORT_MARGIN_RATE * 100)}% of notional in this simulator)</div>
        <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-white/65"><li>Max profit: {inr(premium * LOT)}</li><li>Loss grows with every point NIFTY rises</li></ul>
      </div>
      <p className="text-xs leading-relaxed text-white/50 sm:col-span-2">Real exchanges compute SPAN + exposure margin from a risk model, so actual margin varies with volatility and position. Spreads with a bought hedge leg need much less margin because the worst case is capped.</p>
    </div>
  );
}

/** Expectancy and a seeded Monte-Carlo of 20 traders. */
export function ExpectancySim() {
  const [win, setWin] = useState(45);
  const [rr, setRr] = useState(1.8);
  const [risk, setRisk] = useState(2);
  const exp = (win / 100) * rr - (1 - win / 100);
  const data = useMemo(() => {
    const rng = { s: 7 };
    const rnd = () => {
      rng.s = (rng.s * 16807) % 2147483647;
      return rng.s / 2147483647;
    };
    const paths = Array.from({ length: 12 }, () => {
      let eq = 100;
      return Array.from({ length: 100 }, () => {
        const r = (eq * risk) / 100;
        eq = Math.max(0, eq + (rnd() < win / 100 ? r * rr : -r));
        return eq;
      });
    });
    return Array.from({ length: 100 }, (_, i) => Object.fromEntries([['n', i + 1], ...paths.map((p, k) => [`p${k}`, +p[i].toFixed(1)])]));
  }, [win, rr, risk]);
  return (
    <div className="panel space-y-3 p-4" data-testid="expectancy">
      <div className="grid gap-2 sm:grid-cols-3">
        <MiniSlider label="Win rate" value={win} min={20} max={80} step={1} onChange={setWin} fmt={(v) => `${v}%`} />
        <MiniSlider label="Reward : risk" value={rr} min={0.5} max={4} step={0.1} onChange={setRr} fmt={(v) => `${v.toFixed(1)}`} />
        <MiniSlider label="Risk per trade" value={risk} min={0.5} max={15} step={0.5} onChange={setRisk} fmt={(v) => `${v}%`} />
      </div>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.04)" />
            <XAxis dataKey="n" tick={axis} />
            <YAxis tick={axis} width={40} domain={[0, 'auto']} />
            <ReferenceLine y={100} stroke="rgba(255,255,255,0.3)" strokeDasharray="4 3" />
            {Array.from({ length: 12 }, (_, k) => <Line key={k} dataKey={`p${k}`} stroke={`hsl(${150 + k * 12} 60% 60% / 0.55)`} strokeWidth={1.2} dot={false} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-[0.8125rem] text-white/75">Expectancy: <b className={exp >= 0 ? 'pos' : 'neg'}>{exp >= 0 ? '+' : ''}{exp.toFixed(2)}R</b> per trade. {exp > 0 ? 'A positive edge, yet look at how different 12 traders with the same edge end up after 100 trades.' : 'A negative edge: no money management can rescue it.'} Push risk per trade to 10% and watch accounts get wiped out even with a positive edge.</p>
    </div>
  );
}

const PLAN = [
  'I know my market view (direction, range or volatility) and why.',
  'The strategy matches the view and the IV environment.',
  'Maximum loss on this trade is ≤ 1–2% of my capital.',
  'Stop-loss and target are written down before entry.',
  'I checked liquidity: tight bid-ask, healthy OI.',
  'I know the events before expiry (results, policy, data).',
  'I have accounted for charges and slippage.',
  'I will journal the trade, win or lose.',
];

export function PlanChecklist() {
  const [done, setDone] = useState<boolean[]>(PLAN.map(() => false));
  const n = done.filter(Boolean).length;
  return (
    <div className="panel p-4" data-testid="plan-checklist">
      <div className="mb-2 flex items-center justify-between"><span className="eyebrow">Pre-trade checklist</span><span className={`num text-xs font-bold ${n === PLAN.length ? 'text-emerald-300' : 'text-white/50'}`}>{n}/{PLAN.length}</span></div>
      <ul className="space-y-1">
        {PLAN.map((p, i) => (
          <li key={p}><button type="button" onClick={() => setDone(done.map((d, k) => (k === i ? !d : d)))} className={`flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-[0.8125rem] hover:bg-white/[0.04] ${done[i] ? 'text-white/50' : 'text-white/85'}`}>
            {done[i] ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-white/30" />}{p}
          </button></li>
        ))}
      </ul>
      {n === PLAN.length && <p className="mt-2 rounded-md bg-emerald-400/10 p-2 text-xs text-emerald-200">All eight ticked: this is a planned trade, not a gamble.</p>}
    </div>
  );
}

/** Delta hedging a long call with futures. */
export function DeltaHedge() {
  const [lots, setLots] = useState(4);
  const [delta, setDelta] = useState(0.55);
  const posDelta = lots * LOT * delta;
  const hedgeLots = posDelta / LOT;
  return (
    <div className="panel space-y-3 p-4" data-testid="delta-hedge">
      <MiniSlider label="Calls held (lots)" value={lots} min={1} max={20} step={1} onChange={setLots} />
      <MiniSlider label="Call delta" value={delta} min={0.05} max={0.95} step={0.05} onChange={setDelta} fmt={(v) => v.toFixed(2)} />
      <div className="grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5"><div className="eyebrow">Position delta</div><div className="num font-bold text-white">{posDelta.toFixed(0)}</div><div className="text-caption text-white/40">₹ per NIFTY point</div></div>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5"><div className="eyebrow">Equivalent to</div><div className="num font-bold text-white">{hedgeLots.toFixed(2)}</div><div className="text-caption text-white/40">lots of futures</div></div>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5"><div className="eyebrow">To neutralise</div><div className="num font-bold text-orange-300">Sell {hedgeLots.toFixed(2)}</div><div className="text-caption text-white/40">futures lots</div></div>
      </div>
      <p className="text-xs leading-relaxed text-white/50">After hedging, small NIFTY moves barely change your P&L: you now hold mostly gamma and vega. Because delta keeps changing (gamma), the hedge must be adjusted as the market moves. That is how market makers run their books.</p>
    </div>
  );
}
