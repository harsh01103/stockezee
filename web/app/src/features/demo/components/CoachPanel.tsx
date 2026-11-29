import { CheckCircle2, Circle, Lightbulb } from 'lucide-react';
import { body, classify, lowerWick, PATTERN_INFO, range, upperWick, type Candle } from '../lib/candles';
import { daysLeft, type Underlying } from '../lib/replay';
import type { DemoLab } from '../useDemoLab';

function candleReading(c: Candle, all: Candle[]) {
  const r = range(c) || 1;
  const bull = c.close > c.open;
  const key = classify(all, all.findIndex((x) => x.i === c.i));
  const notes: string[] = [
    `${bull ? 'Bullish (green)' : c.close < c.open ? 'Bearish (red)' : 'Flat'}: price ${bull ? 'closed above' : 'closed below'} where it opened.`,
    `Body is ${Math.round((body(c) / r) * 100)}% of the full range: ${body(c) / r > 0.6 ? 'strong conviction' : body(c) / r < 0.25 ? 'little conviction' : 'moderate conviction'}.`,
  ];
  if (upperWick(c) / r > 0.35) notes.push('Long upper wick: buyers pushed up but sellers rejected the higher prices.');
  if (lowerWick(c) / r > 0.35) notes.push('Long lower wick: sellers pushed down but buyers rejected the lower prices.');
  return { notes, key };
}

export function CoachPanel({ lab, selectedCandle }: { lab: DemoLab; selectedCandle: Candle | null }) {
  const tips: string[] = [];
  const open = Object.values(lab.account.positions);
  const lastHit = [...lab.patterns].reverse().find((h) => h.at >= lab.candles.length - 3);
  if (lastHit) tips.push(`A ${lastHit.title.toLowerCase()} just printed (${lastHit.bias}). ${PATTERN_INFO[lastHit.key].explain}`);
  if (open.length === 0 && lab.account.trades.length === 0) tips.push('Start simple: buy 1 lot of the ATM Call if you think the market will rise, or the ATM Put if you think it will fall. Then watch what the chart does.');
  for (const p of open.slice(0, 2)) {
    const g = lab.positionGreeks(p.strike, p.kind, p.underlying as Underlying);
    const ltp = lab.marks[p.key] ?? p.avgPrice;
    const pct = ((ltp - p.avgPrice) / p.avgPrice) * 100 * Math.sign(p.qty);
    if (g && p.qty > 0) tips.push(`Your ${p.underlying} ${p.strike} ${p.kind} loses about ₹${Math.abs(g.theta * p.qty).toFixed(0)} per day to time decay, and moves about ₹${Math.abs(g.delta * p.qty).toFixed(0)} for every 1-point ${p.underlying} move.`);
    if (pct < -25) tips.push(`This position is ${pct.toFixed(0)}% down. Decide your exit before you enter. A stop-loss is a plan, not a prediction.`);
    if (pct > 40) tips.push(`This position is up ${pct.toFixed(0)}%. Consider booking part of it: unrealised profit is not money yet.`);
  }
  if (daysLeft(lab.idx) < 8 && open.some((p) => p.qty > 0) && tips.length < 3) tips.push('With under a week to expiry, option buyers need the market to move quickly and far enough to beat the decay.');
  const reading = selectedCandle ? candleReading(selectedCandle, lab.candles) : null;
  const done = lab.missions.filter((m) => m.done).length;

  return (
    <div className="space-y-4">
      <div className="panel" data-testid="coach">
        <div className="panel-head">
          <div className="flex items-center gap-2"><Lightbulb className="h-4 w-4 text-amber-300" /><span className="eyebrow">Coach</span></div>
        </div>
        <div className="space-y-3 p-4 text-[0.8125rem] leading-relaxed text-white/75">
          {reading && selectedCandle && (
            <div className="rounded-lg border border-sky-400/25 bg-sky-400/[0.07] p-3" data-testid="candle-reading">
              <div className="mb-1 text-xs font-bold text-sky-200">Candle {selectedCandle.label} · O {selectedCandle.open.toFixed(0)} H {selectedCandle.high.toFixed(0)} L {selectedCandle.low.toFixed(0)} C {selectedCandle.close.toFixed(0)}</div>
              <ul className="list-disc space-y-1 pl-4">{reading.notes.map((n) => <li key={n}>{n}</li>)}</ul>
              {reading.key && <p className="mt-2 font-semibold text-amber-200">Pattern: {PATTERN_INFO[reading.key].title}. <span className="font-normal text-white/70">{PATTERN_INFO[reading.key].explain}</span></p>}
            </div>
          )}
          {!reading && <p className="text-white/55">Click any candle on the chart to see how to read it.</p>}
          {tips.slice(0, 3).map((t) => <p key={t}>{t}</p>)}
          {open.length > 0 && <p className="text-xs text-white/40">1 {lab.underlying} lot = {lab.lotSize} units. P&L = price change × units.</p>}
        </div>
      </div>

      <div className="panel" data-testid="missions">
        <div className="panel-head"><span className="eyebrow">Missions</span><span className="num text-xs text-white/50">{done}/{lab.missions.length}</span></div>
        <ul className="space-y-1 p-3">
          {lab.missions.map((m) => (
            <li key={m.id} className={`flex items-start gap-2 rounded-md px-2 py-1.5 text-[0.8125rem] ${m.done ? 'text-white/45' : 'text-white/85'}`}>
              {m.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-white/30" />}
              <span className={m.done ? 'line-through decoration-white/25' : ''}>{m.title}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
