import { useMemo, useState } from 'react';
import { boxSpread, conversion, reversal, scanBoxes, scanParity } from '../lib/arbitrage';
import { chainAt, yearsLeftAt } from '../lib/recorded';
import { NumberField, Seg, Slider, Stat, ToolFrame } from './Bits';
import { DayMinutePicker } from './DayPicker';
import { inr, num, tone } from './ui';
import { useRecordedDay } from './useRecorded';

/** Manual conversion / reversal calculator. */
export function ConversionCalc() {
  const [u, setU] = useState(24060);
  const [k, setK] = useState(24000);
  const [c, setC] = useState(182);
  const [p, setP] = useState(118);
  const [days, setDays] = useState(7);
  const [costs, setCosts] = useState(1.5);
  const [fut, setFut] = useState<'futures' | 'spot'>('futures');
  const i = { underlying: u, call: c, put: p, strike: k, rate: 0.065, years: days / 365, costs, useFutures: fut === 'futures' };
  const conv = conversion(i);
  const rev = reversal(i);
  return (
    <ToolFrame title="Conversion and reversal calculator" testId="conversion-calc" note="Per-unit results; multiply by the lot size (65 for NIFTY at the time of writing) for rupees. 'Costs' should include brokerage, STT, exchange charges and the bid-ask you give up on all three legs. Index options are cash-settled, so the locked value arrives as cash at expiry.">
      <Seg label="Underlying leg" value={fut} onChange={setFut} options={[{ v: 'futures', label: 'Using futures' }, { v: 'spot', label: 'Using the stock (cash)' }]} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
        <NumberField label={fut === 'futures' ? 'Futures price' : 'Stock price'} value={u} onChange={setU} />
        <NumberField label="Strike" value={k} onChange={setK} step={50} />
        <NumberField label="Call price" value={c} onChange={setC} step={0.5} />
        <NumberField label="Put price" value={p} onChange={setP} step={0.5} />
        <NumberField label="Days to expiry" value={days} onChange={setDays} />
        <NumberField label="Costs per unit" value={costs} onChange={setCosts} step={0.1} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="conversion-results">
        <Stat label="Conversion profit / unit" value={num(conv.profit)} className={tone(conv.profit)} />
        <Stat label="Reversal profit / unit" value={num(rev.profit)} className={tone(rev.profit)} />
        <Stat label="Conversion, one NIFTY lot" value={inr(conv.profit * 65)} className={tone(conv.profit)} />
        <Stat label="Carry cost / unit" value={num(conv.carry)} />
      </div>
    </ToolFrame>
  );
}

/** Scans a recorded chain for parity outliers and box spreads, at last price or at the real bid/ask. */
export function ArbitrageChecker() {
  const [date, setDate] = useState<string | null>(null);
  const [minute, setMinute] = useState(60);
  const [costs, setCosts] = useState(1.2);
  const { day, loading } = useRecordedDay('NIFTY', date);
  const [basis, setBasis] = useState<'ltp' | 'book'>('ltp');
  const idx = Math.min(minute, day.times.length - 1);
  const useBook = basis === 'book' && day.hasBook;
  const res = useMemo(() => {
    const chain = chainAt(day, idx);
    const T = yearsLeftAt(day, idx);
    const quotes = chain.map((r) => ({ strike: r.strike, call: r.ce.ltp, put: r.pe.ltp }));
    const parity = scanParity(quotes, day.rate, T, costs);
    let boxes;
    if (useBook) {
      const v = chain.filter((r) => r.ce.bid && r.ce.ask && r.pe.bid && r.pe.ask);
      boxes = [] as ReturnType<typeof scanBoxes>;
      for (let a = 0; a < v.length; a++) {
        for (let b = a + 1; b < v.length && v[b].strike - v[a].strike <= 500; b++) {
          const buy = boxSpread({ lowStrike: v[a].strike, highStrike: v[b].strike, callLow: v[a].ce.ask!, callHigh: v[b].ce.bid!, putLow: v[a].pe.bid!, putHigh: v[b].pe.ask!, rate: day.rate, years: T, costs });
          const sell = boxSpread({ lowStrike: v[a].strike, highStrike: v[b].strike, callLow: v[a].ce.bid!, callHigh: v[b].ce.ask!, putLow: v[a].pe.ask!, putHigh: v[b].pe.bid!, rate: day.rate, years: T, costs });
          boxes.push({ ...buy, sellEdge: sell.sellEdge, lowStrike: v[a].strike, highStrike: v[b].strike });
        }
      }
      boxes.sort((x, y) => Math.max(y.buyEdge, y.sellEdge) - Math.max(x.buyEdge, x.sellEdge));
    } else boxes = scanBoxes(quotes, day.rate, T, costs);
    return { parity, boxes: boxes.slice(0, 6), T };
  }, [day, idx, costs, useBook]);
  const flagged = res.parity.filter((r) => r.signal !== 'none').length;
  return (
    <ToolFrame title="Arbitrage checker on recorded chains" testId="arbitrage-checker" note={<>Last traded prices are not simultaneous: a strike that last traded a minute ago can look mispriced when it is not. That is why the bid/ask view (available on days recorded with the order book) usually shows the "edge" vanish. {day.parityIndex ? 'On the bundled day the index itself was rebuilt from parity, so only differences between strikes are meaningful, which is what the implied-forward check uses.' : ''} Nothing here is a trade recommendation.</>}>
      <DayMinutePicker und="NIFTY" date={date} setDate={setDate} minute={idx} setMinute={setMinute} day={day} />
      <div className="flex flex-wrap items-center gap-3">
        <Seg label="Price basis" value={basis} onChange={setBasis} options={[{ v: 'ltp', label: 'Last traded price' }, { v: 'book', label: 'Executable bid/ask' }]} />
        {basis === 'book' && !day.hasBook && <span className="text-xs text-amber-300">This day has no bid/ask recorded; showing last prices.</span>}
        {loading && <span className="text-xs text-white/50">Loading day…</span>}
        <div className="w-full sm:w-80"><Slider label="Costs per unit (₹)" value={costs} min={0} max={5} step={0.1} onChange={setCosts} fmt={(v) => v.toFixed(1)} /></div>
      </div>
      <div className="text-[0.8125rem] text-white/70">{day.date} {day.times[idx]} · expiry {day.expiry} · {(res.T * 365).toFixed(1)} days left · <b className="text-white">{flagged}</b> strike{flagged === 1 ? '' : 's'} outside costs</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-xs" data-testid="parity-table">
          <thead className="text-left text-caption uppercase tracking-wider text-white/40"><tr><th className="py-1">Strike</th><th>Implied forward</th><th>Deviation (pts)</th><th>Points to</th></tr></thead>
          <tbody>
            {res.parity.map((r) => (
              <tr key={r.strike} className="border-t border-white/[0.05]">
                <td className="num py-1 text-white">{r.strike}</td>
                <td className="num">{num(r.forward, 1)}</td>
                <td className={`num ${tone(r.deviation)}`}>{num(r.deviation, 2)}</td>
                <td className={r.signal === 'none' ? 'text-white/40' : 'text-amber-200'}>{r.signal === 'none' ? 'inside costs' : r.signal === 'conversion' ? 'conversion (sell call, buy put, buy forward)' : 'reversal (buy call, sell put, sell forward)'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <div className="mb-1 text-xs font-semibold text-white/70">Best box spreads (per unit, after costs)</div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-xs" data-testid="box-table">
            <thead className="text-left text-caption uppercase tracking-wider text-white/40"><tr><th className="py-1">Strikes</th><th>Box price</th><th>Fair value</th><th>Buy edge</th><th>Sell edge</th><th>Implied rate</th></tr></thead>
            <tbody>
              {res.boxes.map((b) => (
                <tr key={`${b.lowStrike}-${b.highStrike}`} className="border-t border-white/[0.05]">
                  <td className="num py-1 text-white">{b.lowStrike}/{b.highStrike}</td>
                  <td className="num">{num(b.cost)}</td>
                  <td className="num">{num(b.fairValue)}</td>
                  <td className={`num ${tone(b.buyEdge)}`}>{num(b.buyEdge)}</td>
                  <td className={`num ${tone(b.sellEdge)}`}>{num(b.sellEdge)}</td>
                  <td className="num">{b.impliedRate != null && res.T * 365 >= 1 ? `${(b.impliedRate * 100).toFixed(1)}%` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </ToolFrame>
  );
}
