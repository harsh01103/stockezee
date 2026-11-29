export interface MiniCandle { o: number; h: number; l: number; c: number }

const UP = '#2dd4a0';
const DOWN = '#f4617f';

/** Draws a short series of candles on a 0-100 price scale. */
export function CandleSvg({ candles, width = 200, height = 120, labels = false }: { candles: MiniCandle[]; width?: number; height?: number; labels?: boolean }) {
  const pad = 10;
  const slot = (width - pad * 2) / candles.length;
  const y = (v: number) => pad + (1 - v / 100) * (height - pad * 2);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Candlestick illustration" className="max-h-full">
      {candles.map((c, i) => {
        const x = pad + slot * i + slot / 2;
        const bull = c.c >= c.o;
        const col = bull ? UP : DOWN;
        const top = y(Math.max(c.o, c.c));
        const bot = y(Math.min(c.o, c.c));
        const bw = Math.min(26, slot * 0.55);
        return (
          <g key={i}>
            <line x1={x} x2={x} y1={y(c.h)} y2={y(c.l)} stroke={col} strokeWidth={2} />
            <rect x={x - bw / 2} y={top} width={bw} height={Math.max(2, bot - top)} fill={col} rx={1.5} />
          </g>
        );
      })}
      {labels && null}
    </svg>
  );
}
