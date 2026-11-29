import type { Candle } from '@/features/demo/lib/candles';
import { DOWN, UP } from './ui';

export interface Overlay {
  values: (number | null)[];
  color: string;
  label: string;
  dashed?: boolean;
}

export interface Level {
  price: number;
  color: string;
  label: string;
}

/** Lightweight SVG candlestick chart with optional line overlays, horizontal levels and a highlight window. */
export function CandleChart({ candles, height = 220, overlays = [], levels = [], highlight, markers = [], showLabels = true, testId }: {
  candles: Candle[];
  height?: number;
  overlays?: Overlay[];
  levels?: Level[];
  /** Inclusive index range (into `candles`) to shade. */
  highlight?: [number, number];
  /** Arrows under/over candles: index into `candles`. */
  markers?: { at: number; dir: 'up' | 'down'; label?: string }[];
  showLabels?: boolean;
  testId?: string;
}) {
  const W = Math.max(320, candles.length * 9 + 60);
  const H = height;
  const padL = 8;
  const padR = 52;
  const padT = 14;
  const padB = showLabels ? 20 : 8;
  const vals = [...candles.flatMap((c) => [c.high, c.low]), ...overlays.flatMap((o) => o.values.filter((v): v is number => v != null)), ...levels.map((l) => l.price)];
  const hi = Math.max(...vals);
  const lo = Math.min(...vals);
  const span = hi - lo || 1;
  const slot = (W - padL - padR) / Math.max(1, candles.length);
  const x = (i: number) => padL + slot * i + slot / 2;
  const y = (v: number) => padT + (1 - (v - lo) / span) * (H - padT - padB);
  const bw = Math.max(1.5, Math.min(14, slot * 0.6));
  const every = Math.max(1, Math.ceil(candles.length / 8));
  return (
    <div className="overflow-x-auto rounded-lg bg-black/30" data-testid={testId}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ minWidth: candles.length > 40 ? Math.min(W, 640) : undefined }} role="img" aria-label="Candlestick chart">
        {highlight && <rect x={x(highlight[0]) - slot / 2} y={padT - 6} width={slot * (highlight[1] - highlight[0] + 1)} height={H - padT - padB + 10} fill="rgba(245,184,75,0.12)" stroke="rgba(245,184,75,0.5)" strokeDasharray="3 3" rx={4} />}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const v = lo + span * f;
          return (
            <g key={f}>
              <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.05)" />
              <text x={W - padR + 4} y={y(v) + 3} fontSize="11" fill="rgba(255,255,255,0.45)">{v.toFixed(v > 1000 ? 0 : 1)}</text>
            </g>
          );
        })}
        {levels.map((l) => (
          <g key={l.label + l.price}>
            <line x1={padL} x2={W - padR} y1={y(l.price)} y2={y(l.price)} stroke={l.color} strokeDasharray="5 3" />
            <text x={padL + 2} y={y(l.price) - 3} fontSize="11" fill={l.color}>{l.label}</text>
          </g>
        ))}
        {candles.map((c, i) => {
          const col = c.close >= c.open ? UP : DOWN;
          const top = y(Math.max(c.open, c.close));
          const bot = y(Math.min(c.open, c.close));
          return (
            <g key={i}>
              <line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} stroke={col} strokeWidth={1.2} />
              <rect x={x(i) - bw / 2} y={top} width={bw} height={Math.max(1.2, bot - top)} fill={c.close >= c.open ? 'rgba(45,212,160,0.85)' : col} stroke={col} strokeWidth={0.8} />
              {showLabels && i % every === 0 && <text x={x(i)} y={H - 6} fontSize="11" textAnchor="middle" fill="rgba(255,255,255,0.4)">{c.label}</text>}
            </g>
          );
        })}
        {overlays.map((o) => (
          <polyline key={o.label} fill="none" stroke={o.color} strokeWidth={1.4} strokeDasharray={o.dashed ? '4 3' : undefined} points={o.values.map((v, i) => (v == null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(' ')} />
        ))}
        {markers.map((m, k) => {
          const c = candles[m.at];
          if (!c) return null;
          const yy = m.dir === 'up' ? y(c.low) + 10 : y(c.high) - 10;
          return <text key={k} x={x(m.at)} y={yy} fontSize="13" textAnchor="middle" fill={m.dir === 'up' ? UP : DOWN}>{m.dir === 'up' ? '▲' : '▼'}</text>;
        })}
      </svg>
      {overlays.length > 0 && (
        <div className="flex flex-wrap gap-3 px-3 pb-2 text-caption">{overlays.map((o) => <span key={o.label} style={{ color: o.color }}>— {o.label}</span>)}</div>
      )}
    </div>
  );
}
