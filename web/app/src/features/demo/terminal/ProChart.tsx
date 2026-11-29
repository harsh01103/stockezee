import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries, CandlestickSeries, ColorType, CrosshairMode, LineSeries, LineStyle, createChart, createSeriesMarkers,
  type IChartApi, type IPriceLine, type ISeriesApi, type ISeriesMarkersPluginApi, type SeriesMarker, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import { aggregate, type Candle, type PatternHit } from '../lib/candles';
import type { OptionKind } from '../lib/blackScholes';
import type { Trade } from '../lib/paper';
import { getTimeline, labelAt, ltpAt, timeAt, type Underlying } from '../lib/replay';
import { shortDate } from '../lib/timeline';
import type { PendingOrder } from './useOrderManager';

const UP = '#26d29a';
const DOWN = '#f4617f';
const IST = 5.5 * 3600;
const toTime = (i: number) => (timeAt(i) / 1000 + IST) as UTCTimestamp;

export type ChartStyle = 'candles' | 'line' | 'area';
export interface Indicators { ema9: boolean; ema21: boolean; bb: boolean; patterns: boolean; levels: boolean }

function ema(values: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  let prev: number | null = null;
  return values.map((v, i) => {
    if (i < period - 1) return null;
    prev = prev == null ? values.slice(0, period).reduce((a, b) => a + b, 0) / period : v * k + prev * (1 - k);
    return prev;
  });
}

function bollinger(values: number[], period = 20, mult = 2) {
  return values.map((_, i) => {
    if (i < period - 1) return null;
    const w = values.slice(i - period + 1, i + 1);
    const m = w.reduce((a, b) => a + b, 0) / period;
    const sd = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / period);
    return { m, u: m + mult * sd, l: m - mult * sd };
  });
}

/** Premium candles for one contract, built from its recorded 1-minute last-traded prices. */
export function optionCandles(idx: number, strike: number, kind: OptionKind, tf: number, u?: Underlying): Candle[] {
  // Today's session only: a weekly contract's strike may not exist (or be a different expiry) yesterday.
  const t = getTimeline();
  const one: Candle[] = [];
  let prev: number | null = null;
  for (let i = t.dayStart(idx); i <= idx; i++) {
    const c = ltpAt(i, strike, kind, u);
    if (c == null) continue;
    const o = prev ?? c;
    one.push({ i, label: labelAt(i), open: o, high: Math.max(o, c), low: Math.min(o, c), close: c });
    prev = c;
  }
  return aggregate(one, tf);
}

/** A marker for an engine fill on the chart. */
export interface EngineMark {
  /** Global index of the fill minute. */
  at: number;
  type: 'entry' | 'exit';
  text: string;
  win?: boolean;
}

interface Props {
  candles: Candle[];
  symbol: string;
  isIndex: boolean;
  patterns: PatternHit[];
  trades: Trade[];
  style: ChartStyle;
  ind: Indicators;
  tf: number;
  priceLines: { price: number; color: string; title: string; dashed?: boolean }[];
  pending?: PendingOrder[];
  onSelectCandle?: (i: number) => void;
  /** Global indices where a new trading day begins (drawn as session separators). */
  dayBreaks?: number[];
  engine?: EngineMark[];
}

const NONE: number[] = [];
const NO_ENGINE: EngineMark[] = [];

export function ProChart({ candles, symbol, isIndex, patterns, trades, style, ind, tf, priceLines, onSelectCandle, dayBreaks = NONE, engine = NO_ENGINE }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const lineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const areaRef = useRef<ISeriesApi<'Area'> | null>(null);
  const extra = useRef<Record<string, ISeriesApi<'Line'>>>({});
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const plRef = useRef<{ series: ISeriesApi<'Candlestick'> | ISeriesApi<'Line'> | ISeriesApi<'Area'>; line: IPriceLine }[]>([]);
  const byTime = useRef(new Map<number, number>());
  const candlesRef = useRef(candles);
  const onSel = useRef(onSelectCandle);
  const [hover, setHover] = useState<Candle | null>(null);
  const lastSymbol = useRef(symbol);

  useEffect(() => {
    onSel.current = onSelectCandle;
    candlesRef.current = candles;
  });

  useEffect(() => {
    if (!host.current) return;
    const chart = createChart(host.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#7d889b', fontFamily: 'Inter, system-ui, sans-serif', fontSize: 13 },
      grid: { vertLines: { color: 'rgba(255,255,255,0.03)' }, horzLines: { color: 'rgba(255,255,255,0.04)' } },
      rightPriceScale: { borderColor: 'rgba(255,255,255,0.07)', scaleMargins: { top: 0.1, bottom: 0.08 } },
      timeScale: { borderColor: 'rgba(255,255,255,0.07)', timeVisible: true, secondsVisible: false, rightOffset: 10, barSpacing: 8 },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: 'rgba(255,255,255,0.25)', labelBackgroundColor: '#1f2937' }, horzLine: { color: 'rgba(255,255,255,0.25)', labelBackgroundColor: '#1f2937' } },
      localization: { locale: 'en-IN' },
    });
    candleRef.current = chart.addSeries(CandlestickSeries, { upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN });
    lineRef.current = chart.addSeries(LineSeries, { color: '#60a5fa', lineWidth: 2, visible: false });
    areaRef.current = chart.addSeries(AreaSeries, { lineColor: '#26d29a', topColor: 'rgba(38,210,154,0.28)', bottomColor: 'rgba(38,210,154,0)', lineWidth: 2, visible: false });
    const mk = (color: string, w: 1 | 2 = 1, dashed = false) => chart.addSeries(LineSeries, { color, lineWidth: w, lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    extra.current = { ema9: mk('#f5b84b', 2), ema21: mk('#c084fc', 2), bbU: mk('rgba(96,165,250,0.6)', 1, true), bbM: mk('rgba(96,165,250,0.35)'), bbL: mk('rgba(96,165,250,0.6)', 1, true) };
    markersRef.current = createSeriesMarkers(candleRef.current, []);
    chartRef.current = chart;
    chart.subscribeCrosshairMove((p) => {
      if (!p.time) return setHover(null);
      const n = byTime.current.get(p.time as number);
      setHover(n == null ? null : (candlesRef.current[n] ?? null));
    });
    chart.subscribeClick((p) => {
      if (!p.time) return;
      const n = byTime.current.get(p.time as number);
      if (n != null) onSel.current?.(candlesRef.current[n].i);
    });
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  // Series data + style
  useEffect(() => {
    const c = candleRef.current;
    if (!c) return;
    const map = new Map<number, number>();
    const ohlc = candles.map((k, n) => {
      const t = toTime(k.i);
      map.set(t, n);
      return { time: t, open: k.open, high: k.high, low: k.low, close: k.close };
    });
    byTime.current = map;
    const closes = ohlc.map((k) => ({ time: k.time, value: k.close }));
    c.setData(ohlc);
    lineRef.current?.setData(closes);
    areaRef.current?.setData(closes);
    c.applyOptions({ visible: style === 'candles' });
    lineRef.current?.applyOptions({ visible: style === 'line' });
    areaRef.current?.applyOptions({ visible: style === 'area' });

    const vals = candles.map((k) => k.close);
    const put = (key: string, on: boolean, arr: (number | null)[]) =>
      extra.current[key]?.setData(on ? candles.flatMap((k, n) => (arr[n] == null ? [] : [{ time: toTime(k.i), value: arr[n] as number }])) : []);
    put('ema9', ind.ema9, ema(vals, 9));
    put('ema21', ind.ema21, ema(vals, 21));
    const bb = bollinger(vals);
    put('bbU', ind.bb, bb.map((b) => b?.u ?? null));
    put('bbM', ind.bb, bb.map((b) => b?.m ?? null));
    put('bbL', ind.bb, bb.map((b) => b?.l ?? null));

    if (lastSymbol.current !== symbol) {
      chartRef.current?.timeScale().fitContent();
      lastSymbol.current = symbol;
    }
    chartRef.current?.timeScale().scrollToRealTime();
  }, [candles, style, ind, symbol]);

  useEffect(() => {
    chartRef.current?.timeScale().applyOptions({ barSpacing: tf === 1 ? 8 : tf === 5 ? 16 : 28 });
  }, [tf]);

  // Price lines (positions, pending orders, OI levels)
  const plKey = JSON.stringify(priceLines) + style;
  useEffect(() => {
    for (const { series, line } of plRef.current) series.removePriceLine(line);
    plRef.current = [];
    const s = style === 'candles' ? candleRef.current : style === 'line' ? lineRef.current : areaRef.current;
    if (!s) return;
    for (const p of priceLines) {
      plRef.current.push({ series: s, line: s.createPriceLine({ price: p.price, color: p.color, lineWidth: 1, lineStyle: p.dashed ? LineStyle.Dashed : LineStyle.Solid, axisLabelVisible: true, title: p.title }) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plKey]);

  const markers = useMemo(() => {
    const out: SeriesMarker<Time>[] = [];
    if (ind.patterns && isIndex) {
      for (const h of patterns) {
        const c = candles[h.at];
        if (!c) continue;
        out.push({ time: toTime(c.i), position: h.bias === 'bearish' ? 'aboveBar' : 'belowBar', shape: h.bias === 'bearish' ? 'arrowDown' : h.bias === 'bullish' ? 'arrowUp' : 'circle', color: h.bias === 'bearish' ? DOWN : h.bias === 'bullish' ? UP : '#f5b84b', text: h.title });
      }
    }
    for (const t of trades) {
      const n = candles.findIndex((c, k) => c.i <= t.at && (k === candles.length - 1 || candles[k + 1].i > t.at));
      if (n < 0) continue;
      out.push({ time: toTime(candles[n].i), position: t.side === 'BUY' ? 'belowBar' : 'aboveBar', shape: t.side === 'BUY' ? 'arrowUp' : 'arrowDown', color: t.side === 'BUY' ? '#60a5fa' : '#fb923c', text: `${t.side === 'BUY' ? 'B' : 'S'} ${isIndex ? `${t.strike}${t.kind}` : t.price.toFixed(1)}` });
    }
    const barAt = (at: number) => candles.findIndex((c, k) => c.i <= at && (k === candles.length - 1 || candles[k + 1].i > at));
    for (const b of dayBreaks) {
      const n = barAt(b);
      if (n < 0 || candles[n].i > b + tf) continue;
      const d = getTimeline().dayOf(b);
      out.push({ time: toTime(candles[n].i), position: 'aboveBar', shape: 'square', color: 'rgba(255,255,255,0.55)', text: `${shortDate(d.date, d.weekday)} open` });
    }
    for (const e of engine) {
      const n = barAt(e.at);
      if (n < 0) continue;
      out.push({ time: toTime(candles[n].i), position: e.type === 'entry' ? 'belowBar' : 'aboveBar', shape: 'circle', color: e.type === 'entry' ? '#c084fc' : e.win ? '#a7f3d0' : '#fda4af', text: e.text });
    }
    return out.sort((a, b) => (a.time as number) - (b.time as number));
  }, [candles, patterns, trades, ind.patterns, isIndex, dayBreaks, engine, tf]);

  useEffect(() => {
    markersRef.current?.setMarkers(style === 'candles' ? markers : []);
  }, [markers, style]);

  const last = candles[candles.length - 1];
  // Change is measured from today's open, even when the chart also shows the previous session.
  const todayStart = last ? getTimeline().dayStart(last.i) : 0;
  const first = candles.find((c) => c.i >= todayStart) ?? candles[0];
  const shown = hover ?? last;
  const chg = last && first ? last.close - first.open : 0;

  return (
    <div className="relative h-full w-full" data-testid="replay-chart">
      <div ref={host} className="absolute inset-0" />
      {shown && (
        <div className="pointer-events-none absolute left-3 top-2 z-10 space-y-0.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[0.8125rem] font-bold text-white">{symbol}</span>
            <span className="text-white/40">· {tf}m</span>
            {last && <span className={`num font-semibold ${chg >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{chg >= 0 ? '+' : ''}{chg.toFixed(2)} ({((chg / first.open) * 100).toFixed(2)}%)</span>}
          </div>
          <div className="num flex flex-wrap gap-x-3 text-white/45">
            <span>{shown.label}</span>
            {(['open', 'high', 'low', 'close'] as const).map((k) => (
              <span key={k}>{k[0].toUpperCase()} <span className={shown.close >= shown.open ? 'text-emerald-300' : 'text-rose-300'}>{shown[k].toFixed(2)}</span></span>
            ))}
          </div>
          <div className="flex gap-3 text-caption">
            {ind.ema9 && <span className="text-amber-300">EMA 9</span>}
            {ind.ema21 && <span className="text-purple-300">EMA 21</span>}
            {ind.bb && <span className="text-sky-300">BB 20, 2</span>}
          </div>
        </div>
      )}
      {candles.length === 0 && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/40">No recorded trades for this contract yet.</div>}
    </div>
  );
}
