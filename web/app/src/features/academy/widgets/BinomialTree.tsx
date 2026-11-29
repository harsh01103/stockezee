import { useState } from 'react';
import { bsPrice, type OptionKind } from '@/features/demo/lib/blackScholes';
import { binomialPrice } from '../lib/binomial';
import { Seg, Slider, Stat, ToolFrame } from './Bits';

/** Interactive Cox-Ross-Rubinstein tree: up to 6 drawn steps, plus a convergence readout. */
export function BinomialTree() {
  const [kind, setKind] = useState<OptionKind>('PE');
  const [style, setStyle] = useState<'european' | 'american'>('american');
  const [steps, setSteps] = useState(4);
  const [spot, setSpot] = useState(24000);
  const [strike, setStrike] = useState(24200);
  const [days, setDays] = useState(30);
  const [iv, setIv] = useState(16);
  const [rate, setRate] = useState(6.5);
  const input = { spot, strike, years: days / 365, rate: rate / 100, sigma: iv / 100, kind, style };
  const tree = binomialPrice({ ...input, steps });
  const fine = binomialPrice({ ...input, steps: 300 }, 0).price;
  const bs = bsPrice(spot, strike, days / 365, rate / 100, iv / 100, kind);

  const W = 640;
  const H = 300;
  const x = (i: number) => 40 + (i * (W - 110)) / steps;
  const y = (i: number, j: number) => H / 2 - (j - i / 2) * (H / (steps + 1.5));

  return (
    <ToolFrame title="Binomial tree visualiser" testId="binomial-tree" note={<>Each step the index moves up by ×{tree.u.toFixed(4)} or down by ×{tree.d.toFixed(4)}. The risk-neutral up-probability p = {tree.p.toFixed(3)} makes the tree grow at the risk-free rate. Values are worked backwards from expiry: each node is the discounted average of its two children{style === 'american' ? ', or exercise value if that is higher (orange nodes)' : ''}. NSE options are European; the American switch shows why early exercise matters elsewhere.</>}>
      <div className="flex flex-wrap gap-3">
        <Seg label="Option type" value={kind} onChange={setKind} options={[{ v: 'CE', label: 'Call' }, { v: 'PE', label: 'Put' }]} />
        <Seg label="Exercise style" value={style} onChange={setStyle} options={[{ v: 'european', label: 'European' }, { v: 'american', label: 'American' }]} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Slider label="Steps drawn" value={steps} min={1} max={6} step={1} onChange={setSteps} />
        <Slider label="Index" value={spot} min={22000} max={26000} step={50} onChange={setSpot} />
        <Slider label="Strike" value={strike} min={22000} max={26000} step={50} onChange={setStrike} />
        <Slider label="Days to expiry" value={days} min={1} max={365} step={1} onChange={setDays} fmt={(v) => `${v}d`} />
        <Slider label="Volatility" value={iv} min={5} max={60} step={1} onChange={setIv} fmt={(v) => `${v}%`} />
        <Slider label="Interest rate" value={rate} min={0} max={15} step={0.5} onChange={setRate} fmt={(v) => `${v}%`} />
      </div>
      <div className="overflow-x-auto rounded-lg bg-black/30">
        <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[560px]" role="img" aria-label="Binomial price tree">
          {tree.nodes.slice(0, steps).map((row, i) =>
            row.map((n) => (
              <g key={`e${i}-${n.ups}`}>
                <line x1={x(i)} y1={y(i, n.ups)} x2={x(i + 1)} y2={y(i + 1, n.ups + 1)} stroke="rgba(255,255,255,0.15)" />
                <line x1={x(i)} y1={y(i, n.ups)} x2={x(i + 1)} y2={y(i + 1, n.ups)} stroke="rgba(255,255,255,0.15)" />
              </g>
            )),
          )}
          {tree.nodes.map((row, i) =>
            row.map((n) => (
              <g key={`n${i}-${n.ups}`}>
                <rect x={x(i) - 34} y={y(i, n.ups) - 15} width={68} height={30} rx={6} fill={n.exercise ? 'rgba(245,184,75,0.25)' : 'rgba(255,255,255,0.06)'} stroke={n.exercise ? '#f5b84b' : 'rgba(255,255,255,0.15)'} />
                <text x={x(i)} y={y(i, n.ups) - 2} textAnchor="middle" fontSize="11" fill="rgba(255,255,255,0.55)">{n.spot.toFixed(0)}</text>
                <text x={x(i)} y={y(i, n.ups) + 10} textAnchor="middle" fontSize="12" fontWeight="700" fill={i === 0 ? '#2dd4a0' : 'white'}>₹{n.value.toFixed(1)}</text>
              </g>
            )),
          )}
        </svg>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={`Tree price (${steps} steps)`} value={`₹${tree.price.toFixed(2)}`} className="text-emerald-300" />
        <Stat label="Tree price (300 steps)" value={`₹${fine.toFixed(2)}`} />
        <Stat label="Black-Scholes (European)" value={`₹${bs.toFixed(2)}`} />
        <Stat label="Early-exercise value" value={style === 'american' ? `₹${Math.max(0, fine - binomialPrice({ ...input, style: 'european', steps: 300 }, 0).price).toFixed(2)}` : '–'} className="text-amber-300" />
      </div>
    </ToolFrame>
  );
}
