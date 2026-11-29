import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar, ComposedChart } from 'recharts';
import { CANDLE_PATTERNS, followThrough, pivots, scanCandles, type CandleSignalId, type SignalFamily } from '@/features/demo/lib/candles';
import { daySignals, occurrences, type Occurrence } from '../lib/candleSignals';
import { EXAMPLES, toCandles, type Row } from '../lib/candleExamples';
import { ema, macd, retracements, rsi, sma, stochastic } from '../lib/indicators';
import { BUNDLED_DAY } from '../lib/recorded';
import { hash, shuffle } from '../lib/exam';
import { Seg, Slider, Stat, ToolFrame } from './Bits';
import { CandleChart } from './CandleChart';
import { axisTick, pct, tipStyle } from './ui';
import { mb, useRecordedDays } from './useRecorded';

const biasChip = (b: 'bullish' | 'bearish' | 'neutral') => (b === 'bullish' ? 'border-emerald-400/30 text-emerald-300' : b === 'bearish' ? 'border-rose-400/30 text-rose-300' : 'border-amber-400/30 text-amber-300');

/* ------------------------------------------------------------------ */
/* Recorded signals                                                     */
/* ------------------------------------------------------------------ */
/** Minute index (inside the bundled day) of the completing candle: used to open the Demo Lab there. */
const minuteOf = (o: Occurrence) => Math.min(o.day.candles.length - 1, o.candles[o.signal.at].i + o.tf - 1);

/* ------------------------------------------------------------------ */
/* Pattern illustration                                                  */
/* ------------------------------------------------------------------ */
export function PatternMini({ id, height = 120 }: { id: CandleSignalId; height?: number }) {
  const cs = toCandles(EXAMPLES[id]);
  const sig = scanCandles(cs).filter((s) => s.id === id).pop();
  return <CandleChart candles={cs} height={height} highlight={sig ? [sig.start, sig.at] : undefined} showLabels={false} />;
}

/* ------------------------------------------------------------------ */
/* Candle builder                                                        */
/* ------------------------------------------------------------------ */
const CONTEXTS: Record<'down' | 'up' | 'flat', Row[]> = {
  down: [0, 1, 2, 3, 4].map((k) => { const o = 200 - 10 * k; return [o, o + 2, o - 10, o - 8]; }),
  up: [0, 1, 2, 3, 4].map((k) => { const o = 100 + 10 * k; return [o, o + 10, o - 2, o + 8]; }),
  flat: [[150, 156, 144, 153], [153, 158, 146, 148], [148, 155, 143, 152], [152, 157, 145, 147], [147, 154, 142, 151]],
};

/** Build up to three candles with OHLC sliders after a chosen trend, and see what the detector calls them. */
export function CandleBuilderPro() {
  const [ctx, setCtx] = useState<'down' | 'up' | 'flat'>('down');
  const [count, setCount] = useState(1);
  const [rows, setRows] = useState<Row[]>([[148, 151.5, 136, 151], [149, 159, 148, 158], [150, 160, 149, 159]]);
  const [edit, setEdit] = useState(0);
  const base = CONTEXTS[ctx];
  const built = rows.slice(0, count).map(([o, h, l, c]) => [o, Math.max(h, o, c), Math.min(l, o, c), c] as Row);
  const cs = toCandles([...base, ...built]);
  const last = cs.length - 1;
  const hits = scanCandles(cs).filter((s) => s.at === last && s.start >= base.length - 1);
  const r = rows[edit];
  const setVal = (k: number, v: number) => setRows(rows.map((row, i) => (i === edit ? (row.map((x, j) => (j === k ? v : x)) as Row) : row)));
  const c = built[Math.min(edit, count - 1)];
  const body = Math.abs(c[3] - c[0]);
  const rg = c[1] - c[2] || 1;
  return (
    <ToolFrame title="Candle builder" testId="candle-builder-pro" note="The five grey-context candles set the trend the new candles appear in. Many patterns only count after the right trend: the same shape is a hammer after a fall and a hanging man after a rise.">
      <div className="flex flex-wrap items-center gap-3">
        <Seg label="Trend before" value={ctx} onChange={setCtx} options={[{ v: 'down', label: 'After a fall' }, { v: 'up', label: 'After a rise' }, { v: 'flat', label: 'Sideways' }]} />
        <Seg label="Candles to build" value={count} onChange={(n) => { setCount(n); setEdit(Math.min(edit, n - 1)); }} options={[{ v: 1, label: '1 candle' }, { v: 2, label: '2 candles' }, { v: 3, label: '3 candles' }]} />
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_280px]">
        <CandleChart candles={cs} height={220} highlight={[base.length, last]} showLabels={false} />
        <div className="space-y-2">
          {count > 1 && <Seg label="Candle to edit" value={edit} onChange={setEdit} options={Array.from({ length: count }, (_, i) => ({ v: i, label: `Candle ${i + 1}` }))} />}
          {(['Open', 'High', 'Low', 'Close'] as const).map((lab, k) => <Slider key={lab} label={lab} value={r[k]} min={110} max={190} step={0.5} onChange={(v) => setVal(k, v)} />)}
          <p className="text-xs text-white/55">Body {Math.round((body / rg) * 100)}% of range · upper shadow {Math.round(((c[1] - Math.max(c[0], c[3])) / rg) * 100)}% · lower shadow {Math.round(((Math.min(c[0], c[3]) - c[2]) / rg) * 100)}%</p>
          <div className="rounded-lg border border-amber-300/25 bg-amber-300/[0.06] p-3 text-[0.8125rem]" data-testid="builder-result">
            {hits.length ? hits.map((h) => <div key={h.id} className="font-semibold text-amber-100">{CANDLE_PATTERNS[h.id].name} <span className="font-normal text-white/60">({CANDLE_PATTERNS[h.id].bias})</span></div>) : <span className="text-white/60">No pattern completes on the last candle. Try a small body with a long lower shadow after a fall.</span>}
          </div>
        </div>
      </div>
    </ToolFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Pattern explorer                                                      */
/* ------------------------------------------------------------------ */
export function PatternExplorer({ ids, family, onJump }: { ids?: CandleSignalId[]; family?: SignalFamily; onJump?: (minute: number) => void }) {
  const list = (ids ?? (Object.keys(CANDLE_PATTERNS) as CandleSignalId[])).filter((id) => !family || CANDLE_PATTERNS[id].family === family);
  const occ = useMemo(() => occurrences([BUNDLED_DAY], [1, 5]), []);
  const [open, setOpen] = useState<CandleSignalId | null>(null);
  const [k, setK] = useState(0);
  const mine = open ? occ.filter((o) => o.signal.id === open) : [];
  const cur = mine[k % Math.max(1, mine.length)];
  return (
    <div className="space-y-3" data-testid="pattern-explorer">
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((id) => {
          const d = CANDLE_PATTERNS[id];
          const n = occ.filter((o) => o.signal.id === id).length;
          return (
            <div key={id} className="panel flex flex-col p-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-white">{d.name}</h4>
                <span className={`chip ${biasChip(d.bias)}`}>{d.bias}</span>
              </div>
              <div className="my-2"><PatternMini id={id} height={110} /></div>
              <p className="text-[0.8125rem] leading-relaxed text-white/70">{d.summary}</p>
              <p className="mt-1 text-xs text-white/45">{d.family === 'continuation' ? 'Continuation' : d.family === 'doji' ? 'Doji family' : 'Reversal'} · needs {d.needs === 'any' ? 'no particular trend' : `a prior ${d.needs}`}</p>
              <button type="button" disabled={!n} onClick={() => { setOpen(id); setK(0); }} className="btn-ghost mt-2 self-start !px-3 !py-1.5 text-xs">{n ? `See it on the recorded day (${n})` : 'Not on the bundled day'}</button>
            </div>
          );
        })}
      </div>
      {open && cur && (
        <div className="panel space-y-2 p-3" data-testid="pattern-occurrence">
          <div className="flex flex-wrap items-center gap-2 text-sm text-white">
            <b>{CANDLE_PATTERNS[open].name}</b>
            <span className="text-white/50">{cur.day.date} · {cur.tf}-minute candles · completes {cur.candles[cur.signal.at].label}</span>
            {mine.length > 1 && <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setK(k + 1)}>Next ({(k % mine.length) + 1}/{mine.length})</button>}
            {onJump && <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => onJump(minuteOf(cur))}>Open in Demo Lab →</button>}
            <button type="button" className="ml-auto text-xs text-white/40 hover:text-white" onClick={() => setOpen(null)}>Close</button>
          </div>
          <OccurrenceChart o={cur} />
        </div>
      )}
    </div>
  );
}

function OccurrenceChart({ o, reveal = true }: { o: Occurrence; reveal?: boolean }) {
  const from = Math.max(0, o.signal.start - 12);
  const to = Math.min(o.candles.length - 1, o.signal.at + (reveal ? 6 : 0));
  const slice = o.candles.slice(from, to + 1);
  return <CandleChart candles={slice} height={200} highlight={reveal ? [o.signal.start - from, o.signal.at - from] : undefined} />;
}

/* ------------------------------------------------------------------ */
/* Spot the pattern drill                                                */
/* ------------------------------------------------------------------ */
export function SpotThePattern() {
  const { days, state, loadAll, dates, bytes } = useRecordedDays('NIFTY');
  const pool = useMemo(() => {
    const occ = occurrences(days, [1, 5]).filter((o) => CANDLE_PATTERNS[o.signal.id].family !== 'doji' || o.signal.id === 'doji');
    // Keep questions whose completing candle carries only one named pattern, so the answer is unambiguous.
    const key = (o: Occurrence) => `${o.day.date}|${o.tf}|${o.signal.at}`;
    const count = new Map<string, number>();
    for (const o of occ) count.set(key(o), (count.get(key(o)) ?? 0) + 1);
    return occ.filter((o) => count.get(key(o)) === 1);
  }, [days]);
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<CandleSignalId | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  if (!pool.length) return <ToolFrame title="Spot the pattern" testId="spot-pattern"><p className="text-sm text-white/60">No clean patterns on the loaded data.</p></ToolFrame>;
  const o = pool[hash(`spot${round}`) % pool.length];
  const answer = o.signal.id;
  const others = shuffle((Object.keys(CANDLE_PATTERNS) as CandleSignalId[]).filter((id) => id !== answer && CANDLE_PATTERNS[id].bars <= 5), hash(`opts${round}`)).slice(0, 3);
  const options = shuffle([answer, ...others], hash(`order${round}`));
  const choose = (id: CandleSignalId) => {
    if (picked) return;
    setPicked(id);
    setScore({ right: score.right + (id === answer ? 1 : 0), total: score.total + 1 });
  };
  return (
    <ToolFrame title="Spot the pattern (real recorded NIFTY candles)" testId="spot-pattern" note={`Questions come from ${days.length} recorded day${days.length === 1 ? '' : 's'} (${pool.length} clean examples at 1- and 5-minute timeframes). Real patterns are messier than textbook drawings; that is the point of the drill.`}>
      <div className="flex flex-wrap items-center gap-3 text-xs text-white/60">
        <span>Score <b className="num text-white" data-testid="spot-score">{score.right}/{score.total}</b></span>
        <span>{o.day.date} · {o.tf}-minute candles</span>
        {dates.length > 0 && state !== 'loaded' && <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={loadAll} disabled={state === 'loading'}>{state === 'loading' ? 'Loading…' : `Use all ${dates.length} recorded days (${mb(bytes)})`}</button>}
      </div>
      <p className="text-sm text-white/80">Which pattern completes on the <b className="text-white">last candle</b> shown?</p>
      <OccurrenceChart o={o} reveal={!!picked} />
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((id, k) => {
          const st = !picked ? 'idle' : id === answer ? 'right' : id === picked ? 'wrong' : 'dim';
          return (
            <button key={id} type="button" data-testid={`spot-o${k}`} onClick={() => choose(id)} className={`rounded-lg border px-3 py-2 text-left text-sm ${st === 'idle' ? 'border-white/10 text-white/80 hover:border-white/30' : st === 'right' ? 'border-emerald-400/60 bg-emerald-400/10 text-emerald-50' : st === 'wrong' ? 'border-rose-400/60 bg-rose-400/10 text-rose-50' : 'border-white/[0.06] text-white/35'}`}>
              {CANDLE_PATTERNS[id].name}
            </button>
          );
        })}
      </div>
      {picked && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-black/30 p-3 text-[0.8125rem] text-white/75">
          <span><b className="text-white">{CANDLE_PATTERNS[answer].name}:</b> {CANDLE_PATTERNS[answer].summary}</span>
          <button type="button" className="btn-primary ml-auto !py-1.5 text-xs" onClick={() => { setRound(round + 1); setPicked(null); }} data-testid="spot-next">Next chart</button>
        </div>
      )}
    </ToolFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Pattern statistics                                                    */
/* ------------------------------------------------------------------ */
export function PatternStats() {
  const { days, state, progress, loadAll, dates, bytes } = useRecordedDays('NIFTY');
  const [tf, setTf] = useState(5);
  const [h, setH] = useState(5);
  const rows = useMemo(() => {
    const merged = new Map<CandleSignalId, { n: number; hits: number; move: number }>();
    for (const d of days) {
      const { candles, signals } = daySignals(d, tf);
      for (const r of followThrough(candles, signals, h)) {
        const m = merged.get(r.id) ?? { n: 0, hits: 0, move: 0 };
        m.n += r.n;
        m.hits += r.hits;
        m.move += (r.avgMove ?? 0) * r.n;
        merged.set(r.id, m);
      }
    }
    return [...merged.entries()].map(([id, m]) => {
      const p = m.hits / m.n;
      const z = 1.96;
      const den = 1 + (z * z) / m.n;
      const centre = (p + (z * z) / (2 * m.n)) / den;
      const half = (z * Math.sqrt((p * (1 - p)) / m.n + (z * z) / (4 * m.n * m.n))) / den;
      return { id, n: m.n, hits: m.hits, rate: p, low: Math.max(0, centre - half), high: Math.min(1, centre + half), avg: m.move / m.n };
    }).sort((a, b) => b.n - a.n);
  }, [days, tf, h]);
  const total = rows.reduce((a, r) => a + r.n, 0);
  return (
    <ToolFrame title="Pattern statistics on recorded data" testId="pattern-stats" note={<>"Followed through" means the close {h} candles later was beyond the pattern's close in the pattern's direction. A coin flip would score about 50%. The 95% range shows where the true rate could plausibly be: with fewer than ~30 signals it is very wide, so <b className="text-white">do not treat any single rate here as proven</b>. Costs, slippage and the option's time decay are not included.</>}>
      <div className="flex flex-wrap items-center gap-3">
        <Seg label="Timeframe" value={tf} onChange={setTf} options={[{ v: 1, label: '1-minute' }, { v: 5, label: '5-minute' }, { v: 15, label: '15-minute' }]} />
        <Seg label="Look-ahead" value={h} onChange={setH} options={[{ v: 3, label: '3 candles' }, { v: 5, label: '5 candles' }, { v: 10, label: '10 candles' }]} />
        {dates.length > 0 && state !== 'loaded' && <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={loadAll} disabled={state === 'loading'} data-testid="stats-load">{state === 'loading' ? `Loading ${Math.round(progress * 100)}%…` : `Use all ${dates.length} recorded days (${mb(bytes)})`}</button>}
      </div>
      <div className="text-xs text-white/55" data-testid="stats-sample">{days.length} day{days.length === 1 ? '' : 's'} · {total} directional signals measured</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-xs" data-testid="stats-table">
          <thead className="text-left text-caption uppercase tracking-wider text-white/40"><tr><th className="py-1">Pattern</th><th>Bias</th><th>Signals</th><th>Followed through</th><th>Rate</th><th>95% range</th><th>Avg move (pts)</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-white/[0.05]">
                <td className="py-1 text-white">{CANDLE_PATTERNS[r.id].name}</td>
                <td className={CANDLE_PATTERNS[r.id].bias === 'bullish' ? 'text-emerald-300' : 'text-rose-300'}>{CANDLE_PATTERNS[r.id].bias}</td>
                <td className="num">{r.n}{r.n < 10 && <span className="ml-1 text-amber-300" title="Very small sample">⚠</span>}</td>
                <td className="num">{r.hits}</td>
                <td className="num text-white">{pct(r.rate, 0)}</td>
                <td className="num text-white/60">{pct(r.low, 0)} – {pct(r.high, 0)}</td>
                <td className={`num ${r.avg >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{r.avg.toFixed(1)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="py-3 text-white/50">No directional signals at this setting.</td></tr>}
          </tbody>
        </table>
      </div>
    </ToolFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Candles with Western tools                                            */
/* ------------------------------------------------------------------ */
export function WesternTools({ initialOsc = 'rsi' }: { initialOsc?: 'rsi' | 'stoch' | 'macd' }) {
  const [tf, setTf] = useState(5);
  const [ma, setMa] = useState(true);
  const [fib, setFib] = useState(true);
  const [sr, setSr] = useState(false);
  const [marks, setMarks] = useState(true);
  const [osc, setOsc] = useState(initialOsc);
  const { candles, signals } = useMemo(() => daySignals(BUNDLED_DAY, tf), [tf]);
  const closes = candles.map((c) => c.close);
  const hiIdx = closes.indexOf(Math.max(...candles.map((c) => c.close)));
  const dayHi = Math.max(...candles.map((c) => c.high));
  const dayLo = Math.min(...candles.map((c) => c.low));
  const loFirst = candles.findIndex((c) => c.low === dayLo) < candles.findIndex((c) => c.high === dayHi);
  const fibs = retracements(loFirst ? dayLo : dayHi, loFirst ? dayHi : dayLo);
  const pv = pivots(candles, 3);
  const levels = [
    ...(fib ? fibs.map((f) => ({ price: f.price, color: '#c084fc', label: `${(f.level * 100).toFixed(1)}%` })) : []),
    ...(sr ? [...pv.highs.slice(-2).map((i) => ({ price: candles[i].high, color: '#f4617f', label: 'swing high' })), ...pv.lows.slice(-2).map((i) => ({ price: candles[i].low, color: '#2dd4a0', label: 'swing low' }))] : []),
  ];
  const directional = signals.filter((s) => CANDLE_PATTERNS[s.id].bias !== 'neutral' && CANDLE_PATTERNS[s.id].family === 'reversal');
  const r = rsi(closes, 14);
  const st = stochastic(candles.map((c) => c.high), candles.map((c) => c.low), closes, 14, 3);
  const mc = macd(closes, 12, 26, 9);
  const oscData = candles.map((c, i) => ({ t: c.label, rsi: r[i], k: st.k[i], d: st.d[i], macd: mc.line[i], signal: mc.signal[i], hist: mc.hist[i] }));
  return (
    <ToolFrame title="Candles with Western tools (recorded day)" testId="western-tools" note={`NIFTY ${BUNDLED_DAY.date}, ${tf}-minute candles. Index data has no traded volume; on a real chart you would read volume from NIFTY futures. Retracements are drawn on the day's main swing (${loFirst ? 'low → high' : 'high → low'}); swing highs/lows are local pivots. Peak close at ${candles[hiIdx]?.label ?? ''}.`}>
      <div className="flex flex-wrap items-center gap-3 text-xs text-white/60">
        <Seg label="Timeframe" value={tf} onChange={setTf} options={[{ v: 1, label: '1m' }, { v: 5, label: '5m' }, { v: 15, label: '15m' }]} />
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={ma} onChange={(e) => setMa(e.target.checked)} className="accent-emerald-400" /> Moving averages</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={fib} onChange={(e) => setFib(e.target.checked)} className="accent-emerald-400" /> Retracements</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={sr} onChange={(e) => setSr(e.target.checked)} className="accent-emerald-400" /> Swing levels</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} className="accent-emerald-400" /> Reversal candles</label>
      </div>
      <CandleChart candles={candles} height={260} levels={levels}
        overlays={ma ? [{ values: ema(closes, 9), color: '#60a5fa', label: 'EMA 9' }, { values: sma(closes, 20), color: '#f5b84b', label: 'SMA 20', dashed: true }] : []}
        markers={marks ? directional.map((s) => ({ at: s.at, dir: CANDLE_PATTERNS[s.id].bias === 'bullish' ? ('up' as const) : ('down' as const) })) : []} />
      <Seg label="Oscillator" value={osc} onChange={setOsc} options={[{ v: 'rsi', label: 'RSI 14' }, { v: 'stoch', label: 'Stochastic 14,3' }, { v: 'macd', label: 'MACD 12,26,9' }]} />
      <div className="h-36">
        <ResponsiveContainer width="100%" height="100%">
          {osc === 'macd' ? (
            <ComposedChart data={oscData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="t" tick={axisTick} minTickGap={30} />
              <YAxis tick={axisTick} width={36} />
              <Tooltip contentStyle={tipStyle} />
              <ReferenceLine y={0} stroke="rgba(255,255,255,0.3)" />
              <Bar dataKey="hist" fill="#7d889b" isAnimationActive={false} />
              <Line dataKey="macd" stroke="#60a5fa" dot={false} isAnimationActive={false} />
              <Line dataKey="signal" stroke="#f5b84b" dot={false} isAnimationActive={false} />
            </ComposedChart>
          ) : (
            <LineChart data={oscData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="t" tick={axisTick} minTickGap={30} />
              <YAxis tick={axisTick} width={36} domain={[0, 100]} />
              <Tooltip contentStyle={tipStyle} />
              <ReferenceLine y={osc === 'rsi' ? 70 : 80} stroke="#f4617f" strokeDasharray="3 3" />
              <ReferenceLine y={osc === 'rsi' ? 30 : 20} stroke="#2dd4a0" strokeDasharray="3 3" />
              {osc === 'rsi' ? <Line dataKey="rsi" stroke="#c084fc" dot={false} isAnimationActive={false} /> : <><Line dataKey="k" stroke="#60a5fa" dot={false} isAnimationActive={false} /><Line dataKey="d" stroke="#f5b84b" dot={false} isAnimationActive={false} /></>}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Candles" value={candles.length} />
        <Stat label="Reversal signals" value={directional.length} />
        <Stat label="Day range (pts)" value={(dayHi - dayLo).toFixed(0)} />
        <Stat label="Last RSI" value={r[r.length - 1]?.toFixed(1) ?? '–'} />
      </div>
    </ToolFrame>
  );
}
