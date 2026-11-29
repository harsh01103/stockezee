import { useMemo } from 'react';
import type { DemoLab } from '../useDemoLab';
import type { ChainLeg } from '../lib/replay';

const fmt = (n: number | null | undefined, d = 2) => (n == null ? '–' : n.toFixed(d));
const compact = (n: number) => (n >= 1e7 ? `${(n / 1e7).toFixed(1)}Cr` : n >= 1e5 ? `${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}K` : String(n));

function LegCells({ leg, side, active, onPick, maxOi }: { leg: ChainLeg; side: 'CE' | 'PE'; active: boolean; onPick: () => void; maxOi: number }) {
  const ltpCell = (
    <button
      type="button"
      onClick={onPick}
      disabled={leg.ltp == null}
      aria-label={`Select ${side} at ${leg.ltp ?? 'no price'}`}
      className={`num w-full rounded-md px-2 py-1 text-right font-semibold transition-colors ${active ? 'bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/60' : 'text-white hover:bg-white/10'} disabled:text-white/25`}
    >
      {fmt(leg.ltp)}
    </button>
  );
  const oi = (
    <div className="relative px-2 text-right text-white/50">
      <div className={`absolute inset-y-1 ${side === 'CE' ? 'right-0' : 'left-0'} rounded-sm ${side === 'CE' ? 'bg-emerald-400/10' : 'bg-rose-400/10'}`} style={{ width: `${Math.min(100, (leg.oi / maxOi) * 100)}%` }} />
      <span className="relative num">{compact(leg.oi)}</span>
    </div>
  );
  const iv = <div className="px-2 text-right text-white/50 num">{leg.iv != null ? `${(leg.iv * 100).toFixed(1)}` : '–'}</div>;
  const delta = <div className="px-2 text-right text-white/50 num">{fmt(leg.greeks?.delta)}</div>;
  return side === 'CE' ? (
    <>
      {oi}
      {iv}
      {delta}
      {ltpCell}
    </>
  ) : (
    <>
      {ltpCell}
      {delta}
      {iv}
      {oi}
    </>
  );
}

export function OptionChain({ lab }: { lab: DemoLab }) {
  const rows = useMemo(() => {
    const atmIdx = lab.chain.findIndex((r) => r.isAtm);
    return lab.chain.slice(Math.max(0, atmIdx - 7), atmIdx + 8);
  }, [lab.chain]);
  const maxOi = useMemo(() => Math.max(1, ...rows.flatMap((r) => [r.ce.oi, r.pe.oi])), [rows]);
  const head = 'px-2 text-right text-caption font-semibold uppercase tracking-wider text-white/40';

  return (
    <div className="overflow-x-auto" data-testid="option-chain">
      <div className="min-w-[640px] text-xs">
        <div className="grid grid-cols-[1fr_0.8fr_0.8fr_1.1fr_84px_1.1fr_0.8fr_0.8fr_1fr] border-b border-white/[0.06] py-2">
          <div className={head}>CE OI</div><div className={head}>IV%</div><div className={head}>Δ</div><div className={`${head} text-sky-300`}>CE LTP</div>
          <div className="text-center text-caption font-semibold uppercase tracking-wider text-white/60">Strike</div>
          <div className={`${head} text-sky-300`}>PE LTP</div><div className={head}>Δ</div><div className={head}>IV%</div><div className={head}>PE OI</div>
        </div>
        {rows.map((r) => {
          const ceItm = r.strike < lab.spot;
          const peItm = r.strike > lab.spot;
          const ceActive = lab.selected?.strike === r.strike && lab.selected.kind === 'CE';
          const peActive = lab.selected?.strike === r.strike && lab.selected.kind === 'PE';
          return (
            <div key={r.strike} className={`grid grid-cols-[1fr_0.8fr_0.8fr_1.1fr_84px_1.1fr_0.8fr_0.8fr_1fr] items-center border-b border-white/[0.03] py-1 ${r.isAtm ? 'bg-amber-400/[0.06]' : ''}`}>
              <div className={`contents ${ceItm ? '[&>*]:bg-emerald-400/[0.035]' : ''}`}>
                <LegCells leg={r.ce} side="CE" active={ceActive} onPick={() => lab.select(r.strike, 'CE')} maxOi={maxOi} />
              </div>
              <div className={`num text-center font-bold ${r.isAtm ? 'text-amber-300' : 'text-white/85'}`}>
                {r.strike}
                {r.isAtm && <div className="text-micro font-semibold tracking-widest text-amber-300/80">ATM</div>}
              </div>
              <div className={`contents ${peItm ? '[&>*]:bg-rose-400/[0.035]' : ''}`}>
                <LegCells leg={r.pe} side="PE" active={peActive} onPick={() => lab.select(r.strike, 'PE')} maxOi={maxOi} />
              </div>
            </div>
          );
        })}
        <p className="px-2 pt-2 text-xs text-white/40">Shaded cells are in-the-money. Prices are the recorded last-traded prices at {lab.time} IST. Click any price to load it into the order ticket.</p>
      </div>
    </div>
  );
}
