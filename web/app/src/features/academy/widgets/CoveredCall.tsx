import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { bsPrice } from '@/features/demo/lib/blackScholes';
import { coveredCall, coveredCallProfitAt, rollCoveredCall, stockProfitAt, type CoveredCallInput } from '../lib/coveredCall';
import { NumberField, Seg, Slider, Stat, ToolFrame } from './Bits';
import { axisTick, inr, pct, tipStyle } from './ui';

/** Covered-call return calculator (cash basis) for a physically settled NSE stock option. */
export function CoveredCallCalc() {
  const [i, setI] = useState<CoveredCallInput>({ stockPrice: 1420, strike: 1480, premium: 21, shares: 500, days: 30, dividend: 0, costs: 400 });
  const r = coveredCall(i);
  const set = (k: keyof CoveredCallInput) => (v: number) => setI({ ...i, [k]: v });
  const data = useMemo(() => {
    const out: { x: number; cc: number; stock: number }[] = [];
    for (let k = 0; k <= 40; k++) {
      const x = Math.round(i.stockPrice * (0.85 + (0.3 * k) / 40));
      out.push({ x, cc: Math.round(coveredCallProfitAt(i, x)), stock: Math.round(stockProfitAt(i, x) - (i.costs ?? 0)) });
    }
    return out;
  }, [i]);
  return (
    <ToolFrame title="Covered-call return calculator" testId="covered-call-calc" note="Cash basis: the shares are paid for in full, the premium received reduces the money you have at risk. Annualised figures simply scale the period return to 365 days; they assume you could repeat the trade on the same terms, which is never guaranteed. Lot sizes vary by stock; check NSE's current list.">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumberField label="Stock price (₹)" value={i.stockPrice} onChange={set('stockPrice')} step={1} />
        <NumberField label="Call strike (₹)" value={i.strike} onChange={set('strike')} step={10} />
        <NumberField label="Premium received (₹/share)" value={i.premium} onChange={set('premium')} step={0.5} />
        <NumberField label="Shares (lot size)" value={i.shares} onChange={set('shares')} step={1} />
        <NumberField label="Days to expiry" value={i.days} onChange={set('days')} step={1} />
        <NumberField label="Dividend before expiry (₹/share)" value={i.dividend ?? 0} onChange={set('dividend')} step={0.5} />
        <NumberField label="Total costs (₹)" value={i.costs ?? 0} onChange={set('costs')} step={50} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="covered-call-results">
        <Stat label="Net investment" value={inr(r.netInvestment)} />
        <Stat label="Return if called" value={pct(r.returnIfCalled, 2)} className="text-emerald-300" hint={`Profit ${inr(r.profitIfCalled)}`} />
        <Stat label="Return if unchanged" value={pct(r.returnIfUnchanged, 2)} className="text-emerald-300" hint={`Profit ${inr(r.profitIfUnchanged)}`} />
        <Stat label="Breakeven price" value={`₹${r.breakeven.toFixed(2)}`} className="text-amber-300" />
        <Stat label="Annualised if called" value={pct(r.annualisedIfCalled)} />
        <Stat label="Annualised if unchanged" value={pct(r.annualisedIfUnchanged)} />
        <Stat label="Downside protection" value={pct(r.downsideProtection, 2)} />
        <Stat label="Max profit" value={inr(r.profitIfCalled)} className="text-emerald-300" />
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 12, left: 4, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="x" tick={axisTick} />
            <YAxis tick={axisTick} width={56} tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`} />
            <Tooltip contentStyle={tipStyle} labelFormatter={(l) => `Stock at ₹${l}`} formatter={(v, n) => [inr(Number(v)), n === 'cc' ? 'Covered call' : 'Stock only']} />
            <Legend wrapperStyle={{ fontSize: 13 }} formatter={(v) => (v === 'cc' ? 'Covered call' : 'Stock only')} />
            <ReferenceLine y={0} stroke="rgba(255,255,255,0.35)" />
            <ReferenceLine x={i.strike} stroke="#f5b84b" strokeDasharray="3 3" />
            <Line dataKey="cc" stroke="#2dd4a0" strokeWidth={2.2} dot={false} isAnimationActive={false} />
            <Line dataKey="stock" stroke="#60a5fa" strokeWidth={1.5} strokeDasharray="5 3" dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ToolFrame>
  );
}

/** Roll simulator: move the stock, then roll the short call up, down or out and see the new picture. */
export function RollSimulator() {
  const base: CoveredCallInput = { stockPrice: 1420, strike: 1480, premium: 21, shares: 500, days: 30 };
  const [now, setNow] = useState(1500);
  const [daysPassed, setDaysPassed] = useState(20);
  const [newStrike, setNewStrike] = useState(1540);
  const [newDays, setNewDays] = useState(38);
  const [iv, setIv] = useState(24);
  const [rollCostsOn, setRollCostsOn] = useState<'yes' | 'no'>('yes');
  const left = Math.max(0, base.days - daysPassed);
  const buyBack = bsPrice(now, base.strike, left / 365, 0.065, iv / 100, 'CE');
  const newPremium = bsPrice(now, newStrike, newDays / 365, 0.065, iv / 100, 'CE');
  const roll = rollCoveredCall({ base, buyBack, newStrike, newPremium, newDays, rollCosts: rollCostsOn === 'yes' ? 300 : 0 });
  const stay = coveredCallProfitAt(base, now);
  const label: Record<typeof roll.kind, string> = { up: 'Roll up', down: 'Roll down', out: 'Roll out', 'up-and-out': 'Roll up and out', 'down-and-out': 'Roll down and out' };
  return (
    <ToolFrame title="Covered-call roll simulator" testId="roll-simulator" note="Option prices here are Black-Scholes estimates at the chosen IV. Real fills cross the bid-ask spread twice per roll (buy back, sell new), which is why the costs switch matters. Rolling never erases a loss; it trades one set of outcomes for another.">
      <p className="text-[0.8125rem] text-white/60">You bought 500 shares at ₹1,420 and sold the 1,480 call for ₹21 with 30 days left. Move the stock and the clock, then choose a new call.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Slider label="Stock price now" value={now} min={1250} max={1650} step={5} onChange={setNow} fmt={(v) => `₹${v}`} />
        <Slider label="Days passed" value={daysPassed} min={0} max={30} step={1} onChange={setDaysPassed} fmt={(v) => `${v}d`} />
        <Slider label="New strike" value={newStrike} min={1300} max={1700} step={20} onChange={setNewStrike} fmt={(v) => `₹${v}`} />
        <Slider label="New expiry (days)" value={newDays} min={Math.max(1, left)} max={95} step={1} onChange={setNewDays} fmt={(v) => `${v}d`} />
        <Slider label="Implied vol" value={iv} min={10} max={60} step={1} onChange={setIv} fmt={(v) => `${v}%`} />
        <div className="flex items-center gap-2 text-xs text-white/60">Include ₹300 roll costs <Seg label="Roll costs" value={rollCostsOn} onChange={setRollCostsOn} options={[{ v: 'yes', label: 'Yes' }, { v: 'no', label: 'No' }]} /></div>
      </div>
      <div className="rounded-lg border border-sky-400/25 bg-sky-400/[0.05] p-3 text-[0.8125rem] text-white/80" data-testid="roll-kind"><b className="text-sky-200">{label[roll.kind]}</b>: buy back the 1,480 call at ₹{buyBack.toFixed(2)} and sell the {newStrike} call ({newDays}d) at ₹{newPremium.toFixed(2)}.</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Cash from the roll" value={inr(roll.rollCash)} className={roll.rollCash >= 0 ? 'text-emerald-300' : 'text-rose-300'} />
        <Stat label="New breakeven" value={`₹${roll.breakeven.toFixed(1)}`} className="text-amber-300" />
        <Stat label="Profit if new call is exercised" value={inr(roll.profitIfCalled)} />
        <Stat label="Profit if you let it be called now" value={inr(stay)} hint="Shares delivered at the old strike (if in the money at expiry)" />
      </div>
    </ToolFrame>
  );
}
