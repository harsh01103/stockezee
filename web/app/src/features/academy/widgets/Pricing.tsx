import { useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { bsGreeks, bsPrice, intrinsicValue, normCdf, type OptionKind } from '@/features/demo/lib/blackScholes';
import { RATE, yearsLeft } from '@/features/demo/lib/replay';
import type { DemoLab } from '@/features/demo/useDemoLab';
import { MiniSlider } from './StrategyBuilder';

const tip = { background: '#10151d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 14 };
const axis = { fill: '#7d889b', fontSize: 12 };
const btn = (on: boolean) => `rounded-md border px-3 py-1 text-xs font-semibold ${on ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-100' : 'border-white/10 text-white/60 hover:text-white'}`;

function KindToggle({ kind, setKind }: { kind: OptionKind; setKind: (k: OptionKind) => void }) {
  return (
    <div className="flex gap-1" role="group" aria-label="Option type">
      <button type="button" className={btn(kind === 'CE')} onClick={() => setKind('CE')}>Call</button>
      <button type="button" className={btn(kind === 'PE')} onClick={() => setKind('PE')}>Put</button>
    </div>
  );
}

/** Intrinsic vs time value as the market moves around a fixed strike. */
export function ValueSplit() {
  const [kind, setKind] = useState<OptionKind>('CE');
  const [spot, setSpot] = useState(24100);
  const [days, setDays] = useState(7);
  const K = 24000;
  const price = bsPrice(spot, K, days / 365, RATE, 0.14, kind);
  const intr = intrinsicValue(spot, K, kind);
  const time = Math.max(0, price - intr);
  const money = Math.abs(spot - K) < 25 ? 'ATM' : intr > 0 ? 'ITM' : 'OTM';
  return (
    <div className="panel space-y-4 p-4" data-testid="value-split">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <KindToggle kind={kind} setKind={setKind} />
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${money === 'ITM' ? 'bg-emerald-400/15 text-emerald-300' : money === 'ATM' ? 'bg-amber-400/15 text-amber-300' : 'bg-white/10 text-white/60'}`}>{K} {kind} is {money === 'ITM' ? 'in the money' : money === 'ATM' ? 'at the money' : 'out of the money'}</span>
      </div>
      <MiniSlider label="NIFTY" value={spot} min={23600} max={24400} step={10} onChange={setSpot} />
      <MiniSlider label="Days to expiry" value={days} min={0} max={30} step={1} onChange={setDays} fmt={(v) => `${v}d`} />
      <div>
        <div className="flex h-9 overflow-hidden rounded-lg border border-white/10 text-xs font-bold">
          <div className="flex items-center justify-center bg-emerald-500/60 text-white transition-all" style={{ width: `${price > 0 ? (intr / price) * 100 : 0}%` }}>{intr > 0 && `Intrinsic ₹${intr.toFixed(0)}`}</div>
          <div className="flex items-center justify-center bg-purple-500/50 text-white transition-all" style={{ width: `${price > 0 ? (time / price) * 100 : 0}%` }}>{time > 1 && `Time ₹${time.toFixed(0)}`}</div>
        </div>
        <div className="mt-2 flex justify-between text-sm"><span className="text-white/60">Option price</span><b className="num text-white">₹{price.toFixed(2)}</b></div>
      </div>
      <p className="text-xs leading-relaxed text-white/50">Intrinsic = what you'd get by exercising right now ({kind === 'CE' ? 'spot − strike' : 'strike − spot'}, never below 0). Time value = the rest: what you pay for the chance it gets better. Slide days to 0 and the purple part disappears.</p>
    </div>
  );
}

/** Black-Scholes "five dials" lab. */
export function PricingLab() {
  const [kind, setKind] = useState<OptionKind>('CE');
  const [spot, setSpot] = useState(24000);
  const [strike, setStrike] = useState(24000);
  const [days, setDays] = useState(10);
  const [iv, setIv] = useState(14);
  const [rate, setRate] = useState(6.5);
  const t = days / 365;
  const p = bsPrice(spot, strike, t, rate / 100, iv / 100, kind);
  const g = bsGreeks(spot, strike, t, rate / 100, iv / 100, kind);
  const data = useMemo(() => {
    const out: { s: number; now: number; exp: number }[] = [];
    for (let s = strike - 600; s <= strike + 600; s += 20) out.push({ s, now: bsPrice(s, strike, t, rate / 100, iv / 100, kind), exp: intrinsicValue(s, strike, kind) });
    return out;
  }, [strike, t, rate, iv, kind]);
  return (
    <div className="panel space-y-4 p-4" data-testid="pricing-lab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <KindToggle kind={kind} setKind={setKind} />
        <div className="text-right"><div className="eyebrow">Theoretical price</div><div className="num text-2xl font-bold text-white">₹{p.toFixed(2)}</div></div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <MiniSlider label="Spot price" value={spot} min={23400} max={24600} step={10} onChange={setSpot} />
        <MiniSlider label="Strike" value={strike} min={23500} max={24500} step={50} onChange={setStrike} />
        <MiniSlider label="Days to expiry" value={days} min={0} max={60} step={1} onChange={setDays} fmt={(v) => `${v}d`} />
        <MiniSlider label="Implied vol" value={iv} min={5} max={50} step={1} onChange={setIv} fmt={(v) => `${v}%`} />
        <MiniSlider label="Interest rate" value={rate} min={0} max={10} step={0.25} onChange={setRate} fmt={(v) => `${v}%`} />
      </div>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="s" type="number" domain={['dataMin', 'dataMax']} tick={axis} />
            <YAxis tick={axis} width={40} />
            <Tooltip contentStyle={tip} labelFormatter={(l) => `Spot ${l}`} formatter={(v, n) => [`₹${Number(v).toFixed(1)}`, n === 'now' ? 'Price today' : 'Value at expiry']} />
            <Legend wrapperStyle={{ fontSize: 13 }} formatter={(v) => (v === 'now' ? 'Price today' : 'Value at expiry (intrinsic)')} />
            <ReferenceLine x={spot} stroke="#60a5fa" />
            <Line dataKey="now" stroke="#26d29a" strokeWidth={2.2} dot={false} isAnimationActive={false} />
            <Line dataKey="exp" stroke="#f5b84b" strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="grid grid-cols-4 gap-2 text-center">
        {[['Delta', g.delta.toFixed(3)], ['Gamma', g.gamma.toFixed(5)], ['Theta/day', g.theta.toFixed(2)], ['Vega', g.vega.toFixed(2)]].map(([k, v]) => <div key={k} className="rounded-lg border border-white/[0.07] bg-black/25 p-2"><div className="eyebrow">{k}</div><div className="num text-sm font-bold text-white">{v}</div></div>)}
      </div>
      <p className="text-xs text-white/45">The gap between the green curve and the dashed one is time value. It is widest at the money and shrinks as days run out or IV falls.</p>
    </div>
  );
}

type GreekKey = 'delta' | 'gamma' | 'theta' | 'vega';
const GREEK_INFO: Record<GreekKey, string> = {
  delta: 'Delta goes from 0 (deep OTM) to 1 (deep ITM) for calls. Near expiry the curve becomes a cliff: the option is either worth something or nothing.',
  gamma: 'Gamma peaks at the money and spikes as expiry approaches. That spike is why short options near expiry can turn violently.',
  theta: 'Theta (₹/day) is most negative at the money and grows sharply in the final days.',
  vega: 'Vega is largest at the money and for longer-dated options. Short-dated options care much less about IV changes.',
};

/** How a Greek varies across spot for three times to expiry. */
export function GreekCurves({ initial = 'delta', lock }: { initial?: GreekKey; lock?: boolean }) {
  const [greek, setGreek] = useState<GreekKey>(initial);
  const [kind, setKind] = useState<OptionKind>('CE');
  const K = 24000;
  const data = useMemo(() => {
    const out: Record<string, number>[] = [];
    for (let s = K - 700; s <= K + 700; s += 20) {
      const row: Record<string, number> = { s };
      for (const d of [30, 7, 1]) row[`d${d}`] = bsGreeks(s, K, d / 365, RATE, 0.14, kind)[greek];
      out.push(row);
    }
    return out;
  }, [greek, kind]);
  return (
    <div className="panel space-y-3 p-4" data-testid={`greek-curves-${greek}`}>
      <div className="flex flex-wrap items-center gap-2">
        {!lock && (['delta', 'gamma', 'theta', 'vega'] as const).map((k) => <button key={k} type="button" className={btn(greek === k)} onClick={() => setGreek(k)}>{k[0].toUpperCase() + k.slice(1)}</button>)}
        <div className="ml-auto"><KindToggle kind={kind} setKind={setKind} /></div>
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="s" type="number" domain={['dataMin', 'dataMax']} tick={axis} />
            <YAxis tick={axis} width={48} tickFormatter={(v: number) => (Math.abs(v) < 0.01 ? v.toFixed(4) : v.toFixed(2))} />
            <Tooltip contentStyle={tip} labelFormatter={(l) => `Spot ${l} (strike ${K})`} formatter={(v, n) => [Number(v).toFixed(4), String(n).replace('d', '') + ' days left']} />
            <Legend wrapperStyle={{ fontSize: 13 }} formatter={(v) => `${String(v).slice(1)} day${String(v) === 'd1' ? '' : 's'} left`} />
            <ReferenceLine x={K} stroke="#f5b84b" strokeDasharray="3 3" />
            <Line dataKey="d30" stroke="#60a5fa" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="d7" stroke="#26d29a" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="d1" stroke="#f4617f" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-xs leading-relaxed text-white/55">{GREEK_INFO[greek]}</p>
    </div>
  );
}

/** Theta decay for ITM / ATM / OTM calls, held at a constant spot. */
export function ThetaCompare() {
  const data = useMemo(() => Array.from({ length: 31 }, (_, k) => {
    const d = 30 - k;
    const t = d / 365;
    return { d, itm: bsPrice(24000, 23700, t, RATE, 0.14, 'CE') - 300, atm: bsPrice(24000, 24000, t, RATE, 0.14, 'CE'), otm: bsPrice(24000, 24300, t, RATE, 0.14, 'CE') };
  }), []);
  return (
    <div className="panel p-4" data-testid="theta-compare">
      <div className="eyebrow mb-1">Time value left (₹) · NIFTY held at 24000 · IV 14%</div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="d" reversed tick={axis} label={{ value: 'days to expiry', position: 'insideBottom', offset: -2, fill: '#7d889b', fontSize: 12 }} />
            <YAxis tick={axis} width={40} />
            <Tooltip contentStyle={tip} labelFormatter={(l) => `${l} days left`} formatter={(v, n) => [`₹${Number(v).toFixed(1)}`, n === 'itm' ? '23700 CE (ITM) time value' : n === 'atm' ? '24000 CE (ATM)' : '24300 CE (OTM)']} />
            <Legend wrapperStyle={{ fontSize: 13 }} formatter={(v) => (v === 'itm' ? 'ITM 23700' : v === 'atm' ? 'ATM 24000' : 'OTM 24300')} />
            <Line dataKey="atm" stroke="#f4617f" strokeWidth={2.2} dot={false} isAnimationActive={false} />
            <Line dataKey="itm" stroke="#60a5fa" strokeWidth={1.8} dot={false} isAnimationActive={false} />
            <Line dataKey="otm" stroke="#f5b84b" strokeWidth={1.8} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-xs text-white/50">ATM options carry the most time value, so they lose the most rupees per day, and the decay accelerates in the last week. OTM options lose a bigger <i>percentage</i>: they are all time value.</p>
    </div>
  );
}

/** IV crush around an event: long straddle P&L before vs after. */
export function VegaEvent() {
  const [pre, setPre] = useState(24);
  const [post, setPost] = useState(13);
  const [move, setMove] = useState(150);
  const K = 24000;
  const tBefore = 3 / 365;
  const tAfter = 2 / 365;
  const cost = bsPrice(K, K, tBefore, RATE, pre / 100, 'CE') + bsPrice(K, K, tBefore, RATE, pre / 100, 'PE');
  const after = bsPrice(K + move, K, tAfter, RATE, post / 100, 'CE') + bsPrice(K + move, K, tAfter, RATE, post / 100, 'PE');
  const noCrush = bsPrice(K + move, K, tAfter, RATE, pre / 100, 'CE') + bsPrice(K + move, K, tAfter, RATE, pre / 100, 'PE');
  const pnl = (after - cost) * 65;
  return (
    <div className="panel space-y-3 p-4" data-testid="vega-event">
      <p className="text-[0.8125rem] text-white/65">You buy the 24000 straddle (call + put) the day before a big announcement. The next day the news is out.</p>
      <MiniSlider label="IV before event" value={pre} min={10} max={40} step={1} onChange={setPre} fmt={(v) => `${v}%`} />
      <MiniSlider label="IV after event" value={post} min={8} max={40} step={1} onChange={setPost} fmt={(v) => `${v}%`} />
      <MiniSlider label="NIFTY moves" value={move} min={-400} max={400} step={10} onChange={setMove} fmt={(v) => `${v > 0 ? '+' : ''}${v}`} />
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2"><div className="eyebrow">Paid</div><div className="num font-bold text-white">₹{cost.toFixed(1)}</div></div>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2"><div className="eyebrow">Worth after</div><div className="num font-bold text-white">₹{after.toFixed(1)}</div></div>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2"><div className="eyebrow">P&L / lot</div><div className={`num font-bold ${pnl >= 0 ? 'pos' : 'neg'}`}>{pnl >= 0 ? '+' : '−'}₹{Math.abs(pnl).toFixed(0)}</div></div>
      </div>
      <p className="text-xs leading-relaxed text-white/50">Without the IV drop the straddle would be worth ₹{noCrush.toFixed(1)}. That difference is <b className="text-white/80">IV crush</b>: you were right that NIFTY would move, and can still lose because the uncertainty you paid for disappeared.</p>
    </div>
  );
}

/** Implied volatility across strikes from the live replay chain. */
export function IvSmile({ lab }: { lab: DemoLab }) {
  const data = lab.chain.filter((r) => r.ce.iv != null || r.pe.iv != null).map((r) => ({ k: r.strike, ce: r.ce.iv != null ? +(r.ce.iv * 100).toFixed(2) : null, pe: r.pe.iv != null ? +(r.pe.iv * 100).toFixed(2) : null }));
  return (
    <div className="panel p-4" data-testid="iv-smile">
      <div className="eyebrow mb-1">Implied volatility by strike · recorded chain at {lab.time}</div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="k" tick={axis} />
            <YAxis tick={axis} width={36} domain={['auto', 'auto']} unit="%" />
            <Tooltip contentStyle={tip} labelFormatter={(l) => `Strike ${l}`} formatter={(v, n) => [`${v}%`, n === 'ce' ? 'Call IV' : 'Put IV']} />
            <Legend wrapperStyle={{ fontSize: 13 }} formatter={(v) => (v === 'ce' ? 'Call IV' : 'Put IV')} />
            <ReferenceLine x={lab.atm} stroke="#f5b84b" strokeDasharray="3 3" label={{ value: 'ATM', fill: '#f5b84b', fontSize: 12, position: 'top' }} />
            <Line dataKey="ce" stroke="#26d29a" strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
            <Line dataKey="pe" stroke="#f4617f" strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-white/50">If Black-Scholes were exactly right, this line would be flat. In index options it usually slopes: lower strikes (downside puts) carry higher IV because traders pay up for crash protection. That shape is the <b className="text-white/75">volatility skew</b>.</p>
    </div>
  );
}

/** Put-call parity check on the live chain. */
export function ParityCheck({ lab }: { lab: DemoLab }) {
  const t = yearsLeft(lab.idx);
  const atmIdx = lab.chain.findIndex((r) => r.isAtm);
  const rows = lab.chain.slice(Math.max(0, atmIdx - 3), atmIdx + 4).filter((r) => r.ce.ltp != null && r.pe.ltp != null);
  return (
    <div className="panel overflow-x-auto p-4" data-testid="parity-check">
      <div className="eyebrow mb-2">C − P should equal S − K·e^(−rT) · NIFTY {lab.spot.toFixed(2)} at {lab.time}</div>
      <table className="w-full min-w-[480px] text-xs">
        <thead className="text-left text-caption uppercase tracking-wider text-white/40"><tr><th className="py-1">Strike</th><th className="text-right">Call</th><th className="text-right">Put</th><th className="text-right">C − P</th><th className="text-right">S − K·e^(−rT)</th><th className="text-right">Gap</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const lhs = r.ce.ltp! - r.pe.ltp!;
            const rhs = lab.spot - r.strike * Math.exp(-RATE * t);
            return (
              <tr key={r.strike} className="border-t border-white/[0.05]">
                <td className={`num py-1.5 ${r.isAtm ? 'text-amber-300' : 'text-white'}`}>{r.strike}</td>
                <td className="num text-right text-white/75">{r.ce.ltp!.toFixed(2)}</td>
                <td className="num text-right text-white/75">{r.pe.ltp!.toFixed(2)}</td>
                <td className="num text-right text-white">{lhs.toFixed(2)}</td>
                <td className="num text-right text-white">{rhs.toFixed(2)}</td>
                <td className="num text-right text-white/50">{(lhs - rhs).toFixed(2)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs leading-relaxed text-white/50">The gaps are tiny. (In this project the index line itself is reconstructed from parity, so they are near zero by design. On a live market, any meaningful gap is closed within moments by arbitrage traders.) Parity is why a long call + short put at the same strike behaves exactly like owning the index.</p>
    </div>
  );
}

/** Expected move from ATM IV, with probability bands. */
export function ExpectedMove({ lab }: { lab: DemoLab }) {
  const atm = lab.chain.find((r) => r.isAtm);
  const liveIv = atm && atm.ce.iv != null && atm.pe.iv != null ? (atm.ce.iv + atm.pe.iv) / 2 : 0.13;
  const [days, setDays] = useState(Math.max(1, Math.round(yearsLeft(lab.idx) * 365)));
  const [iv, setIv] = useState(Math.round(liveIv * 1000) / 10);
  const sd = lab.spot * (iv / 100) * Math.sqrt(days / 365);
  const straddle = atm && atm.ce.ltp != null && atm.pe.ltp != null ? atm.ce.ltp + atm.pe.ltp : null;
  const data = useMemo(() => {
    const out: { s: number; p: number }[] = [];
    const sig = (iv / 100) * Math.sqrt(days / 365);
    for (let s = lab.spot - 3.2 * sd; s <= lab.spot + 3.2 * sd; s += sd / 15) {
      const z = Math.log(s / lab.spot) / sig;
      out.push({ s: Math.round(s), p: Math.exp(-0.5 * z * z) });
    }
    return out;
  }, [lab.spot, sd, iv, days]);
  const probAbove = (x: number) => 1 - normCdf(Math.log(x / lab.spot) / ((iv / 100) * Math.sqrt(days / 365)));
  return (
    <div className="panel space-y-3 p-4" data-testid="expected-move">
      <MiniSlider label="Days ahead" value={days} min={1} max={30} step={1} onChange={setDays} fmt={(v) => `${v}d`} />
      <MiniSlider label="Implied vol" value={iv} min={6} max={40} step={0.5} onChange={setIv} fmt={(v) => `${v}%`} />
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <XAxis dataKey="s" type="number" domain={['dataMin', 'dataMax']} tick={axis} />
            <YAxis hide />
            <ReferenceLine x={Math.round(lab.spot - sd)} stroke="#f5b84b" strokeDasharray="3 3" label={{ value: '−1σ', fill: '#f5b84b', fontSize: 12, position: 'top' }} />
            <ReferenceLine x={Math.round(lab.spot + sd)} stroke="#f5b84b" strokeDasharray="3 3" label={{ value: '+1σ', fill: '#f5b84b', fontSize: 12, position: 'top' }} />
            <ReferenceLine x={Math.round(lab.spot)} stroke="#60a5fa" />
            <Area dataKey="p" stroke="#26d29a" fill="rgba(38,210,154,0.18)" isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2"><div className="eyebrow">1σ move</div><div className="num font-bold text-white">±{sd.toFixed(0)}</div></div>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2"><div className="eyebrow">~68% range</div><div className="num text-xs font-bold text-white">{(lab.spot - sd).toFixed(0)}–{(lab.spot + sd).toFixed(0)}</div></div>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2"><div className="eyebrow">~95% range</div><div className="num text-xs font-bold text-white">{(lab.spot - 2 * sd).toFixed(0)}–{(lab.spot + 2 * sd).toFixed(0)}</div></div>
        <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2"><div className="eyebrow">P(above +1σ)</div><div className="num font-bold text-white">{(probAbove(lab.spot + sd) * 100).toFixed(0)}%</div></div>
      </div>
      <p className="text-xs leading-relaxed text-white/50">Live ATM IV now: <b className="num text-white/80">{(liveIv * 100).toFixed(1)}%</b>. {straddle != null && <>Quick rule of thumb: the ATM straddle (₹{straddle.toFixed(0)}) ≈ 0.8 × the 1σ move to expiry, so the market is pricing roughly ±{(straddle / 0.8).toFixed(0)} points by expiry.</>}</p>
    </div>
  );
}
