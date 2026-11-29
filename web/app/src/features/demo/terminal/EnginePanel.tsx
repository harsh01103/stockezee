import { Bot, FlaskConical } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { maxDrawdown } from '../lib/paper';
import { shortDate } from '../lib/timeline';
import type { DemoLab } from '../useDemoLab';
import { inr, tone } from './analytics';

const tip = { background: '#10151d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 14 };
const axis = { fill: '#7d889b', fontSize: 12 };

const istTime = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const istDate = (ms: number) => shortDate(new Date(ms + 330 * 60_000).toISOString().slice(0, 10));

/** Read-only engine account: live feed, equity curve and a you-versus-engine comparison. */
export function EnginePanel({ lab }: { lab: DemoLab }) {
  const book = lab.engineBook;
  const snap = lab.engine;
  const head = (
    <div className="term-head">
      <span className="flex items-center gap-1.5"><Bot className="h-3.5 w-3.5 text-fuchsia-300" /><span className="term-label">Engine account</span></span>
      {book?.sample && <span className="rounded bg-amber-400/20 px-1.5 py-px text-micro font-bold uppercase tracking-wider text-amber-200" title={book.label ?? undefined}>Sample data</span>}
    </div>
  );

  if (lab.engineStatus === 'loading') return <div className="term-panel" data-testid="engine-panel">{head}<p className="p-3 text-xs text-white/40">Loading engine trades…</p></div>;
  if (!book || !snap) {
    return (
      <div className="term-panel" data-testid="engine-panel">
        {head}
        <p className="p-3 text-xs leading-relaxed text-white/50">{lab.engineMissingReason ?? 'No engine trades are available.'} Your own paper trading works as normal.</p>
      </div>
    );
  }

  const youPnl = lab.equity - 500_000;
  const engPnl = snap.equity - book.startingCapital;
  const youCurve = lab.curve.map((c) => c.eq);
  const youDd = maxDrawdown(youCurve);
  const youClosed = lab.stats.closed;
  const sinceLabel = lab.since != null ? `${istDate(lab.since)} ${istTime(lab.since)}` : '–';

  // Merge both equity curves on one time axis (one point per engine exit + your 5-minute points).
  const merged = (() => {
    const pts: { t: number; you?: number; engine?: number }[] = [];
    for (const c of snap.curve) pts.push({ t: c.ts, engine: c.eq });
    for (const c of lab.curve) pts.push({ t: lab.timeline.timeAt(c.i), you: c.eq });
    pts.sort((a, b) => a.t - b.t);
    let you: number | undefined = 500_000;
    let eng: number | undefined = book.startingCapital;
    return pts.map((p) => {
      you = p.you ?? you;
      eng = p.engine ?? eng;
      return { t: p.t, you, engine: eng };
    });
  })();

  const rows: [string, string, string, string, string][] = [
    ['Net P&L', inr(youPnl, 0), inr(engPnl, 0), tone(youPnl), tone(engPnl)],
    ['Closed trades', String(youClosed), String(snap.closed.length), 'text-white', 'text-white'],
    ['Win rate', lab.stats.winRate == null ? '–' : `${Math.round(lab.stats.winRate * 100)}%`, snap.winRate == null ? '–' : `${Math.round(snap.winRate * 100)}%`, 'text-white', 'text-white'],
    ['Max drawdown', inr(youDd), inr(snap.maxDrawdown), 'text-white/80', 'text-white/80'],
    ['Open now', String(Object.keys(lab.account.positions).length), String(snap.open.length), 'text-white/80', 'text-white/80'],
  ];

  return (
    <div className="term-panel overflow-hidden" data-testid="engine-panel">
      {head}
      <p className="flex items-start gap-1.5 border-b border-white/[0.05] bg-fuchsia-400/[0.06] px-3 py-2 text-xs leading-snug text-fuchsia-100/85" data-testid="engine-label">
        <FlaskConical className="mt-0.5 h-3 w-3 shrink-0" /> Simulated by the engine on recorded data. Read-only: these are backtest fills on the same days you are replaying, not live trades or advice.{book.label ? ` Source: ${book.label.replace(/,?\s*simulated by the engine on recorded data\.?/i, '')}.` : ''}
      </p>
      <div className="grid gap-px bg-white/[0.05] sm:grid-cols-[1fr_1fr]">
        <div className="bg-[#0e131b] p-3" data-testid="versus">
          <div className="term-label mb-1.5">You vs engine · since {sinceLabel}</div>
          <table className="w-full text-xs">
            <thead><tr className="text-caption uppercase tracking-wider text-white/35"><th className="py-1 text-left font-semibold" /><th className="text-right font-semibold">You</th><th className="text-right font-semibold">Engine</th></tr></thead>
            <tbody>
              {rows.map(([k, a, b, ca, cb]) => (
                <tr key={k} className="border-t border-white/[0.04]"><td className="py-1 text-white/50">{k}</td><td className={`num text-right font-semibold ${ca}`}>{a}</td><td className={`num text-right font-semibold ${cb}`}>{b}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 h-32">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={merged} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tick={axis} tickFormatter={(v: number) => istDate(v).slice(4)} minTickGap={30} />
                <YAxis domain={['auto', 'auto']} tick={axis} width={52} tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`} />
                <Tooltip contentStyle={tip} labelFormatter={(v) => `${istDate(Number(v))} ${istTime(Number(v))}`} formatter={(v, n) => [inr(Number(v)), n === 'you' ? 'You' : 'Engine']} />
                <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => (v === 'you' ? 'You' : 'Engine')} />
                <Line type="stepAfter" dataKey="you" stroke="#26d29a" dot={false} strokeWidth={1.6} isAnimationActive={false} />
                <Line type="stepAfter" dataKey="engine" stroke="#c084fc" dot={false} strokeWidth={1.6} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="bg-[#0e131b]">
          <div className="term-label px-3 pt-3">Engine trade feed</div>
          <ul className="term-scroll max-h-[260px] overflow-y-auto p-2 text-xs" data-testid="engine-feed">
            {snap.events.length === 0 && <li className="p-2 text-white/40">No engine trades yet at this point in the replay. They appear here as the clock reaches them.</li>}
            {snap.events.map((e) => {
              const t = e.trade;
              const exit = e.type === 'exit';
              return (
                <li key={`${t.id}-${e.type}`} className="flex items-start justify-between gap-2 rounded px-2 py-1.5 hover:bg-white/[0.03]">
                  <div className="min-w-0">
                    <div className="font-semibold text-white">
                      <span className={exit ? 'text-white/60' : t.side === 'BUY' ? 'text-sky-300' : 'text-orange-300'}>{exit ? 'EXIT' : t.side}</span> {t.underlying} {t.strike} <span className={t.option_type === 'CE' ? 'text-emerald-300' : 'text-rose-300'}>{t.option_type}</span> <span className="text-white/35">×{t.qty}</span>
                    </div>
                    <div className="text-caption text-white/40">{istDate(e.ts)} {istTime(e.ts)} · {t.strategy}{!exit && t.confidence != null ? ` · conf ${Math.round(t.confidence * 100)}%` : ''}{exit && t.exit_reason ? ` · ${t.exit_reason}` : ''}</div>
                  </div>
                  <div className="num shrink-0 text-right">
                    <div className="text-white">@ {(exit ? t.exit_price : t.entry_price).toFixed(2)}</div>
                    {exit && <div className={`text-caption font-semibold ${tone(t.net_pnl)}`}>{inr(t.net_pnl, 0)}</div>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
