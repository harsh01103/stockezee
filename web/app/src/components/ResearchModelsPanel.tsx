import { IntradayStockSearch } from './IntradayStockSearch';
import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  Activity, ArrowDownRight, ArrowUpRight, BarChart3, BookOpen,
  ChevronDown, ChevronUp, Clock, Loader2, Newspaper, Play,
  RefreshCw, ShieldAlert, TrendingUp, Zap
} from 'lucide-react';
import { useAuth } from '@/context/AuthProvider';

interface NewsItem {
  title: string;
  link?: string;
  date?: string;
  publisher?: string;
  driver?: string;
  impact?: string;
  rationale?: string;
}

export interface ResearchModelPick {
  rank?: number;
  ticker: string;
  symbol: string;
  name: string;
  venue: string;
  sector?: string;
  side?: 'LONG' | 'SHORT';
  direction?: 'LONG' | 'SHORT';
  action: 'BUY' | 'SELL';
  compositeScore?: number;
  score?: number;
  murphyScore?: number;
  grahamScore?: number;
  newsScore?: number;
  setupType?: string;
  horizon?: string;
  earningsWarning?: string | null;
  lastClose?: number;
  livePrice?: number;
  price?: number;
  quoteStatus?: string;
  dataAsOf?: string;
  entryTrigger: number;
  entryMax: number;
  stopLoss: number;
  stopPct?: number;
  target1: number;
  target1Pct?: number;
  target2: number;
  target2Pct?: number;
  riskPerShare: number;
  riskReward: number;
  riskRewardT2?: number;
  suggestedQty: number;
  capitalRequired: number;
  maxRiskRs: number;
  estimatedChargesRs?: number;
  netProfitAtT1Rs?: number;
  netProfitAtT2Rs?: number;
  executionRules?: {
    confirmWindow: string;
    maxSlippagePct: number;
    trailRule: string;
    mandatoryExit: string;
  };
  atr20?: number;
  atr14?: number;
  invalidation: string;
  evidence?: string[];
  murphy?: {
    direction: string;
    adx14?: number | null;
    rsi14: number;
    relVol: number;
    rs66: number | null;
    macdHistogram?: number | null;
    cmf20?: number | null;
    obvRising?: boolean;
    patterns?: string[];
    checklist?: { rule: string; passed: boolean }[];
    checklistPassed?: number;
    support: number;
    resistance: number;
    stance: string;
  } | null;
  graham?: {
    fundamentalScore: number | null;
    grahamReference: number | null;
    marginOfSafetyPct: number | null;
    peTimesPb?: number | null;
    checklist?: { rule: string; passed: boolean }[];
    checklistPassed?: number;
    normalizedEps: number | null;
    bookValue: number | null;
    cashConversion: number | null;
    roePct: number | null;
    peRatio: number | null;
    priceToBook?: number | null;
    debtToEquity: number | null;
    currentRatio: number | null;
  } | null;
  news?: {
    newsScore: number;
    netNewsImpact: string;
    summaryText: string;
    companyNews: NewsItem[];
    industryNews: NewsItem[];
    crossIndustryNews: NewsItem[];
  } | null;
}

interface PreMarketReport {
  forDate: string;
  generatedAt: string;
  capitalBasis: number;
  marketRegime?: { state: string; benchmarkClose: number | null; sma20: number | null; sma50: number | null; rsi14: number | null; summary: string };
  methodology: string[];
  candidatesEvaluated: number;
  bullish?: ResearchModelPick[];
  bearish?: ResearchModelPick[];
  picks: ResearchModelPick[];
}

interface DynamicLiveResponse {
  running: boolean;
  phase: string | null;
  day: string | null;
  completedAt: string | null;
  intradayMode: string | null;
  refreshIntervalSec: number;
  picks: ResearchModelPick[];
  acceptingOrders: boolean;
  nextScanAt: number | null;
  dataAsOf: string | null;
  total: number;
  analyzed: number;
  error?: string | null;
}

interface BacktestResult {
  modelName?: string;
  zeroLookahead?: boolean;
  initialCapital: number;
  finalEquity: number;
  startDate: string;
  endDate: string;
  tradingDays: number;
  universeCount: number;
  totalReturnPct: number;
  cagrPct: number;
  benchmarkTotalReturnPct?: number | null;
  benchmarkCagrPct?: number | null;
  alphaCagrPct?: number | null;
  maxDrawdownPct: number;
  totalTrades: number;
  openAtEnd: number;
  winRatePct: number;
  profitFactor: number;
  yearlyReturns?: { year: string; equity: number; returnPct: number }[];
  monthsTested: number;
  monthsPositive: number;
  monthsAbove3Pct: number;
  monthlyReturns: { month: string; equity: number; returnPct: number }[];
}

const inr = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const shortInr = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : `₹${Math.round(n).toLocaleString('en-IN')}`;

function PickDetailCard({
  pick,
  sourceTag,
  forDate,
  onInspectBrief,
  onArmed,
  canExecute = true,
}: {
  pick: ResearchModelPick;
  sourceTag: 'PRE_MARKET' | 'DYNAMIC_LIVE';
  forDate?: string;
  onInspectBrief?: (ticker: string) => void;
  onArmed: (msg: string, isErr?: boolean) => void;
  canExecute?: boolean;
}) {
  const { isOwner, requestOwnerLogin } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const isShort = pick.action === 'SELL';
  const refPrice = pick.livePrice ?? pick.lastClose ?? pick.price ?? pick.entryTrigger;

  const armTrigger = async () => {
    if (!isOwner) return requestOwnerLogin();
    if (!canExecute) return;
    setBusy(true);
    try {
      await axios.post('/api/equity-terminal/arm', {
        ticker: pick.ticker,
        symbol: pick.symbol,
        name: pick.name,
        action: pick.action,
        qty: pick.suggestedQty,
        entryTrigger: pick.entryTrigger,
        entryMax: pick.entryMax,
        stopLoss: pick.stopLoss,
        target1: pick.target1,
        target2: pick.target2,
        source: sourceTag,
        signalAsOf: pick.dataAsOf,
        forDate
      });
      onArmed(`Armed ${pick.action} ${pick.symbol} (${pick.suggestedQty} qty @ ₹${pick.entryTrigger}) in Stock Terminal`);
    } catch (err: any) {
      onArmed(err.response?.data?.error || err.message || 'Arm failed', true);
    } finally {
      setBusy(false);
    }
  };

  const openInTerminal = (openOrderModal: boolean) => {
    sessionStorage.setItem('equity_terminal_draft', JSON.stringify({
      ticker: pick.ticker,
      symbol: pick.symbol,
      name: pick.name,
      action: pick.action,
      orderType: 'MARKET_NOW',
      qty: pick.suggestedQty,
      price: refPrice,
      entryMax: pick.entryMax,
      stopLoss: pick.stopLoss,
      target1: pick.target1,
      target2: pick.target2,
      source: sourceTag,
      signalAsOf: pick.dataAsOf,
      openOrderModal,
      tab: openOrderModal ? 'terminal' : 'chart'
    }));
    window.location.hash = '#/equity-terminal';
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0a0a0a] p-4 transition-colors hover:border-slate-700">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {pick.rank != null && (
              <span className="rounded bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-300">#{pick.rank}</span>
            )}
            <span className="text-base font-bold text-white">{pick.symbol}</span>
            <span className="rounded bg-slate-900 border border-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">{pick.venue}</span>
            {pick.sector && <span className="text-xs text-slate-400">{pick.sector}</span>}
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${isShort ? 'bg-red-500/15 text-red-300 border border-red-500/30' : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'}`}>
              {isShort ? <ArrowDownRight className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
              {pick.action}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {pick.name} · <span className="text-cyan-300">{pick.setupType || (isShort ? 'Momentum Breakdown' : 'Momentum Breakout')}</span>
            {pick.earningsWarning && <span className="ml-2 text-amber-400">· {pick.earningsWarning}</span>}
          </div>
        </div>

        <div className="flex items-center gap-4 text-right">
          {pick.compositeScore != null ? (
            <div>
              <div className="text-xs text-slate-500 uppercase">Composite</div>
              <div className="text-xl font-black text-emerald-400">{pick.compositeScore}</div>
              <div className="text-[11px] text-slate-400">
                M:{pick.murphyScore ?? '—'} · G:{pick.grahamScore ?? '—'} · N:{pick.newsScore ?? '—'}
              </div>
            </div>
          ) : (
            <div>
              <div className="text-xs text-slate-500 uppercase">Intraday Score</div>
              <div className={`text-xl font-black ${isShort ? 'text-red-400' : 'text-emerald-400'}`}>
                {pick.score != null ? `${pick.score > 0 ? '+' : ''}${pick.score}` : '—'}
              </div>
              <div className="text-[11px] text-slate-400">{pick.quoteStatus || 'Live Scan'}</div>
            </div>
          )}
        </div>
      </div>

      {/* Institutional Trade Plan Metrics Grid */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <div className="rounded-lg border border-slate-800/80 bg-slate-900/50 p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">Last / Live</div>
          <div className="text-sm font-bold text-white">{inr(refPrice)}</div>
        </div>
        <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-2.5">
          <div className="text-[10px] text-cyan-400 uppercase">Entry Zone</div>
          <div className="text-sm font-bold text-cyan-300">₹{pick.entryTrigger}</div>
          <div className="text-[10px] text-slate-400">Max ₹{pick.entryMax}</div>
        </div>
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-2.5">
          <div className="text-[10px] text-red-400 uppercase">Stop Loss</div>
          <div className="text-sm font-bold text-red-300">₹{pick.stopLoss}</div>
          <div className="text-[10px] text-slate-400">{pick.stopPct != null ? `-${pick.stopPct}% · ` : ''}ATR ₹{pick.atr14 ?? pick.atr20}</div>
        </div>
        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2.5">
          <div className="text-[10px] text-emerald-400 uppercase">Target 1 (1:{pick.riskReward})</div>
          <div className="text-sm font-bold text-emerald-300">₹{pick.target1}</div>
          <div className="text-[10px] text-slate-400">{pick.target1Pct != null ? `+${pick.target1Pct}%` : 'Trail BE here'}{pick.netProfitAtT1Rs != null ? ` · Net ${shortInr(pick.netProfitAtT1Rs)}` : ''}</div>
        </div>
        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2.5">
          <div className="text-[10px] text-emerald-400 uppercase">Target 2 (1:{pick.riskRewardT2 ?? 2.6})</div>
          <div className="text-sm font-bold text-emerald-300">₹{pick.target2}</div>
          <div className="text-[10px] text-slate-400">{pick.target2Pct != null ? `+${pick.target2Pct}%` : `R:R 1:${pick.riskReward}`}{pick.netProfitAtT2Rs != null ? ` · Net ${shortInr(pick.netProfitAtT2Rs)}` : ''}</div>
        </div>
        <div className="rounded-lg border border-slate-800/80 bg-slate-900/50 p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">Qty (₹5L Cap)</div>
          <div className="text-sm font-bold text-white">{pick.suggestedQty} sh</div>
          <div className="text-[10px] text-slate-400">{shortInr(pick.capitalRequired)}</div>
        </div>
        <div className="rounded-lg border border-slate-800/80 bg-slate-900/50 p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">Max Risk & Fees</div>
          <div className="text-sm font-bold text-amber-300">{shortInr(pick.maxRiskRs)}</div>
          <div className="text-[10px] text-slate-400">₹{pick.riskPerShare}/sh{pick.estimatedChargesRs != null ? ` · Fee ₹${pick.estimatedChargesRs}` : ''}</div>
        </div>
      </div>

      {pick.executionRules && (
        <div className="mt-2 rounded-lg border border-slate-800/70 bg-slate-900/30 px-3 py-1.5 text-[11px] text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
          <span><strong className="text-slate-300">{sourceTag === 'DYNAMIC_LIVE' ? 'Confirmation' : 'ORB/VWAP'}:</strong> {pick.executionRules.confirmWindow}</span>
          <span><strong className="text-slate-300">Trail:</strong> {pick.executionRules.trailRule}</span>
          <span><strong className="text-slate-300">Exit:</strong> {pick.executionRules.mandatoryExit}</span>
        </div>
      )}

      {/* Action Buttons Row */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2">
          {canExecute && (
            <>
              <button
                disabled={busy}
                onClick={armTrigger}
                className="rounded-lg bg-amber-500/15 border border-amber-500/30 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
              >
                {busy ? 'Arming…' : 'Arm Auto-Trigger in Terminal'}
              </button>
              <button
                onClick={() => isOwner ? openInTerminal(true) : requestOwnerLogin()}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold text-white ${isShort ? 'bg-red-600 hover:bg-red-500' : 'bg-emerald-600 hover:bg-emerald-500'}`}
              >
                {pick.action} in Stock Terminal
              </button>
            </>
          )}
          <button
            onClick={() => openInTerminal(false)}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
          >
            Terminal Chart
          </button>
          {onInspectBrief && (
            <button
              onClick={() => onInspectBrief(pick.ticker)}
              className="rounded-lg border border-cyan-800/60 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-950/40"
            >
              Deep Brief
            </button>
          )}
        </div>

        <button
          onClick={() => setExpanded(v => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-white"
        >
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          {sourceTag === 'DYNAMIC_LIVE' ? (expanded ? 'Hide candle analysis' : 'Show candle analysis') : expanded ? 'Hide Murphy / Graham / News' : 'Murphy · Graham · 3-Tier News'}
        </button>
      </div>

      {expanded && sourceTag === 'DYNAMIC_LIVE' && <ul className="mt-3 space-y-1 text-sm text-slate-300">
        {pick.evidence?.map(line => <li key={line}>{line}</li>)}
      </ul>}
      {expanded && sourceTag === 'PRE_MARKET' && (
        <div className="mt-3 grid gap-3 border-t border-slate-800 pt-3 md:grid-cols-3 text-xs">
          {/* Murphy */}
          <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3 space-y-2">
            <div className="flex items-center justify-between font-bold text-cyan-300">
              <span className="flex items-center gap-1"><TrendingUp className="h-3.5 w-3.5" /> Murphy Technicals</span>
              <span>{pick.murphy?.checklistPassed ?? 0}/8</span>
            </div>
            <div className="text-slate-400">
              {pick.murphy?.direction} · ADX {pick.murphy?.adx14 ?? '—'} · RSI {pick.murphy?.rsi14 ?? '—'} · RelVol {pick.murphy?.relVol ?? '—'}x · RS66 {pick.murphy?.rs66 ?? '—'}
            </div>
            {pick.murphy?.patterns && pick.murphy.patterns.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {pick.murphy.patterns.map(p => (
                  <span key={p} className="rounded bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-200">{p}</span>
                ))}
              </div>
            )}
            <ul className="space-y-1">
              {(pick.murphy?.checklist ?? []).map(item => (
                <li key={item.rule} className={item.passed ? 'text-emerald-300' : 'text-slate-500'}>
                  {item.passed ? '✓' : '·'} {item.rule}
                </li>
              ))}
            </ul>
          </div>

          {/* Graham */}
          <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3 space-y-2">
            <div className="flex items-center justify-between font-bold text-violet-300">
              <span className="flex items-center gap-1"><BookOpen className="h-3.5 w-3.5" /> Graham Value</span>
              <span>{pick.graham?.checklistPassed ?? 0}/7</span>
            </div>
            <div className="text-slate-400">
              Intrinsic {inr(pick.graham?.grahamReference)} · MoS {pick.graham?.marginOfSafetyPct != null ? `${pick.graham.marginOfSafetyPct}%` : '—'} · P/E×P/B {pick.graham?.peTimesPb ?? '—'}
            </div>
            <ul className="space-y-1">
              {(pick.graham?.checklist ?? []).map(item => (
                <li key={item.rule} className={item.passed ? 'text-emerald-300' : 'text-slate-500'}>
                  {item.passed ? '✓' : '·'} {item.rule}
                </li>
              ))}
            </ul>
          </div>

          {/* News + Invalidation */}
          <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3 space-y-2">
            <div className="flex items-center justify-between font-bold text-amber-300">
              <span className="flex items-center gap-1"><Newspaper className="h-3.5 w-3.5" /> 3-Tier & Macro News</span>
              <span>{pick.news?.netNewsImpact || 'N/A'}</span>
            </div>
            <p className="text-slate-300">{pick.invalidation}</p>
            {pick.evidence && pick.evidence.length > 0 && (
              <p className="text-slate-400">{pick.evidence.join(' · ')}</p>
            )}
            {pick.news && (
              <div className="space-y-1.5">
                {[...(pick.news.companyNews ?? []).slice(0, 2), ...(pick.news.industryNews ?? []).slice(0, 1)].map((n, i) => (
                  <div key={i} className="text-[11px] text-slate-300">
                    {n.link ? (
                      <a href={n.link} target="_blank" rel="noreferrer" className="text-cyan-300 hover:underline">{n.title}</a>
                    ) : n.title}
                  </div>
                ))}
                {(pick.news.crossIndustryNews ?? []).slice(0, 2).map((n, i) => (
                  <div key={`x-${i}`} className="text-[11px] text-amber-200/80">
                    [{n.driver}] {n.rationale || n.title}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function ResearchModelsPanel({
  mode,
  onSelectBrief
}: {
  mode: 'premarket' | 'dynamic';
  onSelectBrief?: (ticker: string) => void;
}) {
  const { isOwner, requestOwnerLogin } = useAuth();
  const [preMarket, setPreMarket] = useState<PreMarketReport | null>(null);
  const [dates, setDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [loadingPre, setLoadingPre] = useState(false);
  const [generatingPre, setGeneratingPre] = useState(false);
  const [preSide, setPreSide] = useState<'bullish' | 'bearish' | 'overall'>('bullish');

  const [dynamicData, setDynamicData] = useState<DynamicLiveResponse | null>(null);
  const [loadingDynamic, setLoadingDynamic] = useState(false);
  const [backtest, setBacktest] = useState<BacktestResult | null>(null);
  const [loadingBacktest, setLoadingBacktest] = useState(false);
  const [banner, setBanner] = useState<{ msg: string; isErr?: boolean } | null>(null);

  const notify = (msg: string, isErr = false) => {
    setBanner({ msg, isErr });
    window.setTimeout(() => setBanner(null), 5000);
  };

  const fetchPreMarket = useCallback(async (dateOverride?: string) => {
    setLoadingPre(true);
    try {
      const { data } = await axios.get('/api/research/premarket', {
        params: dateOverride ? { date: dateOverride } : undefined,
        timeout: 20000
      });
      if (data.report) setPreMarket(data.report);
      if (Array.isArray(data.dates)) setDates(data.dates);
    } catch (err: any) {
      notify(err.response?.data?.error || err.message, true);
    } finally {
      setLoadingPre(false);
    }
  }, []);

  const handleGeneratePreMarket = async () => {
    if (!isOwner) return requestOwnerLogin();
    setGeneratingPre(true);
    try {
      const { data } = await axios.post('/api/research/premarket/run', { force: true }, { timeout: 120000 });
      if (data.report) setPreMarket(data.report);
      if (Array.isArray(data.dates)) setDates(data.dates);
      notify(`Generated Pre-Market Top 10 Bullish & Bearish picks for ${data.report?.forDate}`);
    } catch (err: any) {
      notify(err.response?.data?.error || err.message, true);
    } finally {
      setGeneratingPre(false);
    }
  };

  const fetchDynamic = useCallback(async () => {
    setLoadingDynamic(true);
    try {
      const { data } = await axios.get<DynamicLiveResponse>('/api/research/dynamic-live', { timeout: 25000 });
      setDynamicData(data);
    } catch (err: any) {
      setDynamicData(null);
      notify(err.response?.data?.error || err.message, true);
    } finally {
      setLoadingDynamic(false);
    }
  }, []);

  const runBacktest = async () => {
    setLoadingBacktest(true);
    try {
      const { data } = await axios.get('/api/research/backtest', { timeout: 120000 });
      if (data.backtest) setBacktest(data.backtest);
    } catch (err: any) {
      notify(err.response?.data?.error || err.message, true);
    } finally {
      setLoadingBacktest(false);
    }
  };

  useEffect(() => {
    if (mode === 'premarket') {
      void fetchPreMarket(selectedDate || undefined);
    }
  }, [mode, selectedDate, fetchPreMarket]);

  useEffect(() => {
    if (mode !== 'dynamic') return;
    void fetchDynamic();
  }, [mode, fetchDynamic]);

  useEffect(() => {
    if (mode !== 'dynamic' || loadingDynamic) return;
    // Allow the server to collect the boundary minute before reading its ranking.
    const next = dynamicData?.nextScanAt;
    const delay = !dynamicData || dynamicData.running || (dynamicData.dataAsOf && !dynamicData.completedAt && next)
      ? 10_000 : next ? Math.max(5000, next - Date.now() + 10_000) : 60_000;
    const poll = window.setTimeout(() => void fetchDynamic(), delay);
    return () => window.clearTimeout(poll);
  }, [mode, fetchDynamic, dynamicData, loadingDynamic]);

  const preList = preMarket
    ? preSide === 'bullish'
      ? (preMarket.bullish && preMarket.bullish.length ? preMarket.bullish : preMarket.picks.filter(p => p.action === 'BUY'))
      : preSide === 'bearish'
        ? (preMarket.bearish && preMarket.bearish.length ? preMarket.bearish : preMarket.picks.filter(p => p.action === 'SELL'))
        : preMarket.picks
    : [];

  return (
    <div className="space-y-5">
      {!isOwner && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          <span className="font-bold uppercase tracking-wider text-amber-300">View-Only Research</span>
          <span className="mx-2 text-amber-400/50">·</span>
          <span>
            You can inspect every setup, entry/SL/target level, brief, chart, and backtest result. Only the trading administrator can place orders or generate scans.
          </span>
        </div>
      )}
      {banner && (
        <div className={`rounded-xl border px-4 py-2.5 text-sm font-medium ${banner.isErr ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'}`}>
          {banner.msg}
        </div>
      )}

      {mode === 'premarket' ? (
        <>
          {/* Controls & Regime Header */}
          <div className="rounded-2xl border border-slate-800 bg-[#0a0a0a] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Activity className="h-5 w-5 text-emerald-400" />
                  Pre-Market Institutional Top 10 (Bullish & Bearish)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Locked daily before NSE open using John J. Murphy technicals (ADX, VCP, OBV, RS), Benjamin Graham value + Margin of Safety, and 3-tier cross-industry news.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {dates.length > 0 && (
                  <select
                    value={selectedDate || preMarket?.forDate || dates[0]}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  >
                    {dates.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                )}
                <button
                    disabled={generatingPre}
                    onClick={handleGeneratePreMarket}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {generatingPre ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                    {generatingPre ? 'Scanning NSE Universe…' : 'Generate Fresh Scan'}
                </button>
                <button
                  disabled={loadingBacktest}
                  onClick={runBacktest}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3.5 py-2 text-xs font-bold text-violet-200 hover:bg-violet-500/25 disabled:opacity-50"
                >
                  {loadingBacktest ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BarChart3 className="h-3.5 w-3.5" />}
                  {loadingBacktest ? 'Running Backtest…' : 'Walk-Forward Backtest'}
                </button>
              </div>
            </div>

            {preMarket?.marketRegime && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold uppercase tracking-wider text-slate-400">NIFTY 50 Regime: </span>
                  <span className={`font-black ${
                    preMarket.marketRegime.state === 'BULLISH' ? 'text-emerald-400' :
                    preMarket.marketRegime.state === 'BEARISH' ? 'text-red-400' : 'text-amber-300'
                  }`}>{preMarket.marketRegime.state}</span>
                  <span className="ml-2 text-slate-300">{preMarket.marketRegime.summary}</span>
                </div>
                <div className="text-slate-400">
                  Evaluated {preMarket.candidatesEvaluated} stocks · For {preMarket.forDate}
                </div>
              </div>
            )}

            {/* Bullish / Bearish / Overall Switcher */}
            <div className="flex flex-wrap gap-2">
              {([
                ['bullish', `Top 10 Bullish (${preMarket?.bullish?.length ?? 0})`],
                ['bearish', `Top 10 Bearish (${preMarket?.bearish?.length ?? 0})`],
                ['overall', `Regime Combined (${preMarket?.picks?.length ?? 0})`]
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setPreSide(key)}
                  className={`rounded-lg px-4 py-2 text-xs font-bold border transition-colors ${
                    preSide === key
                      ? key === 'bearish' ? 'border-red-500/40 bg-red-500/15 text-red-300' : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Backtest Results Card (Honest, Zero-Lookahead Verified Simulation) */}
          {backtest && (
            <div className="rounded-2xl border border-violet-500/30 bg-[#0a0a0a] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-violet-400" />
                    Zero-Lookahead Walk-Forward Historical Backtest ({backtest.startDate} → {backtest.endDate})
                  </h3>
                  <p className="text-xs text-slate-400">
                    Simulated strictly on prior closes (no lookahead) across {backtest.universeCount} NSE blue-chips with 0.1% slippage + full NSE delivery charges. Past results do not guarantee future returns.
                  </p>
                </div>
                <span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300">
                  {backtest.tradingDays} Sessions · {backtest.totalTrades} Closed Trades
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7 text-xs">
                <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
                  <div className="text-slate-400">Final Equity (₹5L)</div>
                  <div className="mt-1 text-base font-black text-white">{shortInr(backtest.finalEquity)}</div>
                </div>
                <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
                  <div className="text-slate-400">Total Return</div>
                  <div className={`mt-1 text-base font-black ${backtest.totalReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {backtest.totalReturnPct >= 0 ? '+' : ''}{backtest.totalReturnPct}%
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
                  <div className="text-slate-400">Model CAGR</div>
                  <div className={`mt-1 text-base font-black ${backtest.cagrPct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {backtest.cagrPct >= 0 ? '+' : ''}{backtest.cagrPct}%
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
                  <div className="text-slate-400">NIFTY 50 CAGR</div>
                  <div className="mt-1 text-base font-black text-cyan-300">
                    {backtest.benchmarkCagrPct != null ? `${backtest.benchmarkCagrPct >= 0 ? '+' : ''}${backtest.benchmarkCagrPct}%` : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
                  <div className="text-slate-400">Max Drawdown</div>
                  <div className="mt-1 text-base font-black text-amber-300">-{backtest.maxDrawdownPct}%</div>
                </div>
                <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
                  <div className="text-slate-400">Win Rate</div>
                  <div className="mt-1 text-base font-black text-cyan-300">{backtest.winRatePct}%</div>
                </div>
                <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
                  <div className="text-slate-400">Profit Factor</div>
                  <div className="mt-1 text-base font-black text-white">{backtest.profitFactor}x</div>
                </div>
              </div>
              {backtest.yearlyReturns && backtest.yearlyReturns.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Calendar Year Breakdown</div>
                  <div className="flex flex-wrap gap-2">
                    {backtest.yearlyReturns.map(y => (
                      <div key={y.year} className={`rounded-lg border px-3 py-1.5 text-xs ${y.returnPct >= 0 ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300' : 'border-red-500/30 bg-red-500/15 text-red-300'}`}>
                        <span className="text-slate-300 mr-1.5 font-semibold">{y.year}:</span>
                        <strong>{y.returnPct >= 0 ? '+' : ''}{y.returnPct}%</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {backtest.monthlyReturns.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">
                    Monthly Breakdown ({backtest.monthsPositive}/{backtest.monthsTested} positive months · {backtest.monthsAbove3Pct} months ≥ 3%)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {backtest.monthlyReturns.map(m => (
                      <div key={m.month} className={`rounded-lg border px-2.5 py-1.5 text-xs ${m.returnPct >= 0 ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300' : 'border-red-500/20 bg-red-500/10 text-red-300'}`}>
                        <span className="text-slate-400 mr-1.5">{m.month}</span>
                        <strong>{m.returnPct >= 0 ? '+' : ''}{m.returnPct}%</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {loadingPre && !preMarket ? (
            <div className="rounded-xl border border-slate-800 bg-[#0a0a0a] p-8 text-center text-sm text-slate-400">Loading Pre-Market report…</div>
          ) : preList.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#0a0a0a] p-8 text-center text-sm text-slate-400">
              No {preSide} picks available yet. {isOwner ? <>Click <strong>Generate Fresh Scan</strong> above.</> : 'Waiting for scheduled model scan.'}
            </div>
          ) : (
            <div className="space-y-3">
              {preList.map((pick) => (
                <PickDetailCard
                  key={`${pick.side || pick.action}-${pick.ticker}`}
                  pick={pick}
                  sourceTag="PRE_MARKET"
                  forDate={preMarket?.forDate}
                  onInspectBrief={onSelectBrief}
                  onArmed={notify}
                />
              ))}
            </div>
          )}
        </>
      ) : (
        /* Dynamic intraday rankings */
        <>
          <div className="rounded-2xl border border-slate-800 bg-[#0a0a0a] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Zap className="h-5 w-5 text-cyan-400" />
                  Dynamic Live · Top 10 intraday stocks
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Every 30 minutes, ranks NSE and BSE stocks by trend, breakout strength and volume across 15 completed one-minute candles.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300">
                  <Clock className="h-3.5 w-3.5" />
                  {dynamicData?.nextScanAt ? 'Next scan ' + new Date(dynamicData.nextScanAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) + ' IST' : '30-minute scan'}
                </span>
                <button
                  disabled={loadingDynamic}
                  onClick={fetchDynamic}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingDynamic ? 'animate-spin' : ''}`} />
                  Refresh Now
                </button>
              </div>
            </div>

            {dynamicData && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 border-t border-slate-800 pt-3">
                <span>
                  Session: <strong className="text-white">{dynamicData.day || '—'}</strong> · Mode: <strong className="text-white">{dynamicData.intradayMode || 'Checking market'}</strong>
                  {dynamicData.completedAt && ` · Updated ${new Date(dynamicData.completedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'}`}
                </span>
                {dynamicData.total > 0 && <span>Complete candle windows: {dynamicData.analyzed} / {dynamicData.total} exchange listings</span>}
              </div>
            )}
          </div>
          <IntradayStockSearch scanTime={dynamicData?.dataAsOf} />

          {dynamicData?.error && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" /> {dynamicData.error}
            </div>
          )}

          {loadingDynamic && !dynamicData ? (
            <div className="rounded-xl border border-slate-800 bg-[#0a0a0a] p-8 text-center text-sm text-slate-400">Reading the latest candle rankings…</div>
          ) : (
            <div className="space-y-3">
              {dynamicData?.picks.map((pick) => (
                <PickDetailCard
                  key={`dyn-${pick.action}-${pick.ticker}`}
                  pick={pick}
                  sourceTag="DYNAMIC_LIVE"
                  forDate={dynamicData?.day || undefined}
                  onArmed={notify}
                  canExecute={!!dynamicData?.acceptingOrders}
                />
              ))}
              {!dynamicData?.picks.length && (
                <div className="rounded-xl border border-slate-800 bg-[#0a0a0a] p-8 text-center text-sm text-slate-400">
                  No qualifying intraday setups for this scan. Each stock needs 15 consecutive completed candles and a volume-confirmed breakout.
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
