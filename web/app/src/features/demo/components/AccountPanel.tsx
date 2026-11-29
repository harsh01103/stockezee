import { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { STARTING_CASH } from '../lib/paper';
import { LOT_SIZE, REPLAY } from '../lib/replay';
import type { DemoLab } from '../useDemoLab';

const inr = (n: number, d = 0) => `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d })}`;
const tone = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : 'text-white/70');

export function AccountSummary({ lab }: { lab: DemoLab }) {
  const items = [
    { k: 'Net P&L', v: inr(lab.pnl), c: tone(lab.pnl), id: 'pnl' },
    { k: 'Equity', v: inr(lab.equity), c: 'text-white', id: 'equity' },
    { k: 'Cash', v: inr(lab.account.cash), c: 'text-white', id: 'cash' },
    { k: 'Margin used', v: inr(lab.margin), c: 'text-white', id: 'margin' },
  ];
  return (
    <div className="panel grid grid-cols-2 gap-px overflow-hidden bg-white/[0.06] sm:grid-cols-4" data-testid="account-summary">
      {items.map((i) => (
        <div key={i.k} className="bg-card px-4 py-3">
          <div className="eyebrow">{i.k}</div>
          <div className={`num mt-1 text-lg font-bold ${i.c}`} data-testid={`stat-${i.id}`}>{i.v}</div>
        </div>
      ))}
    </div>
  );
}

type Tab = 'chain' | 'positions' | 'orders' | 'curve';

export function BottomTabs({ lab, chain }: { lab: DemoLab; chain: React.ReactNode }) {
  const [tab, setTab] = useState<Tab>('chain');
  const open = Object.values(lab.account.positions);
  const tabs: { id: Tab; label: string }[] = [
    { id: 'chain', label: 'Option chain' },
    { id: 'positions', label: `Positions (${open.length})` },
    { id: 'orders', label: `Orders (${lab.account.trades.length})` },
    { id: 'curve', label: 'Equity curve' },
  ];
  return (
    <div className="panel">
      <div className="flex items-center gap-1 border-b border-white/[0.06] px-2 pt-2" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} type="button" onClick={() => setTab(t.id)}
            className={`rounded-t-md px-3 py-2 text-xs font-semibold transition-colors ${tab === t.id ? 'bg-white/[0.07] text-white' : 'text-white/50 hover:text-white'}`}>
            {t.label}
          </button>
        ))}
        {open.length > 0 && (
          <button type="button" className="btn-ghost !my-1 ml-auto !px-3 !py-1 text-xs" onClick={lab.squareOffAll}>Square off all</button>
        )}
      </div>

      {tab === 'chain' && chain}

      {tab === 'positions' && (
        <div className="overflow-x-auto p-2" data-testid="positions">
          {open.length === 0 ? (
            <p className="p-4 text-sm text-white/50">No open positions. Buy or sell an option from the chain.</p>
          ) : (
            <table className="w-full min-w-[560px] text-xs">
              <thead className="text-left text-caption uppercase tracking-wider text-white/40">
                <tr><th className="p-2">Contract</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Avg</th><th className="p-2 text-right">LTP</th><th className="p-2 text-right">P&L</th><th className="p-2 text-right">Δ (pos.)</th><th /></tr>
              </thead>
              <tbody>
                {open.map((p) => {
                  const ltp = lab.marks[p.key] ?? p.avgPrice;
                  const pl = (ltp - p.avgPrice) * p.qty;
                  const g = lab.positionGreeks(p.strike, p.kind);
                  return (
                    <tr key={p.key} className="border-t border-white/[0.05]">
                      <td className="p-2 font-semibold text-white">{p.strike} {p.kind}</td>
                      <td className={`num p-2 text-right ${p.qty > 0 ? 'text-sky-300' : 'text-orange-300'}`}>{p.qty > 0 ? '+' : ''}{p.qty} <span className="text-white/35">({Math.abs(p.qty) / LOT_SIZE} lot)</span></td>
                      <td className="num p-2 text-right text-white/70">{p.avgPrice.toFixed(2)}</td>
                      <td className="num p-2 text-right text-white">{ltp.toFixed(2)}</td>
                      <td className={`num p-2 text-right font-semibold ${tone(pl)}`}>{inr(pl, 0)}</td>
                      <td className="num p-2 text-right text-white/60">{g ? (g.delta * p.qty).toFixed(1) : '–'}</td>
                      <td className="p-2 text-right"><button type="button" className="btn-ghost !px-3 !py-1 text-xs" onClick={() => lab.closePosition(p.key)}>Close</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'orders' && (
        <div className="overflow-x-auto p-2" data-testid="orders">
          {lab.account.trades.length === 0 ? (
            <p className="p-4 text-sm text-white/50">Your fills will appear here.</p>
          ) : (
            <table className="w-full min-w-[520px] text-xs">
              <thead className="text-left text-caption uppercase tracking-wider text-white/40">
                <tr><th className="p-2">Time</th><th className="p-2">Contract</th><th className="p-2">Side</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Price</th><th className="p-2 text-right">Charges</th><th className="p-2 text-right">Realised</th></tr>
              </thead>
              <tbody>
                {lab.account.trades.map((t) => (
                  <tr key={t.id} className="border-t border-white/[0.05]">
                    <td className="num p-2 text-white/60">{t.label}</td>
                    <td className="p-2 text-white">{t.strike} {t.kind}</td>
                    <td className={`p-2 font-semibold ${t.side === 'BUY' ? 'text-sky-300' : 'text-orange-300'}`}>{t.side}</td>
                    <td className="num p-2 text-right text-white/70">{t.qty}</td>
                    <td className="num p-2 text-right text-white">{t.price.toFixed(2)}</td>
                    <td className="num p-2 text-right text-white/50">{t.charges.toFixed(2)}</td>
                    <td className={`num p-2 text-right ${t.realized ? tone(t.realized) : 'text-white/30'}`}>{t.realized ? inr(t.realized) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'curve' && (
        <div className="h-64 p-3" data-testid="equity-curve">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={lab.curve.map((c) => ({ t: REPLAY.candles[c.i].label, eq: c.eq }))} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="eqfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2dd4a0" stopOpacity={0.35} /><stop offset="100%" stopColor="#2dd4a0" stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="t" tick={{ fill: '#8b95a7', fontSize: 12 }} minTickGap={40} axisLine={false} tickLine={false} />
              <YAxis domain={['auto', 'auto']} tick={{ fill: '#8b95a7', fontSize: 12 }} width={64} tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: '#10151d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 14 }} formatter={(v) => [inr(Number(v)), 'Equity']} />
              <ReferenceLine y={STARTING_CASH} stroke="rgba(255,255,255,0.25)" strokeDasharray="4 4" />
              <Area type="monotone" dataKey="eq" stroke="#2dd4a0" strokeWidth={2} fill="url(#eqfill)" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
