import { useMemo, useState } from 'react';
import { bsPrice, impliedVol, normCdf, type OptionKind } from '@/features/demo/lib/blackScholes';
import { aggregate } from '@/features/demo/lib/candles';
import { BUNDLED_DAY } from '../lib/recorded';
import { MINUTES_PER_YEAR, parkinsonVol, realisedVol } from '../lib/volatility';
import { NumberField, Seg, Slider, Stat, ToolFrame } from './Bits';
import { CandleChart } from './CandleChart';
import { inr, pct } from './ui';

/** Backs out implied volatility from a quoted premium. */
export function IvSolver() {
  const [kind, setKind] = useState<OptionKind>('CE');
  const [spot, setSpot] = useState(23920);
  const [strike, setStrike] = useState(23900);
  const [days, setDays] = useState(7);
  const [price, setPrice] = useState(189.5);
  const iv = impliedVol(price, spot, strike, days / 365, 0.065, kind);
  const intrinsic = kind === 'CE' ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
  return (
    <ToolFrame title="Implied volatility solver" testId="iv-solver" note="The solver searches for the volatility that makes Black-Scholes return the market price (Newton's method with a bisection fallback). Below intrinsic value there is no answer: the price itself is inconsistent with the model. Defaults are the recorded 23,900 call at 13:19 on 23 Jun 2026.">
      <Seg label="Option type" value={kind} onChange={setKind} options={[{ v: 'CE', label: 'Call' }, { v: 'PE', label: 'Put' }]} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumberField label="NIFTY" value={spot} onChange={setSpot} />
        <NumberField label="Strike" value={strike} onChange={setStrike} step={50} />
        <NumberField label="Days to expiry" value={days} onChange={setDays} step={0.5} />
        <NumberField label="Option price (₹)" value={price} onChange={setPrice} step={0.5} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="iv-result">
        <Stat label="Implied volatility" value={iv != null ? `${(iv * 100).toFixed(2)}%` : 'No solution'} className="text-emerald-300" />
        <Stat label="Intrinsic value" value={`₹${intrinsic.toFixed(2)}`} />
        <Stat label="Time value" value={`₹${Math.max(0, price - intrinsic).toFixed(2)}`} />
      </div>
    </ToolFrame>
  );
}

/** Futures fair value and basis (cost of carry). */
export function FairValueCalc() {
  const [spot, setSpot] = useState(24000);
  const [rate, setRate] = useState(6.5);
  const [div, setDiv] = useState(1.2);
  const [days, setDays] = useState(30);
  const [market, setMarket] = useState(24140);
  const fair = spot * Math.exp(((rate - div) / 100) * (days / 365));
  const gap = market - fair;
  return (
    <ToolFrame title="Futures fair value (cost of carry)" testId="fair-value" note="Fair value = spot × e^((r − dividend yield) × T). A futures price above fair value invites 'cash-and-carry' arbitrage (buy the shares, sell the future); below it invites the reverse. In India most retail traders cannot short shares overnight, which is one reason small gaps can persist. Arbitrage mutual funds earn roughly the carry by running this trade at scale.">
      <div className="grid gap-2 sm:grid-cols-2">
        <Slider label="NIFTY spot" value={spot} min={18000} max={28000} step={50} onChange={setSpot} />
        <Slider label="Interest rate" value={rate} min={3} max={10} step={0.25} onChange={setRate} fmt={(v) => `${v}%`} />
        <Slider label="Dividend yield" value={div} min={0} max={3} step={0.1} onChange={setDiv} fmt={(v) => `${v}%`} />
        <Slider label="Days to expiry" value={days} min={1} max={90} step={1} onChange={setDays} fmt={(v) => `${v}d`} />
        <Slider label="Futures market price" value={market} min={spot - 300} max={spot + 600} step={5} onChange={setMarket} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="fair-value-result">
        <Stat label="Fair value" value={fair.toFixed(1)} />
        <Stat label="Fair basis (pts)" value={(fair - spot).toFixed(1)} />
        <Stat label="Market basis (pts)" value={(market - spot).toFixed(1)} />
        <Stat label="Rich (+) / cheap (−)" value={gap.toFixed(1)} className={Math.abs(gap) < 10 ? 'text-white' : gap > 0 ? 'text-amber-300' : 'text-sky-300'} />
      </div>
    </ToolFrame>
  );
}

/** Matches notional between NIFTY and BANKNIFTY legs of an inter-index spread. */
export function NotionalMatcher() {
  const [nifty, setNifty] = useState(24000);
  const [bank, setBank] = useState(52000);
  const [nLot, setNLot] = useState(65);
  const [bLot, setBLot] = useState(30);
  const [nLots, setNLots] = useState(2);
  const nNot = nifty * nLot * nLots;
  const bLotsExact = nNot / (bank * bLot);
  const bLots = Math.max(1, Math.round(bLotsExact));
  return (
    <ToolFrame title="Inter-index spread: notional matcher" testId="notional-matcher" note="Lot sizes change from time to time; the defaults are the ones used elsewhere in this project. Matching notional keeps the spread about relative performance rather than overall market direction. Matching beta or volatility instead is a refinement desks use.">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <NumberField label="NIFTY level" value={nifty} onChange={setNifty} step={50} />
        <NumberField label="BANKNIFTY level" value={bank} onChange={setBank} step={100} />
        <NumberField label="NIFTY lot size" value={nLot} onChange={setNLot} />
        <NumberField label="BANKNIFTY lot size" value={bLot} onChange={setBLot} />
        <NumberField label="NIFTY lots" value={nLots} onChange={setNLots} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="notional-result">
        <Stat label="NIFTY notional" value={inr(nNot)} />
        <Stat label="BANKNIFTY lots (exact)" value={bLotsExact.toFixed(2)} />
        <Stat label="BANKNIFTY lots (rounded)" value={bLots} className="text-amber-300" />
        <Stat label="Leftover mismatch" value={inr(nNot - bLots * bank * bLot)} />
      </div>
    </ToolFrame>
  );
}

/** Close-to-close vs high-low (Parkinson) realised volatility on the recorded day. */
export function RealisedVolCompare() {
  const [tf, setTf] = useState(5);
  const c = aggregate(BUNDLED_DAY.candles, tf);
  const ppy = MINUTES_PER_YEAR / tf;
  const cc = realisedVol(c.map((x) => x.close), ppy);
  const pk = parkinsonVol(c.map((x) => x.high), c.map((x) => x.low), ppy);
  return (
    <ToolFrame title="Two ways to measure realised volatility" testId="realised-vol" note="Close-to-close uses only each candle's close; Parkinson uses each candle's high and low, so it notices intrabar swings and needs fewer bars for the same accuracy. Both are annualised from the recorded 23 Jun 2026 session and exclude overnight gaps.">
      <Seg label="Timeframe" value={tf} onChange={setTf} options={[{ v: 1, label: '1-minute' }, { v: 5, label: '5-minute' }, { v: 15, label: '15-minute' }]} />
      <div className="grid grid-cols-3 gap-2" data-testid="realised-vol-result">
        <Stat label="Bars" value={c.length} />
        <Stat label="Close-to-close" value={pct(cc)} />
        <Stat label="Parkinson (high-low)" value={pct(pk)} />
      </div>
    </ToolFrame>
  );
}

/** Lognormal probabilities: finish above/below, finish between, and touch. */
export function ProbabilityCalc() {
  const [spot, setSpot] = useState(24000);
  const [level, setLevel] = useState(24400);
  const [iv, setIv] = useState(14);
  const [days, setDays] = useState(7);
  const t = days / 365;
  const sd = (iv / 100) * Math.sqrt(t);
  const z = (Math.log(level / spot) + 0.5 * sd * sd) / sd;
  const above = 1 - normCdf(z);
  const finish = level >= spot ? above : 1 - above;
  const touch = Math.min(1, 2 * finish);
  return (
    <ToolFrame title="Probability calculator" testId="probability-calc" note="Assumes a lognormal market with zero drift at the chosen volatility. 'Touch' uses the reflection-principle shortcut (about twice the finishing probability), which is close for short periods. Real markets jump and trend, so read these as rough model numbers.">
      <div className="grid gap-2 sm:grid-cols-2">
        <Slider label="NIFTY now" value={spot} min={20000} max={27000} step={50} onChange={setSpot} />
        <Slider label="Level" value={level} min={spot * 0.9} max={spot * 1.1} step={50} onChange={setLevel} />
        <Slider label="Implied vol" value={iv} min={6} max={40} step={0.5} onChange={setIv} fmt={(v) => `${v}%`} />
        <Slider label="Days" value={days} min={1} max={60} step={1} onChange={setDays} fmt={(v) => `${v}d`} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="probability-result">
        <Stat label={`Finish above ${Math.round(level)}`} value={pct(above)} />
        <Stat label={`Finish below ${Math.round(level)}`} value={pct(1 - above)} />
        <Stat label="Touch before expiry" value={pct(touch)} className="text-amber-300" />
        <Stat label="1-sd move (pts)" value={Math.round(spot * sd)} />
      </div>
    </ToolFrame>
  );
}

type View = 'bull' | 'bear' | 'neutral' | 'move';
type Vol = 'low' | 'mid' | 'high';
const PLAYBOOK: Record<View, Record<Vol, { pick: string; why: string }[]>> = {
  bull: {
    low: [{ pick: 'Long call or bull call spread', why: 'Options are cheap; buying premium costs little extra.' }, { pick: 'Long-dated ITM call', why: 'Behaves like owning the index with capped downside.' }],
    mid: [{ pick: 'Bull call spread', why: 'Cuts cost and vega; profit capped where you expect the move to stop.' }, { pick: 'Diagonal call spread', why: 'Long-dated call financed by short near-dated calls.' }],
    high: [{ pick: 'Bull put spread', why: 'Sells expensive premium with defined risk.' }, { pick: 'Cash-secured put', why: 'Get paid to wait for a lower buying price (stocks).' }],
  },
  bear: {
    low: [{ pick: 'Long put or bear put spread', why: 'Cheap insurance-style exposure to a fall.' }],
    mid: [{ pick: 'Bear put spread', why: 'Lower cost than a put; profit capped at the lower strike.' }, { pick: 'Put backspread', why: 'Wants a sharp fall; small loss if nothing happens.' }],
    high: [{ pick: 'Bear call spread', why: 'Collects rich call premium with defined risk.' }],
  },
  neutral: {
    low: [{ pick: 'Long butterfly or calendar', why: 'Cheap structures that profit from staying put without selling cheap vol naked.' }],
    mid: [{ pick: 'Iron condor (wide)', why: 'Defined-risk range trade.' }, { pick: 'Calendar spread', why: 'Profits from faster decay of the near option.' }],
    high: [{ pick: 'Iron condor or iron butterfly', why: 'Sells rich premium on both sides with a cap on losses.' }, { pick: 'Covered call (if you own the stock)', why: 'Turns high IV into income on shares you hold.' }],
  },
  move: {
    low: [{ pick: 'Long straddle or strangle', why: 'Buys movement while it is cheap.' }, { pick: 'Call or put backspread', why: 'Pays off in one direction for little cost.' }],
    mid: [{ pick: 'Long strangle', why: 'Cheaper than a straddle; needs a larger move.' }],
    high: [{ pick: 'Usually stand aside', why: 'Movement is already priced in; buying expensive straddles before events tends to lose to IV crush.' }],
  },
};

/** Picks strategy families from a market view and the volatility regime. */
export function OutlookPicker() {
  const [view, setView] = useState<View>('bull');
  const [vol, setVol] = useState<Vol>('mid');
  return (
    <ToolFrame title="Strategy by outlook" testId="outlook-picker" note="A starting point, not a rule. Also ask: how long do I expect this to take, how much can I lose, and what will I do if I am wrong?">
      <div className="flex flex-wrap gap-3">
        <Seg label="Market view" value={view} onChange={setView} options={[{ v: 'bull', label: 'Bullish' }, { v: 'bear', label: 'Bearish' }, { v: 'neutral', label: 'Range-bound' }, { v: 'move', label: 'Big move, unsure way' }]} />
        <Seg label="Implied volatility" value={vol} onChange={setVol} options={[{ v: 'low', label: 'IV low' }, { v: 'mid', label: 'IV normal' }, { v: 'high', label: 'IV high' }]} />
      </div>
      <ul className="space-y-2" data-testid="outlook-result">
        {PLAYBOOK[view][vol].map((p) => <li key={p.pick} className="rounded-lg border border-white/[0.07] bg-black/25 p-3 text-[0.8125rem]"><b className="text-white">{p.pick}.</b> <span className="text-white/65">{p.why}</span></li>)}
      </ul>
    </ToolFrame>
  );
}

/** F&O turnover for tax-audit purposes: the sum of absolute trade results. */
export function TurnoverCalc() {
  const [txt, setTxt] = useState('12500, -8200, 4300, -15600, 2100, -900, 7600');
  const vals = txt.split(/[\s,;]+/).map(Number).filter((x) => Number.isFinite(x) && x !== 0);
  const turnover = vals.reduce((a, x) => a + Math.abs(x), 0);
  const net = vals.reduce((a, x) => a + x, 0);
  return (
    <ToolFrame title="F&O turnover estimator" testId="turnover-calc" note="Under the ICAI guidance commonly followed for derivatives, turnover is the sum of the absolute profit and loss of each trade (squared-off positions). It decides whether a tax audit applies; it is not your income. Tax rules and thresholds change with each Budget: confirm with a chartered accountant before filing.">
      <label className="block text-xs text-white/60">Trade results in ₹ (profits positive, losses negative), separated by commas
        <textarea value={txt} onChange={(e) => setTxt(e.target.value)} rows={2} aria-label="Trade results" className="num mt-1 w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white" />
      </label>
      <div className="grid grid-cols-3 gap-2" data-testid="turnover-result">
        <Stat label="Trades" value={vals.length} />
        <Stat label="Turnover" value={inr(turnover)} className="text-amber-300" />
        <Stat label="Net result" value={inr(net)} className={net >= 0 ? 'text-emerald-300' : 'text-rose-300'} />
      </div>
    </ToolFrame>
  );
}

/** Contract value check against SEBI's minimum contract size for index derivatives. */
export function LotSizeCheck() {
  const [level, setLevel] = useState(24000);
  const [lot, setLot] = useState(65);
  const value = level * lot;
  return (
    <ToolFrame title="Contract value check" testId="lot-size-check" note="SEBI's 2024 framework set the minimum value of an index derivatives contract at ₹15 lakh when it is introduced or revised, and exchanges review lot sizes periodically. The exact rules and review schedule are in NSE circulars.">
      <div className="grid gap-2 sm:grid-cols-2">
        <Slider label="Index level" value={level} min={10000} max={60000} step={100} onChange={setLevel} />
        <Slider label="Lot size" value={lot} min={15} max={150} step={5} onChange={setLot} />
      </div>
      <div className="grid grid-cols-2 gap-2" data-testid="lot-size-result">
        <Stat label="Contract value" value={inr(value)} />
        <Stat label="Against ₹15 lakh" value={value >= 1_500_000 ? 'At or above' : 'Below'} className={value >= 1_500_000 ? 'text-emerald-300' : 'text-amber-300'} />
      </div>
    </ToolFrame>
  );
}

/** The same recorded data as a line chart, an OHLC bar chart and candlesticks. */
export function ChartStyles() {
  const [style, setStyle] = useState<'line' | 'bar' | 'candle'>('candle');
  const [tf, setTf] = useState(15);
  const c = useMemo(() => aggregate(BUNDLED_DAY.candles, tf), [tf]);
  const W = 640;
  const H = 220;
  const hi = Math.max(...c.map((x) => x.high));
  const lo = Math.min(...c.map((x) => x.low));
  const slot = (W - 60) / c.length;
  const x = (i: number) => 10 + slot * i + slot / 2;
  const y = (v: number) => 12 + (1 - (v - lo) / (hi - lo || 1)) * (H - 24);
  return (
    <ToolFrame title="Line, bar and candle: the same data three ways" testId="chart-styles" note={`NIFTY on ${BUNDLED_DAY.date}. The candle makes the open-to-close battle visible at a glance through colour and body size; the bar chart has the same four prices but hides them in small ticks; the line keeps only the close.`}>
      <div className="flex flex-wrap gap-3">
        <Seg label="Chart style" value={style} onChange={setStyle} options={[{ v: 'line', label: 'Line' }, { v: 'bar', label: 'OHLC bars' }, { v: 'candle', label: 'Candles' }]} />
        <Seg label="Timeframe" value={tf} onChange={setTf} options={[{ v: 5, label: '5-minute' }, { v: 15, label: '15-minute' }, { v: 30, label: '30-minute' }]} />
      </div>
      {style === 'candle' ? (
        <CandleChart candles={c} height={H} />
      ) : (
        <div className="overflow-x-auto rounded-lg bg-black/30">
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${style} chart`}>
            {style === 'line' ? (
              <polyline fill="none" stroke="#60a5fa" strokeWidth={1.8} points={c.map((k, i) => `${x(i)},${y(k.close)}`).join(' ')} />
            ) : (
              c.map((k, i) => {
                const col = k.close >= k.open ? '#2dd4a0' : '#f4617f';
                return (
                  <g key={i} stroke={col} strokeWidth={1.4}>
                    <line x1={x(i)} x2={x(i)} y1={y(k.high)} y2={y(k.low)} />
                    <line x1={x(i) - slot * 0.3} x2={x(i)} y1={y(k.open)} y2={y(k.open)} />
                    <line x1={x(i)} x2={x(i) + slot * 0.3} y1={y(k.close)} y2={y(k.close)} />
                  </g>
                );
              })
            )}
          </svg>
        </div>
      )}
    </ToolFrame>
  );
}

/** Price of a European option at different days to expiry: shows the time-value "bend" around the strike. */
export function PriceCurveDays() {
  const [kind, setKind] = useState<OptionKind>('CE');
  const [iv, setIv] = useState(14);
  const K = 24000;
  const days = [30, 7, 1, 0];
  const pts = Array.from({ length: 41 }, (_, k) => 23400 + k * 30);
  const W = 640;
  const H = 220;
  const vals = days.map((d) => pts.map((s) => bsPrice(s, K, d / 365, 0.065, iv / 100, kind)));
  const max = Math.max(...vals.flat());
  const x = (i: number) => 30 + (i * (W - 40)) / (pts.length - 1);
  const y = (v: number) => 10 + (1 - v / max) * (H - 30);
  const colours = ['#c084fc', '#60a5fa', '#f5b84b', '#2dd4a0'];
  return (
    <ToolFrame title="Option price vs index, at different times" testId="price-curve" note="The green line at 0 days is intrinsic value. The gap between each curve and the green line is time value: largest at the strike and shrinking as expiry approaches.">
      <div className="flex flex-wrap items-center gap-3">
        <Seg label="Option type" value={kind} onChange={setKind} options={[{ v: 'CE', label: '24000 Call' }, { v: 'PE', label: '24000 Put' }]} />
        <div className="w-64"><Slider label="Implied vol" value={iv} min={6} max={40} step={1} onChange={setIv} fmt={(v) => `${v}%`} /></div>
      </div>
      <div className="overflow-x-auto rounded-lg bg-black/30">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Option price curves">
          <line x1={x(20)} x2={x(20)} y1={10} y2={H - 20} stroke="rgba(255,255,255,0.2)" strokeDasharray="3 3" />
          <text x={x(20) + 4} y={H - 8} fontSize="11" fill="rgba(255,255,255,0.5)">strike 24000</text>
          {vals.map((v, j) => <polyline key={j} fill="none" stroke={colours[j]} strokeWidth={j === 3 ? 2.2 : 1.6} points={v.map((p, i) => `${x(i)},${y(p)}`).join(' ')} />)}
        </svg>
        <div className="flex flex-wrap gap-3 px-3 pb-2 text-caption">{days.map((d, j) => <span key={d} style={{ color: colours[j] }}>— {d === 0 ? 'at expiry' : `${d} days left`}</span>)}</div>
      </div>
    </ToolFrame>
  );
}
