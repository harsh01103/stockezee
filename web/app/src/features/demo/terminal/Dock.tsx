import { useMemo, useState, type ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { STARTING_CASH, unrealized } from '../lib/paper';
import { lotSizeOf, strikeStepOf, yearsLeft, type Underlying } from '../lib/replay';
import { shortDate } from '../lib/timeline';
import type { DemoLab } from '../useDemoLab';
import { breakevens, compact, inr, legsFromPositions, maxPain, openOi, payoffCurve, pcr, sessionOpenLtp, tone } from './analytics';
import { Tick } from './Tick';
import { describeOrder, type OrderManager } from './useOrderManager';

type Tab = 'positions' | 'orders' | 'trades' | 'statements' | 'payoff' | 'oi' | 'curve';
const tip = { background: '#10151d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 14 };
const axis = { fill: '#7d889b', fontSize: 12 };

function Th({ children, right }: { children?: ReactNode; right?: boolean }) {
  return <th className={`whitespace-nowrap px-2 py-1.5 text-caption font-semibold uppercase tracking-wider text-white/35 ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
}

function Protect({ onSet, onCancel, ltp }: { onSet: (sl: number, tgt: number) => void; onCancel: () => void; ltp: number }) {
  const [sl, setSl] = useState((ltp * 0.25).toFixed(1));
  const [tg, setTg] = useState((ltp * 0.5).toFixed(1));
  const f = 'num w-14 rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-xs text-white';
  return (
    <div className="flex items-center justify-end gap-1.5 text-caption text-white/50">
      SL <input className={f} value={sl} onChange={(e) => setSl(e.target.value)} aria-label="Stop-loss points" /> Tgt <input className={f} value={tg} onChange={(e) => setTg(e.target.value)} aria-label="Target points" /> pts
      <button type="button" className="rounded bg-emerald-400 px-2 py-0.5 font-bold text-[#04130b]" onClick={() => onSet(Number(sl) || 0, Number(tg) || 0)}>Set</button>
      <button type="button" className="text-white/40 hover:text-white" onClick={onCancel}>✕</button>
    </div>
  );
}

export function Dock({ lab, om }: { lab: DemoLab; om: OrderManager }) {
  const [tab, setTab] = useState<Tab>('positions');
  const [protecting, setProtecting] = useState<string | null>(null);
  const open = Object.values(lab.account.positions);
  const unreal = unrealized(lab.account.positions, lab.marks);

  const funds = [
    { k: 'Net P&L', v: inr(lab.pnl), c: tone(lab.pnl), id: 'pnl' },
    { k: 'Realised', v: inr(lab.account.realized), c: tone(lab.account.realized), id: 'realised' },
    { k: 'Unrealised', v: inr(unreal), c: tone(unreal), id: 'unrealised' },
    { k: 'Equity', v: inr(lab.equity), c: 'text-white', id: 'equity' },
    { k: 'Cash', v: inr(lab.account.cash), c: 'text-white', id: 'cash' },
    { k: 'Margin used', v: inr(lab.margin), c: 'text-white', id: 'margin' },
    { k: 'Charges', v: inr(lab.account.charges), c: 'text-white/70', id: 'charges' },
  ];

  const tabs: { id: Tab; label: string }[] = [
    { id: 'positions', label: `Positions (${open.length})` },
    { id: 'orders', label: `Orders (${om.pending.length})` },
    { id: 'trades', label: `Trades (${lab.account.trades.length})` },
    { id: 'statements', label: `Daily statements (${lab.statements.length})` },
    { id: 'payoff', label: 'Payoff & Greeks' },
    { id: 'oi', label: 'OI analytics' },
    { id: 'curve', label: 'Equity curve' },
  ];

  return (
    <div className="term-panel overflow-hidden">
      <div className="grid grid-cols-2 gap-px bg-white/[0.05] sm:grid-cols-4 xl:grid-cols-7" data-testid="account-summary">
        {funds.map((f) => (
          <div key={f.k} className="bg-[#0e131b] px-3 py-2">
            <div className="term-label">{f.k}</div>
            <div className={`num mt-0.5 text-[0.9375rem] font-bold ${f.c}`} data-testid={`stat-${f.id}`}>{f.v}</div>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-0.5 overflow-x-auto border-y border-white/[0.06] px-2" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} type="button" onClick={() => setTab(t.id)}
            className={`relative whitespace-nowrap px-3 py-2.5 text-xs font-semibold transition-colors ${tab === t.id ? 'text-white' : 'text-white/45 hover:text-white'}`}>
            {t.label}{tab === t.id && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-emerald-400" />}
          </button>
        ))}
        {open.length > 0 && <button type="button" className="ml-auto whitespace-nowrap rounded-md border border-rose-400/30 px-2.5 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/10" onClick={lab.squareOffAll}>Square off all</button>}
      </div>

      <div className="min-h-[220px]">
        {tab === 'positions' && (
          <div className="term-scroll overflow-x-auto" data-testid="positions">
            {open.length === 0 ? (
              <p className="p-5 text-sm text-white/45">No open positions. Buy or sell from the option chain or watchlist.</p>
            ) : (
              <table className="w-full min-w-[820px] text-xs">
                <thead className="border-b border-white/[0.05]"><tr><Th>Instrument</Th><Th right>Qty</Th><Th right>Avg</Th><Th right>LTP</Th><Th right>P&L</Th><Th right>Chg %</Th><Th right>Δ</Th><Th right>Θ / day</Th><Th right>Exits</Th><Th /></tr></thead>
                <tbody>
                  {open.map((p) => {
                    const ltp = lab.marks[p.key] ?? p.avgPrice;
                    const pl = (ltp - p.avgPrice) * p.qty;
                    const u = p.underlying as Underlying;
                    const g = lab.positionGreeks(p.strike, p.kind, u);
                    const exits = om.pending.filter((o) => o.tag !== 'entry' && o.strike === p.strike && o.kind === p.kind && (o.underlying ?? 'NIFTY') === u && (!o.expiry || o.expiry === p.expiry));
                    return (
                      <tr key={p.key} className="border-b border-white/[0.04] hover:bg-white/[0.02]">
                        <td className="px-2 py-2 font-semibold text-white">{u} {p.strike} <span className={p.kind === 'CE' ? 'text-emerald-300' : 'text-rose-300'}>{p.kind}</span> <span className={`ml-1 rounded px-1 text-micro font-bold ${p.expiry === lab.date ? 'bg-amber-400/20 text-amber-200' : 'bg-white/10 text-white/50'}`}>{p.expiry === lab.date ? 'EXPIRES TODAY' : p.expiry.slice(5)}</span></td>
                        <td className={`num px-2 text-right ${p.qty > 0 ? 'text-sky-300' : 'text-orange-300'}`}>{p.qty > 0 ? '+' : ''}{p.qty} <span className="text-white/30">({Math.abs(p.qty) / lotSizeOf(u)}L)</span></td>
                        <td className="num px-2 text-right text-white/65">{p.avgPrice.toFixed(2)}</td>
                        <td className="px-2 text-right"><Tick value={ltp} className="text-white" /></td>
                        <td className={`num px-2 text-right font-semibold ${tone(pl)}`}>{inr(pl, 2)}</td>
                        <td className={`num px-2 text-right ${tone(pl)}`}>{(((ltp - p.avgPrice) / p.avgPrice) * 100 * Math.sign(p.qty)).toFixed(2)}%</td>
                        <td className="num px-2 text-right text-white/60">{g ? (g.delta * p.qty).toFixed(1) : '–'}</td>
                        <td className={`num px-2 text-right ${g ? tone(g.theta * p.qty) : ''}`}>{g ? inr(g.theta * p.qty) : '–'}</td>
                        <td className="num px-2 text-right text-xs">
                          {protecting === p.key ? (
                            <Protect ltp={ltp} onCancel={() => setProtecting(null)} onSet={(sl, tg) => { om.protect(p.key, { sl, target: tg }); setProtecting(null); }} />
                          ) : exits.length ? (
                            <span className="space-x-2">{exits.map((o) => <span key={o.id} className={o.tag === 'stoploss' ? 'text-rose-300' : 'text-emerald-300'}>{o.tag === 'stoploss' ? `SL ${o.trigger?.toFixed(1)}` : `TG ${o.price?.toFixed(1)}`}</span>)}</span>
                          ) : (
                            <button type="button" className="text-white/45 underline-offset-2 hover:text-white hover:underline" onClick={() => setProtecting(p.key)}>+ SL / target</button>
                          )}
                        </td>
                        <td className="px-2 text-right">
                          <div className="flex justify-end gap-1">
                            <button type="button" className="rounded border border-white/10 px-2 py-0.5 text-xs text-white/70 hover:bg-white/10" onClick={() => lab.placeOrder(p.strike, p.kind, p.qty > 0 ? 'BUY' : 'SELL', 1, u)}>Add</button>
                            <button type="button" className="rounded bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-white/20" onClick={() => lab.closePosition(p.key)}>Close</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot><tr><td className="px-2 py-2 text-xs text-white/40" colSpan={4}>Total MTM</td><td className={`num px-2 text-right font-bold ${tone(unreal)}`}>{inr(unreal, 2)}</td><td colSpan={5} /></tr></tfoot>
              </table>
            )}
          </div>
        )}

        {tab === 'orders' && (
          <div className="term-scroll overflow-x-auto" data-testid="orders">
            <div className="term-label px-3 pt-3">Open orders</div>
            {om.pending.length === 0 ? <p className="px-3 py-2 text-sm text-white/40">No open orders. Limit, SL and bracket exits rest here until their price is reached.</p> : (
              <table className="w-full min-w-[720px] text-xs">
                <thead><tr><Th>Placed</Th><Th>Instrument</Th><Th>Side</Th><Th>Type</Th><Th right>Lots</Th><Th right>LTP</Th><Th>Status</Th><Th /></tr></thead>
                <tbody>
                  {om.pending.map((o) => (
                    <tr key={o.id} className="border-t border-white/[0.04]">
                      <td className="num px-2 py-1.5 text-white/50">{o.placedLabel}</td>
                      <td className="px-2 text-white">{o.underlying && o.underlying !== 'NIFTY' ? `${o.underlying} ` : ''}{o.strike} {o.kind} {o.tag !== 'entry' && <span className={`ml-1 rounded px-1 text-micro font-bold uppercase ${o.tag === 'stoploss' ? 'bg-rose-500/15 text-rose-200' : 'bg-emerald-500/15 text-emerald-200'}`}>{o.tag === 'stoploss' ? 'SL exit' : 'Target'}</span>}</td>
                      <td className={`px-2 font-semibold ${o.side === 'BUY' ? 'text-sky-300' : 'text-orange-300'}`}>{o.side}</td>
                      <td className="num px-2 text-white/75">{describeOrder(o)}{o.bracket && <span className="ml-1 text-white/35">+bracket</span>}</td>
                      <td className="num px-2 text-right text-white/70">{o.lots}</td>
                      <td className="px-2 text-right"><Tick value={lab.quote(o.strike, o.kind, (o.underlying ?? 'NIFTY') as Underlying).ltp} className="text-white/80" /></td>
                      <td className="px-2 text-xs font-semibold text-amber-300">{o.type.startsWith('SL') && !o.triggered ? 'TRIGGER PENDING' : 'OPEN'}</td>
                      <td className="px-2 text-right"><button type="button" className="rounded border border-white/10 px-2 py-0.5 text-xs text-white/70 hover:bg-white/10" onClick={() => om.cancel(o.id)}>Cancel</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="term-label px-3 pt-4">Order history</div>
            {om.history.length === 0 ? <p className="px-3 py-2 pb-4 text-sm text-white/40">Nothing yet.</p> : (
              <table className="mb-2 w-full min-w-[720px] text-xs">
                <thead><tr><Th>Time</Th><Th>Instrument</Th><Th>Side</Th><Th>Type</Th><Th right>Lots</Th><Th right>Avg price</Th><Th>Status</Th></tr></thead>
                <tbody>
                  {om.history.slice(0, 40).map((o, n) => (
                    <tr key={`${o.id}-${n}`} className="border-t border-white/[0.04]">
                      <td className="num px-2 py-1.5 text-white/50">{o.label}</td>
                      <td className="px-2 text-white">{o.strike} {o.kind}</td>
                      <td className={`px-2 font-semibold ${o.side === 'BUY' ? 'text-sky-300' : 'text-orange-300'}`}>{o.side}</td>
                      <td className="num px-2 text-white/60">{describeOrder(o)}</td>
                      <td className="num px-2 text-right text-white/70">{o.lots}</td>
                      <td className="num px-2 text-right text-white">{o.fillPrice?.toFixed(2) ?? '–'}</td>
                      <td className="px-2 text-xs"><span className={`rounded px-1.5 py-0.5 font-bold ${o.status === 'COMPLETE' ? 'bg-emerald-500/15 text-emerald-300' : o.status === 'REJECTED' ? 'bg-rose-500/15 text-rose-300' : 'bg-white/10 text-white/50'}`}>{o.status}</span>{o.reason && <span className="ml-2 text-white/35">{o.reason}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === 'trades' && (
          <div className="term-scroll overflow-x-auto" data-testid="trades">
            {lab.account.trades.length === 0 ? <p className="p-5 text-sm text-white/45">Your fills will appear here.</p> : (
              <table className="w-full min-w-[640px] text-xs">
                <thead className="border-b border-white/[0.05]"><tr><Th>Date</Th><Th>Time</Th><Th>Instrument</Th><Th>Side</Th><Th right>Qty</Th><Th right>Price</Th><Th right>Charges</Th><Th right>Realised</Th></tr></thead>
                <tbody>
                  {lab.account.trades.map((t) => (
                    <tr key={t.id} className="border-b border-white/[0.04]">
                      <td className="num px-2 py-1.5 text-white/45">{t.date ? shortDate(t.date) : '–'}</td>
                      <td className="num px-2 py-1.5 text-white/55">{t.label}</td>
                      <td className="px-2 text-white">{t.underlying && t.underlying !== 'NIFTY' ? `${t.underlying} ` : ''}{t.strike} {t.kind} {t.expiry && <span className="text-white/35">{t.expiry.slice(5)}</span>}{t.note === 'expiry' && <span className="ml-1 rounded bg-amber-400/15 px-1 text-micro font-bold text-amber-200">EXPIRY SETTLEMENT</span>}</td>
                      <td className={`px-2 font-semibold ${t.side === 'BUY' ? 'text-sky-300' : 'text-orange-300'}`}>{t.side}</td>
                      <td className="num px-2 text-right text-white/70">{t.qty}</td>
                      <td className="num px-2 text-right text-white">{t.price.toFixed(2)}</td>
                      <td className="num px-2 text-right text-white/45">{t.charges.toFixed(2)}</td>
                      <td className={`num px-2 text-right ${t.realized ? tone(t.realized) : 'text-white/25'}`}>{t.realized ? inr(t.realized, 2) : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === 'statements' && <Statements lab={lab} />}
        {tab === 'payoff' && <PortfolioPayoff lab={lab} />}
        {tab === 'oi' && <OiAnalytics lab={lab} />}

        {tab === 'curve' && (
          <div className="h-64 p-3" data-testid="equity-curve">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={lab.curve.map((c) => ({ t: `${c.d ? shortDate(c.d).slice(4) : ''} ${c.l ?? ''}`, eq: c.eq }))} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                <defs><linearGradient id="eqfill2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#26d29a" stopOpacity={0.35} /><stop offset="100%" stopColor="#26d29a" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="t" tick={axis} minTickGap={40} axisLine={false} tickLine={false} />
                <YAxis domain={['auto', 'auto']} tick={axis} width={64} tickFormatter={(v: number) => `₹${(v / 1000).toFixed(1)}k`} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tip} formatter={(v) => [inr(Number(v)), 'Equity']} />
                <ReferenceLine y={STARTING_CASH} stroke="rgba(255,255,255,0.25)" strokeDasharray="4 4" />
                <Area type="monotone" dataKey="eq" stroke="#26d29a" strokeWidth={2} fill="url(#eqfill2)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

function PortfolioPayoff({ lab }: { lab: DemoLab }) {
  const positions = useMemo(() => Object.values(lab.account.positions).filter((p) => p.underlying === lab.underlying), [lab.account.positions, lab.underlying]);
  const legs = useMemo(() => legsFromPositions(positions, lab.idx), [positions, lab.idx]);
  const step = strikeStepOf(lab.underlying);
  const lo = Math.floor((lab.spot * 0.96) / step) * step;
  const hi = Math.ceil((lab.spot * 1.04) / step) * step;
  const curve = useMemo(() => payoffCurve(legs, lo, hi, step / 5, yearsLeft(lab.idx, lab.underlying)), [legs, lo, hi, step, lab.idx, lab.underlying]);
  if (positions.length === 0) return <p className="p-5 text-sm text-white/45" data-testid="payoff">Open a {lab.underlying} position to see its payoff at expiry, today's mark-to-model curve, breakevens and net Greeks. Combine several legs to build spreads and strangles.</p>;
  const be = breakevens(curve);
  const maxP = Math.max(...curve.map((c) => c.expiry));
  const maxL = Math.min(...curve.map((c) => c.expiry));
  const net = positions.reduce(
    (a, p) => {
      const g = lab.positionGreeks(p.strike, p.kind, p.underlying as Underlying);
      if (!g) return a;
      return { d: a.d + g.delta * p.qty, g: a.g + g.gamma * p.qty, t: a.t + g.theta * p.qty, v: a.v + g.vega * p.qty };
    },
    { d: 0, g: 0, t: 0, v: 0 },
  );
  const edge = (side: 'first' | 'last') => {
    const a = side === 'first' ? curve[0] : curve[curve.length - 1];
    const b = side === 'first' ? curve[1] : curve[curve.length - 2];
    return a.expiry - b.expiry;
  };
  const unlimitedUp = edge('last') > 1;
  const unlimitedDownLoss = edge('first') < -1;
  return (
    <div className="grid gap-3 p-3 lg:grid-cols-[1fr_260px]" data-testid="payoff">
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={curve} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
            <defs>
              <linearGradient id="pf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#26d29a" stopOpacity={0.25} /><stop offset="100%" stopColor="#26d29a" stopOpacity={0.02} /></linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="s" type="number" domain={['dataMin', 'dataMax']} tick={axis} />
            <YAxis tick={axis} width={56} tickFormatter={(v: number) => `${(v / 1000).toFixed(1)}k`} />
            <Tooltip contentStyle={tip} labelFormatter={(l) => `${lab.underlying} ${l}`} formatter={(v, n) => [inr(Number(v)), n === 'expiry' ? 'At expiry' : 'Today (T+0)']} />
            <Legend wrapperStyle={{ fontSize: 13 }} formatter={(v) => (v === 'expiry' ? 'At expiry' : 'Today (T+0)')} />
            <ReferenceLine y={0} stroke="rgba(255,255,255,0.35)" />
            <ReferenceLine x={Math.round(lab.spot)} stroke="#60a5fa" label={{ value: 'Spot', fill: '#60a5fa', fontSize: 12, position: 'top' }} />
            {be.map((b) => <ReferenceLine key={b} x={b} stroke="#f5b84b" strokeDasharray="3 3" />)}
            <Area type="linear" dataKey="expiry" stroke="#26d29a" fill="url(#pf)" strokeWidth={2} isAnimationActive={false} />
            <Line type="monotone" dataKey="today" stroke="#c084fc" strokeWidth={1.6} strokeDasharray="5 3" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <dl className="grid grid-cols-2 content-start gap-2 text-xs">
        {[
          ['Max profit', unlimitedUp ? 'Unlimited' : inr(maxP), 'text-emerald-400'],
          ['Max loss', unlimitedDownLoss || edge('last') < -1 ? 'Unlimited' : inr(maxL), 'text-rose-400'],
          ['Breakeven(s)', be.length ? be.join(', ') : '–', 'text-amber-300'],
          ['P&L now', inr(lab.pnl), tone(lab.pnl)],
          ['Net Δ', net.d.toFixed(1), 'text-white'],
          ['Net Γ', net.g.toFixed(3), 'text-white'],
          ['Net Θ / day', inr(net.t), tone(net.t)],
          ['Net Vega', net.v.toFixed(1), 'text-white'],
        ].map(([k, v, c]) => (
          <div key={k} className="rounded-md border border-white/[0.06] bg-black/25 px-2 py-1.5"><dt className="term-label">{k}</dt><dd className={`num mt-0.5 text-[0.8125rem] font-semibold ${c}`}>{v}</dd></div>
        ))}
        <p className="col-span-2 text-caption leading-snug text-white/35">Range shown ±4% of spot. "Today" re-prices each leg with Black-Scholes at its current implied volatility. Net Δ is in units: ₹ gained per 1-point {lab.underlying} rise. Only {lab.underlying} positions are shown here.</p>
      </dl>
    </div>
  );
}

function OiAnalytics({ lab }: { lab: DemoLab }) {
  const atmIdx = lab.chain.findIndex((r) => r.isAtm);
  const rows = lab.chain.slice(Math.max(0, atmIdx - 8), atmIdx + 9);
  const data = rows.map((r) => ({ strike: r.strike, ce: r.ce.oi, pe: r.pe.oi, ceChg: r.ce.oi - openOi(r.strike, 'CE', lab.idx), peChg: r.pe.oi - openOi(r.strike, 'PE', lab.idx) }));
  const mp = maxPain(lab.chain);
  const ratio = pcr(lab.chain);
  const ceTotal = lab.chain.reduce((a, r) => a + r.ce.oi, 0);
  const peTotal = lab.chain.reduce((a, r) => a + r.pe.oi, 0);
  const atm = lab.chain[atmIdx];
  const straddle = atm && atm.ce.ltp != null && atm.pe.ltp != null ? atm.ce.ltp + atm.pe.ltp : null;
  const straddleOpen = atm ? (sessionOpenLtp(atm.strike, 'CE', lab.idx) ?? 0) + (sessionOpenLtp(atm.strike, 'PE', lab.idx) ?? 0) : null;
  return (
    <div className="grid gap-3 p-3 xl:grid-cols-[1fr_1fr_220px]" data-testid="oi-analytics">
      <div>
        <div className="term-label mb-1">Open interest by strike</div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" vertical={false} />
              <XAxis dataKey="strike" tick={axis} interval={1} />
              <YAxis tick={axis} width={44} tickFormatter={(v: number) => compact(v)} />
              <Tooltip contentStyle={tip} formatter={(v, n) => [compact(Number(v)), n === 'ce' ? 'Call OI' : 'Put OI']} />
              <ReferenceLine x={lab.atm} stroke="#f5b84b" strokeDasharray="3 3" />
              <Bar dataKey="ce" fill="#26d29a" radius={[2, 2, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="pe" fill="#f4617f" radius={[2, 2, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div>
        <div className="term-label mb-1">Change in OI since session open</div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" vertical={false} />
              <XAxis dataKey="strike" tick={axis} interval={1} />
              <YAxis tick={axis} width={44} tickFormatter={(v: number) => compact(Math.abs(v)) } />
              <Tooltip contentStyle={tip} formatter={(v, n) => [`${Number(v) >= 0 ? '+' : '−'}${compact(Math.abs(Number(v)))}`, n === 'ceChg' ? 'Call OI chg' : 'Put OI chg']} />
              <ReferenceLine y={0} stroke="rgba(255,255,255,0.3)" />
              <Bar dataKey="ceChg" fill="#26d29a" radius={[2, 2, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="peChg" fill="#f4617f" radius={[2, 2, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <dl className="grid grid-cols-2 content-start gap-2 text-xs xl:grid-cols-1">
        {[
          ['Put / call ratio', ratio?.toFixed(2) ?? '–', ratio != null && ratio > 1 ? 'More put writing: often read as support below' : 'More call writing: often read as a ceiling above'],
          ['Max pain', String(mp.strike), 'Expiry level where option buyers collectively get the least'],
          ['Total call OI', compact(ceTotal), ''],
          ['Total put OI', compact(peTotal), ''],
          ['ATM straddle', straddle != null ? `₹${straddle.toFixed(2)}` : '–', straddleOpen ? `Session open ₹${straddleOpen.toFixed(2)} — the market's price for movement` : ''],
        ].map(([k, v, h]) => (
          <div key={k} className="rounded-md border border-white/[0.06] bg-black/25 px-2.5 py-1.5"><dt className="term-label">{k}</dt><dd className="num mt-0.5 text-sm font-semibold text-white">{v}</dd>{h && <p className="mt-0.5 text-caption leading-snug text-white/35">{h}</p>}</div>
        ))}
      </dl>
    </div>
  );
}

function Statements({ lab }: { lab: DemoLab }) {
  const rows = [...lab.statements].reverse();
  if (!rows.length) return <p className="p-5 text-sm text-white/45" data-testid="statements">A statement is drawn up for every trading day you replay: opening and closing equity, realised P&L, charges and any expiry settlements.</p>;
  const total = lab.statements.reduce((a, r) => ({ change: a.change + r.change, realized: a.realized + r.realized, charges: a.charges + r.charges, fills: a.fills + r.fills }), { change: 0, realized: 0, charges: 0, fills: 0 });
  return (
    <div className="term-scroll overflow-x-auto" data-testid="statements">
      <table className="w-full min-w-[720px] text-xs">
        <thead className="border-b border-white/[0.05]"><tr><Th>Trading day</Th><Th right>Opening equity</Th><Th right>Closing equity</Th><Th right>Day P&L</Th><Th right>Realised</Th><Th right>Charges</Th><Th right>Fills</Th><Th right>Settled at expiry</Th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.date} className={`border-b border-white/[0.04] ${r.date === lab.date ? 'bg-white/[0.03]' : ''}`}>
              <td className="px-2 py-1.5 font-semibold text-white">{shortDate(r.date)}{r.date === lab.date && <span className="ml-1.5 text-caption font-normal text-emerald-300">today, in progress</span>}</td>
              <td className="num px-2 text-right text-white/60">{inr(r.openEquity)}</td>
              <td className="num px-2 text-right text-white">{inr(r.closeEquity)}</td>
              <td className={`num px-2 text-right font-semibold ${tone(r.change)}`}>{inr(r.change, 2)}</td>
              <td className={`num px-2 text-right ${tone(r.realized)}`}>{inr(r.realized, 2)}</td>
              <td className="num px-2 text-right text-white/45">{inr(r.charges, 2)}</td>
              <td className="num px-2 text-right text-white/70">{r.fills}</td>
              <td className="num px-2 text-right text-white/70">{r.settlements || '–'}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t border-white/10"><td className="px-2 py-2 text-xs text-white/45">All days</td><td /><td /><td className={`num px-2 text-right font-bold ${tone(total.change)}`}>{inr(total.change, 2)}</td><td className={`num px-2 text-right ${tone(total.realized)}`}>{inr(total.realized, 2)}</td><td className="num px-2 text-right text-white/45">{inr(total.charges, 2)}</td><td className="num px-2 text-right text-white/70">{total.fills}</td><td /></tr></tfoot>
      </table>
      <p className="px-3 py-2 text-caption text-white/35">Day P&L = closing − opening equity, so overnight moves in open positions count on the day they show up. Charges use the same brokerage, STT, exchange, SEBI, stamp duty and GST model as every order.</p>
    </div>
  );
}
