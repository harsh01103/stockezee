import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import type { DemoLab } from '../useDemoLab';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

/** Month calendars of the recorded period: each recorded day is clickable; others are greyed out. */
export function DayPicker({ lab }: { lab: DemoLab }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const byDate = useMemo(() => new Map(lab.days.map((d) => [d.date, d])), [lab.days]);
  const months = useMemo(() => [...new Set(lab.days.map((d) => d.date.slice(0, 7)))], [lab.days]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" data-testid="day-picker"
        className="flex items-center gap-1.5 rounded-md border border-white/10 px-2 py-1 text-xs font-semibold text-white/80 hover:bg-white/10">
        <CalendarDays className="h-3.5 w-3.5" /> {lab.dateLabel} <ChevronDown className="h-3 w-3" />
      </button>
      {open && (
        <div role="dialog" aria-label="Choose a recorded trading day" className="absolute left-0 top-full z-40 mt-1 w-[min(92vw,620px)] rounded-lg border border-white/10 bg-[#121821] p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between text-xs text-white/50">
            <span>{lab.days.length} recorded days · click one to start there</span>
            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-sm bg-emerald-400/60" /> up <span className="h-2 w-2 rounded-sm bg-rose-400/60" /> down <span className="rounded border border-amber-300/70 px-0.5 text-micro text-amber-200">E</span> expiry</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {months.map((ym) => {
              const [y, m] = ym.split('-').map(Number);
              const first = new Date(Date.UTC(y, m - 1, 1));
              const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
              const cells: (string | null)[] = [];
              const lead = (first.getUTCDay() + 6) % 7; // Monday-based
              for (let k = 0; k < Math.min(lead, 5); k++) cells.push(null);
              for (let d = 1; d <= daysIn; d++) {
                const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
                if (wd === 0 || wd === 6) continue;
                cells.push(`${ym}-${String(d).padStart(2, '0')}`);
              }
              return (
                <div key={ym}>
                  <div className="mb-1 text-xs font-bold text-white">{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</div>
                  <div className="grid grid-cols-5 gap-1 text-center text-caption">
                    {WEEK.map((w) => <div key={w} className="text-white/30">{w}</div>)}
                    {cells.map((date, k) => {
                      if (!date) return <div key={`b${k}`} />;
                      const info = byDate.get(date);
                      const dayNum = Number(date.slice(8));
                      if (!info) return <div key={date} className="rounded py-1 text-white/15">{dayNum}</div>;
                      const current = info.index === lab.dayIndex;
                      const up = (info.change ?? 0) >= 0;
                      return (
                        <button key={date} type="button" data-testid={`day-${date}`} title={`${info.label} · ${info.first}–${info.last} IST · ${info.change != null ? `${(info.change * 100).toFixed(2)}%` : ''}${info.isExpiry ? ' · expiry day' : ''}`}
                          onClick={() => { lab.goToDay(info.index); setOpen(false); }}
                          className={`relative rounded py-1 font-semibold transition-colors ${current ? 'bg-white text-black' : up ? 'bg-emerald-400/15 text-emerald-100 hover:bg-emerald-400/30' : 'bg-rose-400/15 text-rose-100 hover:bg-rose-400/30'} ${info.isExpiry ? 'ring-1 ring-amber-300/70' : ''}`}>
                          {dayNum}
                          {info.coverage != null && info.coverage < 0.6 && <span className="absolute right-0.5 top-0 text-micro text-white/50" title="Partial recording">½</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-caption text-white/35">½ = only part of the session was recorded. Your account and open positions carry across whatever day you pick.</p>
        </div>
      )}
    </div>
  );
}
