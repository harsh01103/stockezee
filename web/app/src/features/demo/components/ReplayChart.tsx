import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CandlestickSeries,
  CrosshairMode,
  LineSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle, PatternHit } from '../lib/candles';
import type { Trade } from '../lib/paper';
import { timeAt } from '../lib/replay';

const UP = '#2dd4a0';
const DOWN = '#f4617f';
const IST_OFFSET_S = 5.5 * 3600;

/** lightweight-charts has no time-zone support: shift the epoch so the axis reads in IST. */
const toTime = (c: Candle) => (timeAt(c.i) / 1000 + IST_OFFSET_S) as UTCTimestamp;

function ema(values: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  const out: (number | null)[] = [];
  let prev: number | null = null;
  values.forEach((v, i) => {
    if (i < period - 1) {
      out.push(null);
      return;
    }
    prev = prev == null ? values.slice(0, period).reduce((a, b) => a + b, 0) / period : v * k + prev * (1 - k);
    out.push(prev);
  });
  return out;
}

interface Props {
  candles: Candle[];
  patterns: PatternHit[];
  trades: Trade[];
  showPatterns: boolean;
  showEma: boolean;
  selectedIndex: number | null;
  onSelectCandle: (candleIndex: number) => void;
  tf: number;
}

export function ReplayChart({ candles, patterns, trades, showPatterns, showEma, selectedIndex, onSelectCandle, tf }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const emaRef = useRef<ISeriesApi<'Line'> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const byTime = useRef<Map<number, number>>(new Map());
  const onSelect = useRef(onSelectCandle);
  const candlesRef = useRef<Candle[]>(candles);
  const [hover, setHover] = useState<Candle | null>(null);

  useEffect(() => {
    onSelect.current = onSelectCandle;
  }, [onSelectCandle]);

  // Create the chart once.
  useEffect(() => {
    if (!host.current) return;
    const chart = createChart(host.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#8b95a7', fontFamily: 'Inter, system-ui, sans-serif', fontSize: 13 },
      grid: { vertLines: { color: 'rgba(255,255,255,0.035)' }, horzLines: { color: 'rgba(255,255,255,0.045)' } },
      rightPriceScale: { borderColor: 'rgba(255,255,255,0.08)', scaleMargins: { top: 0.12, bottom: 0.1 } },
      timeScale: { borderColor: 'rgba(255,255,255,0.08)', timeVisible: true, secondsVisible: false, rightOffset: 8, barSpacing: 9 },
      crosshair: { mode: CrosshairMode.Normal },
      // Explicit locale: the default comes from navigator.language, which can be empty/invalid in some environments.
      localization: { locale: 'en-IN' },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      borderUpColor: UP,
      borderDownColor: DOWN,
      wickUpColor: UP,
      wickDownColor: DOWN,
    });
    const line = chart.addSeries(LineSeries, { color: '#f5b84b', lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    markersRef.current = createSeriesMarkers(series, []);
    chartRef.current = chart;
    seriesRef.current = series;
    emaRef.current = line;

    chart.subscribeCrosshairMove((p) => {
      if (!p.time) return setHover(null);
      const i = byTime.current.get(p.time as number);
      setHover(i == null ? null : (candlesRef.current[i] ?? null));
    });
    chart.subscribeClick((p) => {
      if (!p.time) return;
      const i = byTime.current.get(p.time as number);
      if (i != null) onSelect.current(candlesRef.current[i].i);
    });
    return () => {
      chart.remove();
      chartRef.current = seriesRef.current = emaRef.current = markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    candlesRef.current = candles;
  }, [candles]);

  // Data
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    const map = new Map<number, number>();
    series.setData(
      candles.map((c, n) => {
        const t = toTime(c);
        map.set(t, n);
        return { time: t, open: c.open, high: c.high, low: c.low, close: c.close };
      }),
    );
    byTime.current = map;
    const values = ema(candles.map((c) => c.close), 9);
    emaRef.current?.setData(showEma ? candles.flatMap((c, n) => (values[n] == null ? [] : [{ time: toTime(c), value: values[n] as number }])) : []);
    chartRef.current?.timeScale().scrollToRealTime();
  }, [candles, showEma]);

  // Re-fit when the timeframe changes.
  useEffect(() => {
    chartRef.current?.timeScale().applyOptions({ barSpacing: tf === 1 ? 9 : tf === 5 ? 16 : 26 });
    chartRef.current?.timeScale().scrollToRealTime();
  }, [tf]);

  const markers = useMemo(() => {
    const out: SeriesMarker<Time>[] = [];
    if (showPatterns) {
      for (const h of patterns) {
        const c = candles[h.at];
        if (!c) continue;
        out.push({
          time: toTime(c),
          position: h.bias === 'bearish' ? 'aboveBar' : 'belowBar',
          shape: h.bias === 'bearish' ? 'arrowDown' : h.bias === 'bullish' ? 'arrowUp' : 'circle',
          color: h.bias === 'bearish' ? DOWN : h.bias === 'bullish' ? UP : '#f5b84b',
          text: h.title,
        });
      }
    }
    // Trade fills snap to the candle that contains them.
    for (const t of trades) {
      const n = candles.findIndex((c, k) => c.i <= t.at && (k === candles.length - 1 || candles[k + 1].i > t.at));
      if (n < 0) continue;
      out.push({
        time: toTime(candles[n]),
        position: t.side === 'BUY' ? 'belowBar' : 'aboveBar',
        shape: t.side === 'BUY' ? 'arrowUp' : 'arrowDown',
        color: t.side === 'BUY' ? '#60a5fa' : '#fb923c',
        text: `${t.side[0]} ${t.strike}${t.kind}`,
      });
    }
    return out.sort((a, b) => (a.time as number) - (b.time as number));
  }, [candles, patterns, trades, showPatterns]);

  useEffect(() => {
    markersRef.current?.setMarkers(markers);
  }, [markers]);

  const last = candles[candles.length - 1];
  const shown = hover ?? last;
  const sel = selectedIndex != null ? candles.find((c) => c.i === selectedIndex) : null;

  return (
    <div className="relative h-full w-full" data-testid="replay-chart">
      <div ref={host} className="absolute inset-0" />
      {shown && (
        <div className="pointer-events-none absolute left-3 top-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-[#0b0e14]/80 px-2.5 py-1.5 text-xs backdrop-blur num">
          <span className="font-semibold text-white/80">NIFTY · {shown.label}</span>
          {(['open', 'high', 'low', 'close'] as const).map((k) => (
            <span key={k} className="text-white/50">
              {k[0].toUpperCase()} <span className={shown.close >= shown.open ? 'text-emerald-300' : 'text-rose-300'}>{shown[k].toFixed(2)}</span>
            </span>
          ))}
        </div>
      )}
      {sel && <div className="pointer-events-none absolute bottom-2 right-3 rounded-md bg-sky-500/15 px-2 py-1 text-xs text-sky-200">Selected candle {sel.label}</div>}
    </div>
  );
}
