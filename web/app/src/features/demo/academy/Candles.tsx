import { useMemo, useState } from 'react';
import { aggregate, classify, PATTERN_INFO, range, upperWick, lowerWick, body, detectPatterns, type PatternKey } from '../lib/candles';
import { REPLAY } from '../lib/replay';
import { CandleSvg, type MiniCandle } from './CandleSvg';

/** Anatomy of a candle, drawn large with labels. */
export function CandleAnatomy() {
  // Label offsets are % of the 176px drawing box, matching CandleSvg's price → y mapping.
  const grid = [
    { title: 'Bullish (green)', c: { o: 35, h: 85, l: 25, c: 70 }, text: 'Close above open. Buyers won the period.', labels: [['High', 19], ['Close', 32], ['Open', 63], ['Low', 72]] as [string, number][] },
    { title: 'Bearish (red)', c: { o: 70, h: 85, l: 25, c: 35 }, text: 'Close below open. Sellers won the period.', labels: [['High', 19], ['Open', 32], ['Close', 63], ['Low', 72]] as [string, number][] },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-testid="candle-anatomy">
      {grid.map((g) => (
        <div key={g.title} className="panel p-4">
          <div className="text-sm font-bold text-white">{g.title}</div>
          <div className="relative mx-auto h-44 w-44">
            <CandleSvg candles={[g.c]} width={176} height={176} />
            {g.labels.map(([t, top]) => (
              <span key={t} style={{ top: `${top}%` }} className="absolute left-[58%] -translate-y-1/2 whitespace-nowrap text-caption text-white/50">← {t}</span>
            ))}
          </div>
          <p className="text-xs text-white/60">{g.text}</p>
        </div>
      ))}
      <p className="sm:col-span-2 text-sm leading-relaxed text-white/70">
        Every candle summarises one time period (here 1, 5 or 15 minutes) with four prices: <b className="text-white">Open</b>, <b className="text-white">High</b>, <b className="text-white">Low</b>, <b className="text-white">Close</b>. The thick <b className="text-white">body</b> spans open to close. The thin <b className="text-white">wicks</b> (shadows) show the extremes that price visited and then rejected.
      </p>
    </div>
  );
}

/** Interactive candle builder: drag the four prices and read the description. */
export function CandleBuilder() {
  const [v, setV] = useState({ o: 45, h: 80, l: 20, c: 65 });
  const norm = useMemo(() => {
    const hi = Math.max(v.h, v.o, v.c);
    const lo = Math.min(v.l, v.o, v.c);
    return { o: v.o, h: hi, l: lo, c: v.c };
  }, [v]);
  const candle = { i: 0, label: '', open: norm.o, high: norm.h, low: norm.l, close: norm.c };
  const r = range(candle) || 1;
  const key = classify([candle], 0);
  const lines = [
    norm.c > norm.o ? 'Bullish: it closed higher than it opened.' : norm.c < norm.o ? 'Bearish: it closed lower than it opened.' : 'Flat: open and close are equal.',
    `Body is ${Math.round((body(candle) / r) * 100)}% of the range.`,
    `Upper wick ${Math.round((upperWick(candle) / r) * 100)}%, lower wick ${Math.round((lowerWick(candle) / r) * 100)}% of the range.`,
  ];
  const sliders: [keyof typeof v, string][] = [['o', 'Open'], ['h', 'High'], ['l', 'Low'], ['c', 'Close']];
  return (
    <div className="panel grid gap-4 p-4 sm:grid-cols-[180px_1fr]" data-testid="candle-builder">
      <div className="h-44 rounded-lg bg-black/30 p-2"><CandleSvg candles={[norm]} width={160} height={160} /></div>
      <div className="space-y-2">
        {sliders.map(([k, label]) => (
          <label key={k} className="flex items-center gap-3 text-xs text-white/60">
            <span className="w-12">{label}</span>
            <input type="range" min={5} max={95} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} className="flex-1 accent-emerald-400" aria-label={label} />
            <span className="num w-8 text-right text-white">{v[k]}</span>
          </label>
        ))}
        <ul className="list-disc space-y-0.5 pl-5 text-[0.8125rem] text-white/75">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
        <p className="text-[0.8125rem] font-semibold text-amber-200">{key ? `This looks like a ${PATTERN_INFO[key].title}.` : 'No classic single-candle pattern here. Try a tiny body with one very long wick.'}</p>
      </div>
    </div>
  );
}

const SAMPLES: Record<PatternKey, { candles: MiniCandle[]; how: string }> = {
  doji: { candles: [{ o: 40, h: 62, l: 38, c: 60 }, { o: 60, h: 80, l: 40, c: 61 }], how: 'Wait for the next candle. A close beyond the doji’s high or low shows which side won.' },
  hammer: { candles: [{ o: 80, h: 82, l: 68, c: 70 }, { o: 70, h: 71, l: 56, c: 58 }, { o: 56, h: 58, l: 28, c: 57 }], how: 'Look for it after a fall. Traders often wait for a green candle after it before buying a Call.' },
  shooting_star: { candles: [{ o: 40, h: 52, l: 38, c: 50 }, { o: 50, h: 62, l: 48, c: 60 }, { o: 62, h: 92, l: 60, c: 61 }], how: 'Look for it after a rise. A red candle after it can warn of a drop, a possible Put setup.' },
  bullish_engulfing: { candles: [{ o: 70, h: 72, l: 58, c: 60 }, { o: 56, h: 80, l: 54, c: 78 }], how: 'Stronger at a previous low. Place a stop-loss just below the engulfing candle’s low.' },
  bearish_engulfing: { candles: [{ o: 50, h: 64, l: 48, c: 62 }, { o: 66, h: 68, l: 38, c: 40 }], how: 'Stronger at a previous high. Place a stop-loss just above the engulfing candle’s high.' },
  marubozu_bull: { candles: [{ o: 30, h: 82, l: 29, c: 81 }], how: 'Shows strong momentum. Chasing it late is risky; the move may already be done.' },
  marubozu_bear: { candles: [{ o: 81, h: 82, l: 29, c: 30 }], how: 'Shows strong selling. A pause or a small candle next often follows.' },
};

export function PatternGallery({ onJump }: { onJump: (candleIndex: number) => void }) {
  const found = useMemo(() => {
    const agg = aggregate(REPLAY.candles, 5);
    const avg = REPLAY.candles.reduce((a, c) => a + range(c), 0) / REPLAY.length;
    const hits = detectPatterns(agg, avg * 5 * 0.6);
    const map = new Map<PatternKey, number>();
    for (const h of hits) if (!map.has(h.key)) map.set(h.key, Math.min(REPLAY.length - 1, agg[h.at].i + 5));
    return map;
  }, []);
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-testid="pattern-gallery">
      {(Object.keys(SAMPLES) as PatternKey[]).map((k) => {
        const info = PATTERN_INFO[k];
        const target = found.get(k);
        return (
          <div key={k} className="panel flex flex-col p-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-white">{info.title}</h4>
              <span className={`chip ${info.bias === 'bullish' ? '!border-emerald-400/30 !text-emerald-300' : info.bias === 'bearish' ? '!border-rose-400/30 !text-rose-300' : '!text-amber-300'}`}>{info.bias}</span>
            </div>
            <div className="my-2 h-28 rounded-lg bg-black/30 p-1"><CandleSvg candles={SAMPLES[k].candles} width={220} height={110} /></div>
            <p className="text-[0.8125rem] leading-relaxed text-white/70">{info.explain}</p>
            <p className="mt-2 text-xs text-white/50"><b className="text-white/70">How traders use it:</b> {SAMPLES[k].how}</p>
            <button type="button" disabled={target == null} onClick={() => target != null && onJump(target)} className="btn-ghost mt-3 self-start !px-3 !py-1.5 text-xs">
              {target == null ? 'Not on this replay day' : 'Find it on the replay day →'}
            </button>
          </div>
        );
      })}
    </div>
  );
}
