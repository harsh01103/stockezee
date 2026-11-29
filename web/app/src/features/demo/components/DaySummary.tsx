import type { DemoLab } from '../useDemoLab';
import { UNDERLYING_LABEL } from '../lib/timeline';

const inr = (n: number) => `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

/** Shown when the replay stops at a day's close (or at the end of the recorded period). */
export function DaySummary({ lab, onClose, onAcademy }: { lab: DemoLab; onClose: () => void; onAcademy: () => void }) {
  const cs = lab.dayCandles;
  const first = cs[0];
  const last = cs[cs.length - 1];
  if (!first || !last) return null;
  const move = ((last.close - first.open) / first.open) * 100;
  const hi = Math.max(...cs.map((c) => c.high));
  const lo = Math.min(...cs.map((c) => c.low));
  const open = Object.keys(lab.account.positions).length;
  const today = lab.statements.find((s) => s.date === lab.date);
  const hasNext = lab.dayIndex < lab.timeline.days.length - 1;
  const next = hasNext ? lab.days[lab.dayIndex + 1] : null;
  const expiringOpen = Object.values(lab.account.positions).filter((p) => p.expiry === lab.date).length;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Day summary" data-testid="day-summary">
      <div className="panel w-full max-w-lg !bg-[#0f141c] p-6">
        <div className="eyebrow">{hasNext ? 'Market closed' : 'End of the recorded period'} · {lab.day.weekday} {lab.date}</div>
        <h2 className="mt-1 text-2xl font-bold text-white">Daily statement</h2>
        <p className="mt-2 text-sm text-white/65">{UNDERLYING_LABEL[lab.underlying]} went from {first.open.toFixed(0)} to {last.close.toFixed(0)} ({move >= 0 ? '+' : ''}{move.toFixed(2)}%), trading between {lo.toFixed(0)} and {hi.toFixed(0)}.</p>
        <div className="mt-5 grid grid-cols-3 gap-3">
          {[['Day P&L', inr(today?.change ?? 0), (today?.change ?? 0) >= 0 ? 'pos' : 'neg'], ['Account P&L', inr(lab.pnl), lab.pnl >= 0 ? 'pos' : 'neg'], ['Equity', inr(lab.equity), 'text-white'],
            ['Fills today', String(today?.fills ?? 0), 'text-white'], ['Charges today', inr(today?.charges ?? 0), 'text-white'], ['Open overnight', String(open), open ? 'text-amber-300' : 'text-white']].map(([k, v, c]) => (
            <div key={k} className="rounded-lg border border-white/[0.07] bg-black/25 p-3"><div className="eyebrow">{k}</div><div className={`num mt-1 text-lg font-bold ${c}`}>{v}</div></div>
          ))}
        </div>
        <div className="mt-5 rounded-lg border border-white/[0.07] bg-white/[0.03] p-3 text-[0.8125rem] leading-relaxed text-white/70">
          <p><span className="font-semibold text-white">Reading your result.</span> {lab.pnl >= 0 ? 'You are positive so far. Check whether that came from the market direction or from managing risk: luck and skill look identical over a few days.' : 'A loss on a replay costs nothing, and it teaches the most. Look at your orders: did you pay more in charges than the moves were worth, or hold a long option while theta ate it?'}</p>
          {expiringOpen > 0 && <p className="mt-2 text-amber-200">{expiringOpen} of your contracts expire today. They settle at intrinsic value against the closing index level when the replay moves on.</p>}
          {open > 0 && expiringOpen === 0 && <p className="mt-2 text-amber-200">You are carrying positions overnight. The next open can gap away from today's close.</p>}
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          {next ? (
            <button type="button" className="btn-primary" data-testid="next-day" onClick={() => { lab.goToDay(lab.dayIndex + 1); onClose(); }}>Continue to {next.label}</button>
          ) : (
            <button type="button" className="btn-primary" onClick={() => { lab.reset(); onClose(); }}>Start a fresh session</button>
          )}
          <button type="button" className="btn-ghost" onClick={onAcademy}>Review in Academy</button>
          <button type="button" className="btn-ghost ml-auto" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
