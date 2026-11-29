import type { ReactNode } from 'react';
import { segBtn } from './ui';

/** Small shared building blocks for the Academy tools. */
export function Stat({ label, value, className = 'text-white', hint }: { label: string; value: ReactNode; className?: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5" title={hint}>
      <div className="eyebrow">{label}</div>
      <div className={`num mt-0.5 font-bold ${className}`}>{value}</div>
    </div>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.v)} type="button" aria-pressed={value === o.v} className={segBtn(value === o.v)} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; fmt?: (n: number) => string }) {
  return (
    <label className="flex items-center gap-3 text-xs text-white/60">
      <span className="w-32 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 accent-emerald-400" aria-label={label} />
      <span className="num w-20 shrink-0 text-right text-white">{fmt ? fmt(value) : value}</span>
    </label>
  );
}

export function NumberField({ label, value, onChange, step = 1, min, max, suffix }: { label: string; value: number; onChange: (n: number) => void; step?: number; min?: number; max?: number; suffix?: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-white/50">
      <span>{label}</span>
      <span className="flex items-center gap-1">
        <input type="number" value={Number.isFinite(value) ? value : 0} step={step} min={min} max={max} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} className="num w-full rounded-md border border-white/10 bg-black/40 px-2 py-1 text-sm text-white" />
        {suffix && <span className="text-white/40">{suffix}</span>}
      </span>
    </label>
  );
}

export function ToolFrame({ title, testId, children, note }: { title: string; testId: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="panel space-y-4 p-4" data-testid={testId}>
      <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">{title}</div>
      {children}
      {note && <p className="text-xs leading-relaxed text-white/40">{note}</p>}
    </div>
  );
}
