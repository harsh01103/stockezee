import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AreaChart as AreaIcon, BarChart3, BookOpen, CandlestickChart, ChevronDown, Info, LineChart, RotateCcw, X } from 'lucide-react';
import { useDemoLab } from '@/features/demo/useDemoLab';
import { CoachPanel } from '@/features/demo/components/CoachPanel';
import { DaySummary } from '@/features/demo/components/DaySummary';
import type { Underlying } from '@/features/demo/lib/replay';
import { UNDERLYING_LABEL, shortDate } from '@/features/demo/lib/timeline';
import type { OptionKind } from '@/features/demo/lib/blackScholes';
import type { Side } from '@/features/demo/lib/paper';
import { OptionsAcademy } from '@/features/academy/OptionsAcademy';
import { MarketBar } from '@/features/demo/terminal/MarketBar';
import { Watchlist, parseKey } from '@/features/demo/terminal/Watchlist';
import { ProChart, optionCandles, type ChartStyle, type EngineMark, type Indicators } from '@/features/demo/terminal/ProChart';
import { EnginePanel } from '@/features/demo/terminal/EnginePanel';
import { Ticker } from '@/features/demo/terminal/Ticker';
import { ProOptionChain } from '@/features/demo/terminal/ProOptionChain';
import { OrderWindow } from '@/features/demo/terminal/OrderWindow';
import { Dock } from '@/features/demo/terminal/Dock';
import { useOrderManager } from '@/features/demo/terminal/useOrderManager';
import { maxPain, oiLevels } from '@/features/demo/terminal/analytics';

type Tab = 'floor' | 'academy';
const WATCH_KEY = 'studystock.demoLab.watch.v2';
type WatchMap = Partial<Record<Underlying, string[]>>;

/** Five strikes around ATM, calls and puts, from the chain on screen. */
function defaultWatch(strikes: number[], atm: number): string[] {
  const i = strikes.indexOf(atm);
  if (i < 0) return [];
  return strikes.slice(Math.max(0, i - 2), i + 3).flatMap((s) => [`${s}CE`, `${s}PE`]);
}

function loadWatch(): WatchMap {
  try {
    const raw = localStorage.getItem(WATCH_KEY);
    const v = raw ? (JSON.parse(raw) as WatchMap) : null;
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; t: React.ReactNode; title?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-md border border-white/10 p-0.5">
      {options.map((o) => (
        <button key={String(o.v)} type="button" title={o.title} aria-pressed={o.v === value} onClick={() => onChange(o.v)} className={`flex items-center rounded px-2 py-0.5 text-xs font-semibold ${o.v === value ? 'bg-white/15 text-white' : 'text-white/45 hover:text-white'}`}>{o.t}</button>
      ))}
    </div>
  );
}

export function DemoLabPage() {
  const lab = useDemoLab();
  const om = useOrderManager(lab);
  const [tab, setTab] = useState<Tab>('floor');
  const [side, setSide] = useState<Side>('BUY');
  const [chartKey, setChartKey] = useState<string | null>(null);
  const [style, setStyle] = useState<ChartStyle>('candles');
  const [ind, setInd] = useState<Indicators>({ ema9: true, ema21: false, bb: false, patterns: true, levels: true });
  const [indOpen, setIndOpen] = useState(false);
  const [watchMap, setWatchMap] = useState<WatchMap>(loadWatch);
  const watchList = watchMap[lab.underlying];
  const watch = useMemo(() => watchList ?? [], [watchList]);
  const setWatch = useCallback((w: string[]) => setWatchMap((m) => ({ ...m, [lab.underlying]: w })), [lab.underlying]);
  const chainStrikes = useMemo(() => lab.chain.map((r) => r.strike), [lab.chain]);
  useEffect(() => {
    if (lab.ready && watchList == null && chainStrikes.length) setWatchMap((m) => ({ ...m, [lab.underlying]: defaultWatch(chainStrikes, lab.atm) }));
  }, [lab.ready, watchList, chainStrikes, lab.atm, lab.underlying]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [summaryDismissed, setSummaryDismissed] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(true);
  const ticketRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(WATCH_KEY, JSON.stringify(watchMap));
    } catch {
      /* ignore */
    }
  }, [watchMap]);

  // A chart opened on a contract belongs to one index; switching index goes back to the index chart.
  const [chartFor, setChartFor] = useState(lab.underlying);
  if (chartFor !== lab.underlying) {
    setChartFor(lab.underlying);
    setChartKey(null);
  }

  const trade = useCallback((strike: number, kind: OptionKind, s: Side) => {
    lab.select(strike, kind);
    setSide(s);
    ticketRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [lab]);

  const fullReset = useCallback(() => {
    lab.reset();
    om.clear();
    setSelectedIdx(null);
  }, [lab, om]);

  // Keyboard: Space play/pause, ←/→ step, B/S buy/sell the selected contract.
  useEffect(() => {
    if (tab !== 'floor') return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.tagName === 'BUTTON')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        lab.setPlaying(!lab.playing);
      } else if (e.code === 'ArrowRight') lab.step(1);
      else if (e.code === 'ArrowLeft') lab.step(-1);
      else if ((e.key === 'b' || e.key === 'B') && lab.selected) trade(lab.selected.strike, lab.selected.kind, 'BUY');
      else if ((e.key === 's' || e.key === 'S') && lab.selected) trade(lab.selected.strike, lab.selected.kind, 'SELL');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, lab, trade]);

  useEffect(() => {
    if (!lab.atDayEnd) setSummaryDismissed(false);
  }, [lab.atDayEnd]);

  const chartContract = chartKey ? parseKey(chartKey) : null;
  const chartCandles = useMemo(() => {
    if (!chartKey) return lab.candles;
    const c = parseKey(chartKey);
    return optionCandles(lab.idx, c.strike, c.kind, lab.tf, lab.underlying);
  }, [chartKey, lab.idx, lab.tf, lab.candles, lab.underlying]);
  const chartPositionKey = chartContract ? lab.contractKey(chartContract.strike, chartContract.kind) : null;

  // Engine fills on the visible chart (timestamps are the end of the fill minute).
  const book = lab.engineBook;
  const firstShown = chartCandles[0]?.i ?? lab.idx;
  const engineMarks = useMemo<EngineMark[]>(() => {
    if (!book) return [];
    const t = lab.timeline;
    const from = t.timeAt(firstShown);
    const out: EngineMark[] = [];
    for (const tr of book.trades) {
      if (tr.underlying !== lab.underlying) continue;
      if (chartContract && (tr.strike !== chartContract.strike || tr.option_type !== chartContract.kind)) continue;
      for (const [type, ts] of [['entry', tr.entry_ts], ['exit', tr.exit_ts]] as const) {
        if (ts - 1 < from || ts - 1 > lab.nowMs + 59_000) continue;
        const at = t.indexAtOrBefore(ts - 1);
        if (at < 0 || at > lab.idx) continue;
        out.push({ at, type, win: tr.net_pnl > 0, text: type === 'entry' ? `Engine ${tr.side === 'BUY' ? 'B' : 'S'} ${chartContract ? tr.entry_price.toFixed(1) : `${tr.strike}${tr.option_type}`}` : `Engine exit ${tr.net_pnl >= 0 ? '+' : '−'}₹${Math.abs(Math.round(tr.net_pnl))}` });
      }
    }
    return out;
  }, [book, lab.timeline, lab.underlying, lab.idx, lab.nowMs, firstShown, chartContract]);
  const chartTrades = useMemo(
    () => lab.account.trades.filter((t) => (chartPositionKey ? t.key === chartPositionKey : (t.underlying ?? 'NIFTY') === lab.underlying)),
    [lab.account.trades, chartPositionKey, lab.underlying],
  );

  const priceLines = useMemo(() => {
    const out: { price: number; color: string; title: string; dashed?: boolean }[] = [];
    if (chartContract) {
      const pos = lab.account.positions[chartPositionKey!];
      if (pos) out.push({ price: pos.avgPrice, color: '#60a5fa', title: `AVG ${pos.qty > 0 ? '+' : ''}${pos.qty}` });
      for (const o of om.pending.filter((p) => p.strike === chartContract.strike && p.kind === chartContract.kind && (p.underlying ?? 'NIFTY') === lab.underlying)) {
        if (o.type === 'LIMIT') out.push({ price: o.price!, color: o.tag === 'target' ? '#26d29a' : '#f5b84b', title: o.tag === 'target' ? 'TARGET' : `LMT ${o.side[0]}`, dashed: true });
        else out.push({ price: o.trigger!, color: '#f4617f', title: o.tag === 'stoploss' ? 'STOP' : `SL ${o.side[0]}`, dashed: true });
      }
    } else if (ind.levels && lab.chain.length) {
      const lv = oiLevels(lab.chain, lab.spot);
      if (lv.resistance) out.push({ price: lv.resistance, color: 'rgba(244,97,127,0.8)', title: 'Call OI wall', dashed: true });
      if (lv.support) out.push({ price: lv.support, color: 'rgba(38,210,154,0.8)', title: 'Put OI wall', dashed: true });
      out.push({ price: maxPain(lab.chain).strike, color: 'rgba(232,121,249,0.7)', title: 'Max pain', dashed: true });
    }
    return out;
  }, [chartContract, chartPositionKey, lab.account.positions, lab.chain, lab.spot, lab.underlying, om.pending, ind.levels]);

  const selectedCandle = useMemo(() => (selectedIdx == null ? null : (lab.candles.find((c) => c.i === selectedIdx) ?? null)), [selectedIdx, lab.candles]);
  // Academy lessons point at minutes of the bundled 23 Jun 2026 day.
  const jumpTo = (i: number) => {
    lab.seekPreviewMinute(i);
    lab.setTf(5);
    setChartKey(null);
    setTab('floor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const first = lab.days[0];
  const lastDay = lab.days[lab.days.length - 1];
  const indexLabel = UNDERLYING_LABEL[lab.underlying];
  const tabBtn = (id: Tab, label: string, Icon: typeof LineChart) => (
    <button type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} data-testid={`tab-${id}`}
      className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-[0.8125rem] font-semibold transition-colors ${tab === id ? 'bg-white/10 text-white' : 'text-white/50 hover:text-white'}`}>
      <Icon className="h-4 w-4" /> {label}
    </button>
  );
  const sel = lab.selected;

  return (
    <div className="mx-auto w-full max-w-[1720px] px-3 pb-16 pt-4 sm:px-4" data-testid="demo-lab">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">Demo Lab</h1>
          <span className="chip !border-emerald-400/30 !bg-emerald-400/10 !py-0.5 !text-xs !text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Paper trading · virtual ₹5,00,000 · no broker login</span>
          <span className="hidden text-xs text-white/40 md:inline">{lab.days.length} recorded days · {first ? shortDate(first.date) : ''} – {lastDay ? shortDate(lastDay.date) : ''}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Demo sections" className="flex rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
            {tabBtn('floor', 'Trading terminal', LineChart)}
            {tabBtn('academy', 'Options Academy', BookOpen)}
          </div>
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={fullReset} aria-label="Reset session"><RotateCcw className="h-3.5 w-3.5" /> Reset</button>
        </div>
      </header>

      {!lab.introSeen && tab === 'floor' && (
        <section className="term-panel relative mb-3 overflow-hidden p-4" data-testid="intro" aria-label="How the demo works">
          <div className="pointer-events-none absolute -right-20 -top-20 h-60 w-60 rounded-full bg-emerald-500/10 blur-3xl" />
          <button type="button" aria-label="Dismiss intro" onClick={lab.dismissIntro} className="absolute right-3 top-3 rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
          <h2 className="text-base font-bold text-white">Trade {lab.days.length} recorded market days, minute by minute.</h2>
          <p className="mt-1 text-[0.8125rem] text-white/60">Real NIFTY and BANKNIFTY index and option prices from {first ? shortDate(first.date) : ''} to {lastDay ? shortDate(lastDay.date) : ''}, replayed one day after another. Your account carries over each night, expiring contracts settle at intrinsic value, and the engine's own simulated trades play alongside you.</p>
          <ol className="mt-3 grid gap-3 text-[0.8125rem] text-white/65 md:grid-cols-4">
            {[['1', 'Press Play', 'The recorded sessions stream at up to 60× speed, straight through the nights. Space pauses, arrows step.'], ['2', 'Pick a contract', 'Hover any price in the chain or watchlist and press B or S.'], ['3', 'Choose the order', 'Market, limit, SL or SL-M, with an optional stop-loss & target bracket.'], ['4', 'Manage it', 'Watch live P&L, payoff and Greeks in the dock. Exit or protect anytime.']].map(([n, t, d]) => (
              <li key={n} className="flex gap-2.5"><span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-xs font-bold text-emerald-300">{n}</span><span><b className="block text-white">{t}</b>{d}</span></li>
            ))}
          </ol>
          <div className="mt-3 flex gap-2"><button type="button" className="btn-primary !py-1.5 text-sm" onClick={() => { lab.dismissIntro(); lab.setPlaying(true); }}>Start the session</button><button type="button" className="btn-ghost !py-1.5 text-sm" onClick={() => { lab.dismissIntro(); setTab('academy'); }}>Learn first</button></div>
        </section>
      )}

      {tab === 'floor' ? (
        <div className="space-y-3">
          <Ticker lab={lab} />
          <MarketBar lab={lab} />
          {lab.loadError && <p className="term-panel border-rose-400/30 p-3 text-sm text-rose-200" role="alert">Could not load the recorded days ({lab.loadError}). Showing the bundled preview day only.</p>}
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_330px] xl:grid-cols-[250px_minmax(0,1fr)_340px]">
            <div className="order-3 h-[420px] lg:col-span-2 xl:order-1 xl:col-span-1 xl:sticky xl:top-20 xl:h-[calc(100vh-6rem)]">
              <Watchlist lab={lab} keys={watch} onRemove={(k) => setWatch(watch.filter((x) => x !== k))} onAdd={(k) => !watch.includes(k) && setWatch([...watch, k])} onTrade={trade} chartKey={chartKey} onChart={setChartKey} />
            </div>

            <div className="order-1 min-w-0 space-y-3 xl:order-2">
              <div className="term-panel overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-3 py-2">
                  <Seg<string> label="Chart symbol" value={chartKey ?? 'INDEX'} onChange={(v) => setChartKey(v === 'INDEX' ? null : v)}
                    options={[{ v: 'INDEX', t: indexLabel }, ...(sel ? [{ v: `${sel.strike}${sel.kind}`, t: `${sel.strike} ${sel.kind}` }] : []), ...(chartKey && (!sel || chartKey !== `${sel.strike}${sel.kind}`) ? [{ v: chartKey, t: chartKey.replace(/(CE|PE)$/, ' $1') }] : [])]} />
                  <Seg<number> label="Candle size" value={lab.tf} onChange={(v) => lab.setTf(v as 1 | 5 | 15)} options={[{ v: 1, t: '1m' }, { v: 5, t: '5m' }, { v: 15, t: '15m' }]} />
                  <Seg<ChartStyle> label="Chart style" value={style} onChange={setStyle} options={[{ v: 'candles', t: <CandlestickChart className="h-3.5 w-3.5" />, title: 'Candles' }, { v: 'line', t: <LineChart className="h-3.5 w-3.5" />, title: 'Line' }, { v: 'area', t: <AreaIcon className="h-3.5 w-3.5" />, title: 'Area' }]} />
                  <div className="relative">
                    <button type="button" onClick={() => setIndOpen(!indOpen)} aria-expanded={indOpen} className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs font-semibold text-white/70 hover:text-white"><BarChart3 className="h-3.5 w-3.5" /> Indicators <ChevronDown className="h-3 w-3" /></button>
                    {indOpen && (
                      <div className="absolute left-0 top-full z-30 mt-1 w-52 rounded-lg border border-white/10 bg-[#121821] p-1.5 shadow-2xl">
                        {([['ema9', 'EMA 9'], ['ema21', 'EMA 21'], ['bb', 'Bollinger Bands (20, 2)'], ['patterns', 'Candle patterns'], ['levels', 'OI walls & max pain']] as const).map(([k, t]) => (
                          <label key={k} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-white/75 hover:bg-white/[0.06]">
                            <input type="checkbox" checked={ind[k]} onChange={() => setInd({ ...ind, [k]: !ind[k] })} className="accent-emerald-400" /> {t}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  <button type="button" aria-label="About this data" aria-expanded={aboutOpen} onClick={() => setAboutOpen(!aboutOpen)} className="ml-auto rounded-md p-1.5 text-white/45 hover:bg-white/10 hover:text-white"><Info className="h-4 w-4" /></button>
                </div>
                {aboutOpen && <p className="border-b border-white/[0.06] bg-sky-400/[0.06] px-4 py-2.5 text-xs leading-relaxed text-sky-100/90">{lab.timeline.manifest.source} {lab.days.length} trading days; days with only a partial recording are marked in the calendar. Minutes with no index tick carry the previous price. Engine markers (purple) are simulated backtest fills. Replays are educational and not investment advice; past prices do not predict future prices.</p>}
                <div className="relative h-[420px] sm:h-[480px]" onClick={() => setIndOpen(false)}>
                  {!lab.ready && !lab.loadError && <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0b0f15]/70 text-sm text-white/60" data-testid="loading-day">Loading {lab.dateLabel}…</div>}
                  <ProChart candles={chartCandles} symbol={chartContract ? `${lab.underlying} ${chartContract.strike} ${chartContract.kind}` : indexLabel} isIndex={!chartContract} patterns={lab.patterns} trades={chartTrades} dayBreaks={chartContract ? undefined : lab.dayBreaks} engine={engineMarks}
                    style={style} ind={ind} tf={lab.tf} priceLines={priceLines} onSelectCandle={(i) => { if (!chartContract) { setSelectedIdx(i); lab.setFlag('clickedCandle'); } }} />
                </div>
              </div>
              <EnginePanel lab={lab} />
              <div className="term-panel overflow-hidden">
                <ProOptionChain lab={lab} onTrade={trade} watch={new Set(watch)} onToggleWatch={(k) => setWatch(watch.includes(k) ? watch.filter((x) => x !== k) : [...watch, k])} />
              </div>
            </div>

            <aside className="order-2 min-w-0 space-y-3 xl:order-3 lg:sticky lg:top-20 lg:h-fit" ref={ticketRef}>
              <OrderWindow lab={lab} om={om} side={side} setSide={setSide} />
              <div>
                <button type="button" onClick={() => setCoachOpen(!coachOpen)} className="mb-2 flex w-full items-center justify-between text-xs font-semibold uppercase tracking-[0.12em] text-white/40 hover:text-white" aria-expanded={coachOpen}>Coach & missions <ChevronDown className={`h-3.5 w-3.5 transition-transform ${coachOpen ? 'rotate-180' : ''}`} /></button>
                {coachOpen && <CoachPanel lab={lab} selectedCandle={selectedCandle} />}
              </div>
            </aside>
          </div>
          <Dock lab={lab} om={om} />
        </div>
      ) : (
        <OptionsAcademy lab={lab} jumpTo={jumpTo} onOpenTerminal={() => { setTab('floor'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
      )}

      {lab.notice && (
        <div role="status" className={`fixed bottom-5 right-5 z-[90] flex max-w-sm items-start gap-2.5 rounded-lg border px-4 py-3 text-sm font-medium shadow-2xl backdrop-blur ${lab.notice.kind === 'ok' ? 'border-emerald-400/40 bg-[#062018]/95 text-emerald-50' : 'border-rose-400/40 bg-[#24070e]/95 text-rose-50'}`} data-testid="toast">
          <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${lab.notice.kind === 'ok' ? 'bg-emerald-400' : 'bg-rose-400'}`} />
          <span><span className="block text-caption font-bold uppercase tracking-wider opacity-60">{lab.notice.kind === 'ok' ? 'Order update' : 'Order rejected'}</span>{lab.notice.text}</span>
        </div>
      )}
      {lab.ready && lab.atDayEnd && !lab.playing && !lab.overnight && !summaryDismissed && tab === 'floor' && <DaySummary lab={{ ...lab, reset: fullReset }} onClose={() => setSummaryDismissed(true)} onAcademy={() => { setSummaryDismissed(true); setTab('academy'); }} />}
    </div>
  );
}
