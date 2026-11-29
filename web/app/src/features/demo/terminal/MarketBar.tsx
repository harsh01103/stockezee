import { useMemo } from 'react';
import { FastForward, Pause, Play, RotateCcw, SkipBack, StepForward } from 'lucide-react';
import { daysLeft, yearsLeft } from '../lib/replay';
import { UNDERLYING_LABEL, UNDERLYINGS } from '../lib/timeline';
import { SPEEDS, type DemoLab } from '../useDemoLab';
import { atmIv, expectedMove, maxPain, pcr } from './analytics';
import { DayPicker } from './DayPicker';
import { Tick } from './Tick';

function Stat({ k, children, title }: { k: string; children: React.ReactNode; title?: string }) {
  return (
    <div className="min-w-0 px-3" title={title}>
      <div className="term-label whitespace-nowrap">{k}</div>
      <div className="num mt-0.5 whitespace-nowrap text-[0.8125rem] font-semibold text-white">{children}</div>
    </div>
  );
}

const STATUS: Record<DemoLab['marketStatus'], { text: string; cls: string; dot: string }> = {
  loading: { text: 'Loading data', cls: 'bg-white/10 text-white/60', dot: 'bg-white/50' },
  open: { text: 'Market open', cls: 'bg-emerald-400/10 text-emerald-300', dot: 'bg-emerald-400' },
  closed: { text: 'Market closed', cls: 'bg-rose-400/10 text-rose-300', dot: 'bg-rose-400' },
  overnight: { text: 'Overnight', cls: 'bg-indigo-400/15 text-indigo-200', dot: 'bg-indigo-300' },
  ended: { text: 'Period ended', cls: 'bg-white/10 text-white/60', dot: 'bg-white/50' },
};

export function MarketBar({ lab }: { lab: DemoLab }) {
  const cs = lab.dayCandles;
  const first = cs[0];
  const hi = cs.length ? Math.max(...cs.map((c) => c.high)) : lab.spot;
  const lo = cs.length ? Math.min(...cs.map((c) => c.low)) : lab.spot;
  const dayOpen = first?.open ?? lab.spot;
  const chg = lab.spot - dayOpen;
  const iv = atmIv(lab.chain);
  const em = iv != null ? expectedMove(lab.spot, iv, yearsLeft(lab.idx, lab.underlying)) : null;
  const ratio = pcr(lab.chain);
  const mp = lab.chain.length ? maxPain(lab.chain).strike : null;
  const t = lab.timeline;
  const dayStart = t.offsets[lab.dayIndex] ?? 0;
  const dayLen = lab.day.minutes;
  const progress = dayLen > 1 ? (lab.minute / (dayLen - 1)) * 100 : 0;
  const st = STATUS[lab.marketStatus];
  const prevClose = lab.dayIndex > 0 ? t.days[lab.dayIndex - 1][lab.underlying]?.close : undefined;
  const gap = prevClose && first ? ((first.open - prevClose) / prevClose) * 100 : null;
  const nextDay = lab.overnight ? lab.days[lab.overnight.toDay] : null;
  const isExpiryDay = lab.expiry === lab.date;
  const total = t.length || 1;
  const segments = useMemo(() => lab.days.map((d) => ({ ...d, start: t.offsets[d.index], w: (d.minutes / total) * 100 })), [lab.days, t, total]);

  return (
    <div className="term-panel overflow-hidden" data-testid="market-bar">
      {lab.overnight && nextDay && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-indigo-400/20 bg-indigo-500/[0.12] px-3 py-2 text-xs text-indigo-100" data-testid="overnight-banner" role="status">
          <span className="font-bold">Market closed for the day.</span>
          <span>{t.gapLabel(lab.overnight.toDay) ?? 'Overnight'}.</span>
          <span className="text-indigo-200/80">Next open: {nextDay.label} {nextDay.first} IST</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-y-2 divide-x divide-white/[0.06] py-2">
        <div className="flex items-center gap-3 pl-3 pr-4">
          <div>
            <div className="flex items-center gap-2">
              <div role="group" aria-label="Index" className="flex rounded-md border border-white/10 p-0.5">
                {UNDERLYINGS.map((u) => (
                  <button key={u} type="button" aria-pressed={lab.underlying === u} data-testid={`und-${u}`} onClick={() => lab.setUnderlying(u)}
                    className={`rounded px-1.5 py-0.5 text-xs font-bold ${lab.underlying === u ? 'bg-white/15 text-white' : 'text-white/45 hover:text-white'}`}>{UNDERLYING_LABEL[u]}</button>
                ))}
              </div>
              <span className={`flex items-center gap-1 rounded px-1.5 py-px text-micro font-bold uppercase tracking-wider ${st.cls}`} data-testid="market-status">
                <span className={`h-1.5 w-1.5 rounded-full ${st.dot} ${lab.playing && lab.marketStatus === 'open' ? 'live-dot' : ''}`} />{st.text}{lab.marketStatus === 'open' && !lab.playing ? ' · paused' : ''}
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <Tick value={lab.spot} className="text-xl font-bold text-white" testId="spot" />
              <span className={`num text-xs font-semibold ${chg >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{chg >= 0 ? '+' : ''}{chg.toFixed(2)} ({((chg / dayOpen) * 100).toFixed(2)}%)</span>
              {lab.stale && <span className="text-caption text-white/35" title="No index tick was recorded this minute; the previous price is carried forward.">no tick this min</span>}
            </div>
          </div>
        </div>
        <Stat k="Open" title={gap != null ? `Gap vs previous close ${prevClose?.toFixed(2)}` : undefined}>{dayOpen.toFixed(2)}{gap != null && <span className={`ml-1 text-caption ${gap >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>gap {gap >= 0 ? '+' : ''}{gap.toFixed(2)}%</span>}</Stat>
        <Stat k="High">{hi.toFixed(2)}</Stat>
        <Stat k="Low">{lo.toFixed(2)}</Stat>
        <Stat k="ATM IV" title="Average implied volatility of the at-the-money call and put">{iv != null ? `${(iv * 100).toFixed(2)}%` : '–'}</Stat>
        <Stat k="Exp. move" title="1 standard deviation move to expiry implied by ATM IV">{em != null ? `±${em.toFixed(0)}` : '–'}</Stat>
        <Stat k="PCR (OI)">{ratio != null ? ratio.toFixed(2) : '–'}</Stat>
        <Stat k="Max pain">{mp ?? '–'}</Stat>
        <Stat k="Expiry">{isExpiryDay ? <span className="text-amber-300">TODAY 15:30</span> : <>{lab.expiry.slice(5)} · {daysLeft(lab.idx, lab.underlying).toFixed(1)}d</>}</Stat>
        <div className="ml-auto flex flex-wrap items-center gap-1.5 px-3" data-testid="replay-controls">
          <button className="rounded-md border border-white/10 p-1.5 text-white/70 hover:bg-white/10" aria-label="Back to this day's open" title="Back to this day's open" onClick={() => lab.seek(dayStart)} type="button"><SkipBack className="h-3.5 w-3.5" /></button>
          <button className={`flex min-w-[84px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold ${lab.playing ? 'bg-white/10 text-white' : 'bg-emerald-400 text-[#04130b] hover:bg-emerald-300'}`} onClick={() => (lab.atEnd ? lab.playWholePeriod() : lab.setPlaying(!lab.playing))} disabled={!lab.ready && !lab.playing} type="button" data-testid="play-toggle">
            {lab.playing ? <Pause className="h-3.5 w-3.5" /> : lab.atEnd ? <RotateCcw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {lab.playing ? 'Pause' : lab.atEnd ? 'Replay' : 'Play'}
          </button>
          <button className="rounded-md border border-white/10 p-1.5 text-white/70 hover:bg-white/10 disabled:opacity-30" aria-label="Step one candle" onClick={() => lab.step(1)} disabled={lab.atEnd || !lab.ready} type="button" data-testid="step-forward"><StepForward className="h-3.5 w-3.5" /></button>
          <div className="flex rounded-md border border-white/10 p-0.5" role="group" aria-label="Speed">
            {SPEEDS.map((s) => <button key={s} type="button" aria-pressed={lab.speed === s} onClick={() => lab.setSpeed(s)} className={`rounded px-1.5 py-0.5 text-caption font-bold ${lab.speed === s ? 'bg-white/15 text-white' : 'text-white/45 hover:text-white'}`}>{s}×</button>)}
          </div>
          <div className="num rounded-md border border-white/10 bg-black/30 px-2 py-1 text-xs font-semibold text-white" data-testid="clock"><span className="text-white/60">{lab.dateLabel}</span> {lab.time} <span className="text-micro text-white/40">IST</span></div>
        </div>
      </div>
      <div className="relative h-5 border-t border-white/[0.05]">
        <div className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-400/[0.08]" style={{ width: `${progress}%` }} />
        <input type="range" min={0} max={Math.max(0, dayLen - 1)} value={lab.minute} onChange={(e) => lab.seek(dayStart + Number(e.target.value))} aria-label="Position in this trading day" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-3 text-micro text-white/30">
          <span className="num">{lab.day.first}</span>
          <span>{lab.day.weekday} {lab.date} · recorded session · drag to seek within the day</span>
          <span className="num">{lab.day.last}</span>
        </div>
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-emerald-400" style={{ left: `${progress}%` }} />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.05] px-3 py-1.5">
        <DayPicker lab={lab} />
        <button type="button" onClick={lab.playWholePeriod} data-testid="play-period" className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs font-semibold text-white/80 hover:bg-white/10" title="Jump to the first recorded day and play through every day"><FastForward className="h-3.5 w-3.5" /> Play the whole period</button>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-white/55" title="When off, the replay stops at each day's close">
          <input type="checkbox" checked={lab.autoContinue} onChange={(e) => lab.setAutoContinue(e.target.checked)} className="accent-emerald-400" data-testid="auto-continue" /> Keep playing into the next day
        </label>
        <div className="relative ml-auto flex h-4 min-w-[200px] flex-1 overflow-hidden rounded-sm" role="group" aria-label="Recorded period: one block per trading day">
          {segments.map((d) => {
            const here = d.index === lab.dayIndex;
            const up = (d.change ?? 0) >= 0;
            return (
              <button key={d.date} type="button" onClick={() => lab.goToDay(d.index)} title={`${d.label}${d.isExpiry ? ' · expiry' : ''}`} aria-label={`Go to ${d.label}`}
                style={{ width: `${d.w}%` }}
                className={`relative h-full border-r border-[#0b0f15] ${here ? 'bg-white/70' : up ? 'bg-emerald-400/25 hover:bg-emerald-400/45' : 'bg-rose-400/25 hover:bg-rose-400/45'}`}>
                {d.isExpiry && <span className="absolute inset-x-0 top-0 h-0.5 bg-amber-300" />}
              </button>
            );
          })}
        </div>
        <span className="num text-caption text-white/40">Day {lab.dayIndex + 1}/{lab.days.length}</span>
      </div>
    </div>
  );
}
