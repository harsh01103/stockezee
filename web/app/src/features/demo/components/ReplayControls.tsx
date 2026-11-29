import { Pause, Play, RotateCcw, SkipBack, StepForward } from 'lucide-react';
import { SPEEDS, type DemoLab, type Timeframe } from '../useDemoLab';
import { REPLAY } from '../lib/replay';

function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; t: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
      {options.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          aria-pressed={o.v === value}
          onClick={() => onChange(o.v)}
          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${o.v === value ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white'}`}
        >
          {o.t}
        </button>
      ))}
    </div>
  );
}

export function ReplayControls({ lab }: { lab: DemoLab }) {
  const first = REPLAY.candles[0].label;
  const last = REPLAY.candles[REPLAY.length - 1].label;
  return (
    <div className="panel flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3" data-testid="replay-controls">
      <div className="flex items-center gap-1.5">
        <button className="btn-ghost !px-2.5" aria-label="Back to start" onClick={() => lab.seek(12)} type="button">
          <SkipBack className="h-4 w-4" />
        </button>
        <button
          className="btn-primary min-w-[96px]"
          onClick={() => (lab.atEnd ? lab.seek(12) : lab.setPlaying(!lab.playing))}
          type="button"
          data-testid="play-toggle"
        >
          {lab.playing ? <Pause className="h-4 w-4" /> : lab.atEnd ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {lab.playing ? 'Pause' : lab.atEnd ? 'Replay' : 'Play'}
        </button>
        <button className="btn-ghost !px-2.5" aria-label="Step one candle" onClick={() => lab.step(1)} disabled={lab.atEnd} type="button" data-testid="step-forward">
          <StepForward className="h-4 w-4" />
        </button>
      </div>

      <div className="flex min-w-[220px] flex-1 items-center gap-3">
        <span className="num text-xs text-white/45">{first}</span>
        <input
          type="range"
          min={0}
          max={REPLAY.length - 1}
          value={lab.idx}
          onChange={(e) => lab.seek(Number(e.target.value))}
          aria-label="Replay position"
          className="h-1.5 flex-1 cursor-pointer accent-emerald-400"
        />
        <span className="num text-xs text-white/45">{last}</span>
      </div>

      <div className="num rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-sm font-semibold text-white" aria-live="off" data-testid="clock">
        {lab.time} <span className="text-caption font-medium text-white/40">IST</span>
      </div>

      <Segmented<number> label="Speed" value={lab.speed} onChange={(v) => lab.setSpeed(v as (typeof SPEEDS)[number])} options={SPEEDS.map((s) => ({ v: s, t: `${s}×` }))} />
      <Segmented<Timeframe> label="Candle size" value={lab.tf} onChange={lab.setTf} options={[{ v: 1, t: '1m' }, { v: 5, t: '5m' }, { v: 15, t: '15m' }]} />
    </div>
  );
}
