import { useMemo, useState } from 'react';
import { CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { median } from '../lib/arbitrage';
import { impliedForward } from '../lib/arbitrage';
import { chainAt, yearsLeftAt, type RecordedDay } from '../lib/recorded';
import { MINUTES_PER_YEAR, TRADING_DAYS, expectedMove, realisedVol, skewSummary, vixToDailyMovePct, volCone } from '../lib/volatility';
import { Seg, Slider, Stat, ToolFrame } from './Bits';
import { DayMinutePicker } from './DayPicker';
import { axisTick, num, tipStyle } from './ui';
import { mb, useRecordedDay, useRecordedDays } from './useRecorded';

function atmIvOf(day: RecordedDay, i: number): number | null {
  const chain = chainAt(day, i);
  const T = yearsLeftAt(day, i);
  const fwd = median(chain.filter((r) => r.ce.ltp && r.pe.ltp).map((r) => impliedForward(r.strike, r.ce.ltp!, r.pe.ltp!, day.rate, T)));
  const sk = skewSummary(chain.map((r) => ({ strike: r.strike, iv: r.strike < fwd ? r.peIv : r.ceIv })), fwd);
  return sk?.atmIv ?? null;
}

/**
 * Volatility cone. With only the bundled day it uses intraday windows (minutes); once all recorded
 * days are loaded it adds day-to-day windows. Sample counts are shown because they are small.
 */
export function VolCone() {
  const { days, state, progress, loadAll, dates, bytes } = useRecordedDays('NIFTY');
  const [mode, setMode] = useState<'intraday' | 'daily'>('intraday');
  const multi = days.length > 1;
  const rows = useMemo(() => {
    if (mode === 'daily' && multi) {
      // Chain only returns between consecutive trading days (≤ 4 calendar days apart), so a gap between
      // recorded periods (e.g. August → October) is not counted as one day's move.
      const pts = days.map((d) => ({ t: Date.parse(`${d.date}T00:00:00Z`), c: d.candles[d.candles.length - 1]?.close })).filter((p): p is { t: number; c: number } => p.c != null);
      const closes = [100];
      for (let k = 1; k < pts.length; k++) if (pts[k].t - pts[k - 1].t <= 4 * 86_400_000) closes.push(closes[closes.length - 1] * (pts[k].c / pts[k - 1].c));
      return volCone(closes, [3, 5, 10, 15, 20].filter((w) => w < closes.length - 1), TRADING_DAYS).map((r) => ({ ...r, label: `${r.window}d` }));
    }
    // Intraday: compute each window per day (no overnight gaps inside a window) and pool them.
    const windows = [5, 15, 30, 60, 120];
    return windows
      .map((w) => {
        const per = days.map((d) => volCone(d.candles.map((c) => c.close), [w], MINUTES_PER_YEAR)[0]).filter(Boolean);
        if (!per.length) return null;
        return {
          window: w,
          label: `${w}m`,
          min: Math.min(...per.map((p) => p.min)),
          p25: median(per.map((p) => p.p25)),
          median: median(per.map((p) => p.median)),
          p75: median(per.map((p) => p.p75)),
          max: Math.max(...per.map((p) => p.max)),
          latest: per[per.length - 1].latest,
          samples: per.reduce((a, p) => a + p.samples, 0),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x != null);
  }, [days, mode, multi]);
  const last = days[days.length - 1];
  const iv = atmIvOf(last, Math.max(0, last.times.length - 30));
  const data = rows.map((r) => ({ ...r, min: r.min * 100, p25: r.p25 * 100, median: r.median * 100, p75: r.p75 * 100, max: r.max * 100, latest: r.latest * 100 }));
  return (
    <ToolFrame title="Volatility cone (recorded NIFTY data)" testId="vol-cone" note={<>A cone shows the range realised volatility has covered over windows of different lengths. Short windows swing much more than long ones. Compare today's implied volatility with the cone: IV near the top of the cone is expensive relative to recent history, near the bottom is cheap. Intraday 1-minute volatility leaves out overnight gaps, so it usually reads lower than day-to-day volatility. Minutes with no recorded index tick are left out; a single bad tick can still inflate the maximum, so read the middle of the cone (25–75%) first. With about {Math.max(days.length, 1)} day{days.length === 1 ? '' : 's'} of data, treat every percentile as a rough guide.</>}>
      <div className="flex flex-wrap items-center gap-3">
        <Seg label="Window type" value={mode} onChange={setMode} options={[{ v: 'intraday', label: 'Intraday windows' }, { v: 'daily', label: 'Day-to-day windows' }]} />
        {dates.length > 0 && state !== 'loaded' && (
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={loadAll} disabled={state === 'loading'} data-testid="load-days">
            {state === 'loading' ? `Loading ${Math.round(progress * 100)}%…` : `Load all ${dates.length} recorded days (${mb(bytes)})`}
          </button>
        )}
        <span className="text-xs text-white/45">{days.length} day{days.length === 1 ? '' : 's'} in use{state === 'error' ? ' · could not load extra days' : ''}</span>
      </div>
      {mode === 'daily' && !multi ? (
        <p className="rounded-lg bg-black/30 p-4 text-sm text-white/60">Day-to-day windows need more than one day. Load the recorded days above (only available where the Demo Lab data has been exported).</p>
      ) : (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="label" tick={axisTick} />
              <YAxis tick={axisTick} width={40} unit="%" />
              <Tooltip contentStyle={tipStyle} formatter={(v, n) => [`${Number(v).toFixed(1)}%`, String(n)]} />
              <Legend wrapperStyle={{ fontSize: 13 }} />
              <Line dataKey="max" name="Max" stroke="#f4617f" dot={false} isAnimationActive={false} />
              <Line dataKey="p75" name="75th pct" stroke="#f5b84b" strokeDasharray="4 3" dot={false} isAnimationActive={false} />
              <Line dataKey="median" name="Median" stroke="#ffffff" dot={false} isAnimationActive={false} />
              <Line dataKey="p25" name="25th pct" stroke="#f5b84b" strokeDasharray="4 3" dot={false} isAnimationActive={false} />
              <Line dataKey="min" name="Min" stroke="#2dd4a0" dot={false} isAnimationActive={false} />
              <Scatter dataKey="latest" name="Latest" fill="#60a5fa" isAnimationActive={false} />
              {iv != null && <ReferenceLine y={iv * 100} stroke="#c084fc" strokeDasharray="6 3" label={{ value: `ATM IV ${(iv * 100).toFixed(1)}%`, fill: '#c084fc', fontSize: 12, position: 'insideTopRight' }} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-xs" data-testid="cone-table">
          <thead className="text-left text-caption uppercase tracking-wider text-white/40"><tr><th className="py-1">Window</th><th>Min</th><th>25%</th><th>Median</th><th>75%</th><th>Max</th><th>Samples</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.label} className="border-t border-white/[0.05]"><td className="py-1 text-white">{r.label}</td>{[r.min, r.p25, r.median, r.p75, r.max].map((v, k) => <td key={k} className="num">{(v * 100).toFixed(1)}%</td>)}<td className="num text-white/50">{r.samples}</td></tr>)}</tbody>
        </table>
      </div>
    </ToolFrame>
  );
}

/** IV smile/skew at any recorded minute. */
export function SkewViewer() {
  const [date, setDate] = useState<string | null>(null);
  const [minute, setMinute] = useState(60);
  const { day } = useRecordedDay('NIFTY', date);
  const idx = Math.min(minute, day.times.length - 1);
  const res = useMemo(() => {
    const chain = chainAt(day, idx);
    const T = yearsLeftAt(day, idx);
    const fwd = median(chain.filter((r) => r.ce.ltp && r.pe.ltp).map((r) => impliedForward(r.strike, r.ce.ltp!, r.pe.ltp!, day.rate, T)));
    const pts = chain.map((r) => ({ strike: r.strike, call: r.ceIv != null ? r.ceIv * 100 : null, put: r.peIv != null ? r.peIv * 100 : null, otm: (r.strike < fwd ? r.peIv : r.ceIv) ?? null }));
    const sk = skewSummary(pts.map((p) => ({ strike: p.strike, iv: p.otm })), fwd);
    const rv = realisedVol(day.candles.slice(0, idx + 1).map((c) => c.close), MINUTES_PER_YEAR);
    return { pts: pts.map((p) => ({ ...p, otm: p.otm != null ? p.otm * 100 : null })), sk, fwd, T, rv };
  }, [day, idx]);
  return (
    <ToolFrame title="Skew viewer (recorded chain)" testId="skew-viewer" note="Implied volatilities are backed out of last traded prices with Black-Scholes, so a stale last price makes a jagged point. The orange line uses out-of-the-money options on each side (puts below the forward, calls above), the usual way to read one smile. A negative slope (lower strikes dearer) is the normal equity-index skew: crash insurance costs more.">
      <DayMinutePicker und="NIFTY" date={date} setDate={setDate} minute={idx} setMinute={setMinute} day={day} />
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={res.pts} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="strike" tick={axisTick} />
            <YAxis tick={axisTick} width={40} unit="%" domain={['auto', 'auto']} />
            <Tooltip contentStyle={tipStyle} formatter={(v, n) => [`${Number(v).toFixed(1)}%`, String(n)]} />
            <Legend wrapperStyle={{ fontSize: 13 }} />
            <ReferenceLine x={Math.round(res.fwd / 50) * 50} stroke="#60a5fa" strokeDasharray="3 3" label={{ value: 'Forward', fill: '#60a5fa', fontSize: 12, position: 'top' }} />
            <Line dataKey="otm" name="OTM smile" stroke="#f5b84b" strokeWidth={2} dot connectNulls isAnimationActive={false} />
            <Scatter dataKey="call" name="Call IV" fill="#2dd4a0" isAnimationActive={false} />
            <Scatter dataKey="put" name="Put IV" fill="#f4617f" isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="ATM implied vol" value={res.sk ? `${(res.sk.atmIv * 100).toFixed(1)}%` : '–'} />
        <Stat label="Skew slope (vol pts per 1% strike)" value={res.sk ? num(res.sk.slopePerPct, 2) : '–'} className={res.sk && res.sk.slopePerPct < 0 ? 'text-rose-300' : 'text-white'} />
        <Stat label="Realised vol so far today" value={Number.isFinite(res.rv) ? `${(res.rv * 100).toFixed(1)}%` : '–'} hint="Annualised from 1-minute closes" />
        <Stat label="Days to expiry" value={(res.T * 365).toFixed(1)} />
      </div>
    </ToolFrame>
  );
}

/** India VIX to expected moves. */
export function VixCalc() {
  const [vix, setVix] = useState(14);
  const [spot, setSpot] = useState(24000);
  const [days, setDays] = useState(7);
  const daily = vixToDailyMovePct(vix);
  const move = expectedMove(spot, vix / 100, days);
  return (
    <ToolFrame title="India VIX translator" testId="vix-calc" note="India VIX is NSE's estimate of the next 30 days' annualised volatility of NIFTY, computed from NIFTY option prices. A one-standard-deviation range should contain the outcome roughly two times in three if the market behaved like the model; real markets have fatter tails.">
      <div className="grid gap-2 sm:grid-cols-3">
        <Slider label="India VIX" value={vix} min={8} max={40} step={0.5} onChange={setVix} />
        <Slider label="NIFTY" value={spot} min={18000} max={28000} step={50} onChange={setSpot} />
        <Slider label="Days ahead" value={days} min={1} max={30} step={1} onChange={setDays} fmt={(v) => `${v}d`} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="vix-results">
        <Stat label="Typical daily move" value={`±${daily.toFixed(2)}%`} />
        <Stat label="In points per day" value={`±${Math.round((spot * daily) / 100)}`} />
        <Stat label={`1-sd range over ${days}d`} value={`${Math.round(spot - move)} – ${Math.round(spot + move)}`} className="text-amber-300" />
        <Stat label="2-sd range" value={`${Math.round(spot - 2 * move)} – ${Math.round(spot + 2 * move)}`} />
      </div>
    </ToolFrame>
  );
}
