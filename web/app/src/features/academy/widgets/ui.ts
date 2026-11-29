/** Shared chart styles and number formatters for the Academy widgets. */
export const tipStyle = { background: '#10151d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 14 };
export const axisTick = { fill: '#7d889b', fontSize: 12 };
export const UP = '#2dd4a0';
export const DOWN = '#f4617f';
export const AMBER = '#f5b84b';
export const SKY = '#60a5fa';
export const PURPLE = '#c084fc';

export const segBtn = (on: boolean) =>
  `rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${on ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-100' : 'border-white/10 text-white/60 hover:text-white'}`;

export const inr = (n: number, digits = 0) =>
  Number.isFinite(n) ? `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits })}` : 'Unlimited';

export const pct = (x: number, digits = 1) => (Number.isFinite(x) ? `${(x * 100).toFixed(digits)}%` : '–');
export const num = (x: number | null | undefined, digits = 2) => (x == null || !Number.isFinite(x) ? '–' : x.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits }));
export const signed = (x: number, digits = 2) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(digits)}`;
export const tone = (x: number) => (x > 0 ? 'text-emerald-300' : x < 0 ? 'text-rose-300' : 'text-white');
