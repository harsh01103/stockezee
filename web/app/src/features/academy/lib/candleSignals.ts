/** Candle signals on recorded days, shared by the candlestick widgets. */
import { aggregate, range, scanCandles, type Candle, type CandleSignal } from '@/features/demo/lib/candles';
import type { RecordedDay } from './recorded';

export interface Occurrence {
  day: RecordedDay;
  tf: number;
  candles: Candle[];
  signal: CandleSignal;
}

/** Candles of a day at a timeframe, and the signals on them (tiny, dead-market candles filtered out). */
export function daySignals(day: RecordedDay, tf: number): { candles: Candle[]; signals: CandleSignal[] } {
  const candles = aggregate(day.candles, tf);
  const avg = candles.reduce((a, c) => a + range(c), 0) / Math.max(1, candles.length);
  return { candles, signals: scanCandles(candles, { minRange: avg * 0.5 }) };
}

export function occurrences(days: RecordedDay[], tfs: number[]): Occurrence[] {
  const out: Occurrence[] = [];
  for (const day of days) for (const tf of tfs) {
    const { candles, signals } = daySignals(day, tf);
    for (const signal of signals) out.push({ day, tf, candles, signal });
  }
  return out;
}

