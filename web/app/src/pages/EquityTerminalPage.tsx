import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  Activity, ArrowDownRight, ArrowUpRight, Pin, Plus, RefreshCw,
  RotateCcw, ShieldAlert, ShoppingCart, Trash2, TrendingUp, X
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { OptionsChartPanel } from '@/features/options/components/OptionsChartPanel';
import type { ChartCandle } from '@/features/options/types';
import { ListingSearch } from '../components/ListingSearch';
import { EquityMarket } from '../components/EquityMarket';
import { useAuth } from '@/context/AuthProvider';

interface EquityQuoteSnap {
  ticker: string;
  symbol: string;
  name: string;
  venue: string;
  quote: {
    last: number;
    open?: number;
    high?: number;
    low?: number;
    prior?: number;
    volume?: number;
    change?: number;
    source?: string;
    status?: string;
    asOf?: string;
  } | null;
}

interface PendingOrder {
  id: string;
  symbol: string;
  ticker: string;
  action: 'BUY' | 'SELL';
  qty: number;
  entryTrigger: number;
  entryMax: number;
  stopLoss: number;
  target1: number;
  target2: number;
  source: string;
  armedAt: string;
  forDate?: string;
}

interface EquityTrade {
  id: string;
  symbol: string;
  ticker: string;
  action: 'BUY' | 'SELL';
  product: 'DELIVERY' | 'INTRADAY';
  qty: number;
  entryPrice: number;
  currentLtp: number;
  stopLoss: number;
  initialStopLoss: number;
  target1: number;
  target2: number;
  t1Reached?: boolean;
  source: string;
  entryTime: string;
  exitPrice?: number;
  exitTime?: string;
  exitReason?: string;
  grossPnl?: number;
  netPnl?: number;
  unrealizedPnl?: number;
  status: 'OPEN' | 'CLOSED';
  charges?: { total: number };
}

interface EquityLedgerState {
  initialCapital: number;
  balance: number;
  blockedMargin: number;
  realizedPnl: number;
  unrealizedPnl: number;
  totalEquity: number;
  openCount: number;
  closedCount: number;
  winRate: number;
  settings: {
    autoTradePreMarket: boolean;
    maxOpenPositions: number;
    maxCapitalPerTrade: number;
    dailyMaxLoss: number;
  };
  pendingOrders: PendingOrder[];
  trades: EquityTrade[];
  attribution?: Record<string, { trades: number; wins: number; netPnl: number }>;
}

interface WatchItem {
  id: string;
  ticker: string;
  symbol: string;
  name: string;
  venue: string;
  pinned: boolean;
}

interface OrderDraft {
  signalAsOf?: string;
  ticker: string;
  symbol: string;
  name?: string;
  action: 'BUY' | 'SELL';
  orderType: 'MARKET_NOW' | 'ARM_TRIGGER';
  product: 'DELIVERY' | 'INTRADAY';
  qty: number;
  price: number;
  entryMax: number;
  stopLoss: number;
  target1: number;
  target2: number;
  source?: string;
}

const DEFAULT_WATCHLIST: WatchItem[] = [
  { id: 'def-reliance', ticker: 'RELIANCE.NS', symbol: 'RELIANCE', name: 'Reliance Industries Ltd.', venue: 'NSE', pinned: true },
  { id: 'def-tcs', ticker: 'TCS.NS', symbol: 'TCS', name: 'Tata Consultancy Services Ltd.', venue: 'NSE', pinned: true },
  { id: 'def-hdfcbank', ticker: 'HDFCBANK.NS', symbol: 'HDFCBANK', name: 'HDFC Bank Ltd.', venue: 'NSE', pinned: true },
  { id: 'def-icicibank', ticker: 'ICICIBANK.NS', symbol: 'ICICIBANK', name: 'ICICI Bank Ltd.', venue: 'NSE', pinned: true },
  { id: 'def-sbin', ticker: 'SBIN.NS', symbol: 'SBIN', name: 'State Bank of India', venue: 'NSE', pinned: false },
  { id: 'def-infy', ticker: 'INFY.NS', symbol: 'INFY', name: 'Infosys Ltd.', venue: 'NSE', pinned: false },
  { id: 'def-lt', ticker: 'LT.NS', symbol: 'LT', name: 'Larsen & Toubro Ltd.', venue: 'NSE', pinned: false },
  { id: 'def-bhartiartl', ticker: 'BHARTIARTL.NS', symbol: 'BHARTIARTL', name: 'Bharti Airtel Ltd.', venue: 'NSE', pinned: false },
];

const WATCHLIST_STORAGE_KEY = 'equity_terminal_watchlist_v1';
const DRAFT_STORAGE_KEY = 'equity_terminal_draft';
const TAB_CLASS = 'rounded-t-lg border border-transparent border-b-0 px-4 py-2.5 text-sm font-semibold text-white/40 data-[state=active]:border-white/10 data-[state=active]:bg-white/[0.03] data-[state=active]:text-white transition-all shadow-none';

const inr = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const shortInr = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : `₹${Math.round(n).toLocaleString('en-IN')}`;

const toneForChange = (v: number | undefined) =>
  !v ? 'text-white' : v > 0 ? 'text-emerald-400' : 'text-red-400';

const symFromTicker = (t: string) => t.replace(/\.(NS|BO)$/i, '');

function loadStoredWatchlist(): WatchItem[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return DEFAULT_WATCHLIST;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : DEFAULT_WATCHLIST;
  } catch {
    return DEFAULT_WATCHLIST;
  }
}

export function EquityTerminalPage() {
  const { isOwner, requestOwnerLogin } = useAuth();
  const [selectedTicker, setSelectedTicker] = useState('RELIANCE.NS');
  const [searchInput, setSearchInput] = useState('RELIANCE.NS');
  const [activeTab, setActiveTab] = useState('terminal');
  const [ledgerSubTab, setLedgerSubTab] = useState<'open' | 'armed' | 'closed' | 'stats'>('open');

  const [ledger, setLedger] = useState<EquityLedgerState | null>(null);
  const [quotesMap, setQuotesMap] = useState<Record<string, EquityQuoteSnap>>({});
  const [loadingQuotes, setLoadingQuotes] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [watchlist, setWatchlist] = useState<WatchItem[]>(() => loadStoredWatchlist());
  const [chartInterval, setChartInterval] = useState<'1d' | '5m'>('1d');
  const [chartSourceTicker, setChartSourceTicker] = useState('RELIANCE.NS');
  const [chartCandles, setChartCandles] = useState<ChartCandle[]>([]);
  const [chartMeta, setChartMeta] = useState<{ label: string; source: string }>({ label: 'RELIANCE.NS', source: '' });
  const [loadingChart, setLoadingChart] = useState(false);
  const [errorChart, setErrorChart] = useState<string | null>(null);
  const [chartOverlays, setChartOverlays] = useState({ ema: true, vwap: false, rsi: true, volume: true });

  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [quoteError, setQuoteError] = useState('');

  const flash = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 4500);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlist));
    } catch { /* ignore storage limits */ }
  }, [watchlist]);

  // Check if Research transferred a draft pick or inspect ticker
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      const item = JSON.parse(raw);
      if (item?.ticker) {
        setSelectedTicker(item.ticker);
        setSearchInput(item.ticker);
        setChartSourceTicker(item.ticker);
        if (item.openOrderModal && isOwner) {
          setDraft({
            ticker: item.ticker,
            symbol: item.symbol || symFromTicker(item.ticker),
            name: item.name,
            action: item.action === 'SELL' ? 'SELL' : 'BUY',
            orderType: item.orderType || 'MARKET_NOW',
            product: item.source === 'DYNAMIC_LIVE' || item.action === 'SELL' ? 'INTRADAY' : 'DELIVERY',
            signalAsOf: item.signalAsOf,
            qty: Math.max(1, Number(item.qty) || 10),
            price: Number(item.price) || 0,
            entryMax: Number(item.entryMax) || Number(item.price) || 0,
            stopLoss: Number(item.stopLoss) || 0,
            target1: Number(item.target1) || 0,
            target2: Number(item.target2) || 0,
            source: item.source || 'RESEARCH'
          });
          setOrderModalOpen(true);
        }
        if (item.tab) setActiveTab(item.tab);
      }
    } catch { /* ignore invalid draft */ }
  }, [isOwner]);

  const fetchLedgerState = useCallback(async () => {
    try {
      const { data } = await axios.get('/api/equity-terminal/state', { timeout: 15000 });
      if (data.ledger) setLedger(data.ledger);
    } catch { /* silent background poll */ }
  }, []);

  useEffect(() => {
    void fetchLedgerState();
    const timer = window.setInterval(() => void fetchLedgerState(), 3000);
    return () => window.clearInterval(timer);
  }, [fetchLedgerState]);

  const terminalTickers = useMemo(() => {
    const set = new Set<string>([selectedTicker]);
    for (const w of watchlist) set.add(w.ticker);
    for (const p of ledger?.pendingOrders ?? []) set.add(p.ticker);
    for (const t of ledger?.trades ?? []) if (t.status === 'OPEN') set.add(t.ticker);
    return [...set].slice(0, 28);
  }, [selectedTicker, watchlist, ledger]);

  const tickerQuery = terminalTickers.join(',');
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      let delay = 15000;
      try {
        const { data } = await axios.get('/api/equity-terminal/quotes', {
          params: { tickers: tickerQuery }, signal: controller.signal, timeout: 40000
        });
        if (controller.signal.aborted) return;
        const next: Record<string, EquityQuoteSnap> = {};
        for (const snap of data.quotes ?? []) {
          if (snap?.ticker && snap.quote?.last > 0) next[snap.ticker] = snap;
        }
        setQuotesMap(next);
        setQuoteError(Object.keys(next).length ? '' : 'No market quotes are available. Retrying automatically.');
        delay = data.marketOpen ? 3000 : 25000;
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = axios.isAxiosError(error) && error.response?.data?.error;
        setQuoteError(message || 'Quote refresh failed. Retrying automatically.');
      } finally {
        if (!controller.signal.aborted) {
          setLoadingQuotes(false);
          timer = window.setTimeout(refresh, delay);
        }
      }
    }
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [tickerQuery, reloadNonce]);

  // Fetch chart candles whenever Chart tab is active or ticker/interval changes
  useEffect(() => {
    if (activeTab !== 'chart') return;
    let active = true;
    setLoadingChart(true);
    setErrorChart(null);
    axios.get(`/api/equity-terminal/chart/${encodeURIComponent(chartSourceTicker)}`, {
      params: { interval: chartInterval },
      timeout: 20000
    }).then(({ data }) => {
      if (!active) return;
      setChartCandles(Array.isArray(data.candles) ? data.candles : []);
      setChartMeta({ label: `${data.symbol || chartSourceTicker} (${chartInterval.toUpperCase()})`, source: data.source || '' });
    }).catch((err: unknown) => {
      if (!active) return;
      setErrorChart(err instanceof Error ? err.message : 'Unable to load chart candles');
    }).finally(() => {
      if (active) setLoadingChart(false);
    });
    return () => { active = false; };
  }, [activeTab, chartSourceTicker, chartInterval, reloadNonce]);

  const activeSnap = quotesMap[selectedTicker];
  const activeQuote = activeSnap?.quote;
  const dayChange = activeQuote?.prior != null ? activeQuote.last - activeQuote.prior : null;
  const openTrades = useMemo(() => (ledger?.trades ?? []).filter(t => t.status === 'OPEN'), [ledger]);
  const closedTrades = useMemo(() => (ledger?.trades ?? []).filter(t => t.status === 'CLOSED'), [ledger]);
  const pendingOrders = ledger?.pendingOrders ?? [];

  const selectTicker = (ticker: string) => {
    const clean = ticker.trim().toUpperCase();
    const resolved = clean === '^NSEI' || /\.(NS|BO)$/i.test(clean) ? clean : `${clean}.NS`;
    setSelectedTicker(resolved);
    setSearchInput(resolved);
    setChartSourceTicker(resolved);
  };

  const openOrderFor = (ticker: string, action: 'BUY' | 'SELL', preset?: Partial<OrderDraft>) => {
    if (!isOwner) return requestOwnerLogin();
    const snap = quotesMap[ticker];
    const last = preset?.price || snap?.quote?.last || 0;
    const atrEst = last > 0 ? Math.max(1, Number((last * 0.018).toFixed(2))) : 0;
    const sl = preset?.stopLoss || (last > 0 ? Number((action === 'BUY' ? last - 1.5 * atrEst : last + 1.5 * atrEst).toFixed(2)) : 0);
    const t1 = preset?.target1 || (last > 0 ? Number((action === 'BUY' ? last + 2.0 * atrEst : last - 2.0 * atrEst).toFixed(2)) : 0);
    const t2 = preset?.target2 || (last > 0 ? Number((action === 'BUY' ? last + 3.2 * atrEst : last - 3.2 * atrEst).toFixed(2)) : 0);
    const capQty = last > 0 ? Math.max(1, Math.floor(Math.min(ledger?.settings?.maxCapitalPerTrade || 60_000, 60_000) / last)) : 10;

    setDraft({
      ticker,
      symbol: preset?.symbol || snap?.symbol || symFromTicker(ticker),
      name: preset?.name || snap?.name,
      action,
      orderType: preset?.orderType || 'MARKET_NOW',
      product: action === 'SELL' ? 'INTRADAY' : 'DELIVERY',
      qty: preset?.qty || capQty,
      price: last,
      entryMax: preset?.entryMax || Number((action === 'BUY' ? last * 1.008 : last * 0.992).toFixed(2)),
      stopLoss: sl,
      target1: t1,
      target2: t2,
      source: preset?.source || 'MANUAL'
    });
    setOrderModalOpen(true);
  };

  const toggleWatch = (snap: EquityQuoteSnap) => {
    setWatchlist(prev => {
      const exists = prev.some(w => w.ticker === snap.ticker);
      if (exists) return prev.filter(w => w.ticker !== snap.ticker);
      return [
        { id: crypto.randomUUID(), ticker: snap.ticker, symbol: snap.symbol, name: snap.name, venue: snap.venue, pinned: true },
        ...prev
      ];
    });
  };

  const submitOrder = async () => {
    if (!isOwner || !draft) return;
    setSubmitting(true);
    try {
      if (draft.orderType === 'ARM_TRIGGER') {
        const { data } = await axios.post('/api/equity-terminal/arm', {
          ticker: draft.ticker,
          symbol: draft.symbol,
          name: draft.name,
          action: draft.action,
          qty: draft.qty,
          entryTrigger: draft.price,
          entryMax: draft.entryMax,
          stopLoss: draft.stopLoss,
          target1: draft.target1,
          target2: draft.target2,
          signalAsOf: draft.signalAsOf,
          source: draft.source || 'MANUAL'
        });
        if (data.state) setLedger(data.state);
        flash(`Armed ${draft.action} trigger for ${draft.symbol} @ ${inr(draft.price)}`);
      } else {
        const { data } = await axios.post('/api/equity-terminal/order', {
          ticker: draft.ticker,
          symbol: draft.symbol,
          action: draft.action,
          product: draft.product,
          qty: draft.qty,
          entryPrice: draft.price > 0 ? draft.price : undefined,
          stopLoss: draft.stopLoss > 0 ? draft.stopLoss : undefined,
          target1: draft.target1 > 0 ? draft.target1 : undefined,
          target2: draft.target2 > 0 ? draft.target2 : undefined,
          signalAsOf: draft.signalAsOf,
          source: draft.source || 'MANUAL'
        });
        if (data.state) setLedger(data.state);
        flash(`Executed ${draft.action} ${draft.qty} ${draft.symbol}`);
      }
      setOrderModalOpen(false);
    } catch (err: any) {
      flash(err.response?.data?.error || err.message || 'Order failed', 'err');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClosePosition = async (trade: EquityTrade) => {
    if (!isOwner) return requestOwnerLogin();
    try {
      const { data } = await axios.post(`/api/equity-terminal/close/${trade.id}`, {});
      if (data.state) setLedger(data.state);
      flash(`Closed ${trade.symbol} position`);
    } catch (err: any) {
      flash(err.response?.data?.error || err.message, 'err');
    }
  };

  const handleCancelPending = async (id: string) => {
    if (!isOwner) return requestOwnerLogin();
    try {
      const { data } = await axios.delete(`/api/equity-terminal/pending/${id}`);
      if (data.state) setLedger(data.state);
      flash('Removed armed trigger');
    } catch (err: any) {
      flash(err.response?.data?.error || err.message, 'err');
    }
  };

  const handleToggleAutoTrade = async () => {
    if (!isOwner) return requestOwnerLogin();
    try {
      const next = !(ledger?.settings?.autoTradePreMarket);
      const { data } = await axios.post('/api/equity-terminal/settings', { autoTradePreMarket: next });
      if (data.state) setLedger(data.state);
      flash(`Auto-Trade Pre-Market turned ${next ? 'ON' : 'OFF'}`);
    } catch (err: any) {
      flash(err.response?.data?.error || err.message, 'err');
    }
  };

  const handleFlattenAll = async () => {
    if (!isOwner) return requestOwnerLogin();
    if (!window.confirm('Close all open equity positions and clear pending triggers?')) return;
    try {
      const { data } = await axios.post('/api/equity-terminal/flatten', {});
      if (data.state) setLedger(data.state);
      flash('All equity positions flattened');
    } catch (err: any) {
      flash(err.response?.data?.error || err.message, 'err');
    }
  };

  const handleReset = async () => {
    if (!isOwner) return requestOwnerLogin();
    if (!window.confirm('Reset paper equity account back to ₹5,00,000?')) return;
    try {
      const { data } = await axios.post('/api/equity-terminal/reset', {});
      if (data.state) setLedger(data.state);
      flash('Equity paper ledger reset to ₹5,00,000');
    } catch (err: any) {
      flash(err.response?.data?.error || err.message, 'err');
    }
  };

  // Horizontal level lines for active chart stock (if an open trade or pending trigger exists)
  const activeChartLevels = useMemo(() => {
    const open = openTrades.find(t => t.ticker === chartSourceTicker);
    if (open) return { entry: open.entryPrice, markers: [open.stopLoss, open.target1, open.target2].filter(Boolean) };
    const arm = pendingOrders.find(p => p.ticker === chartSourceTicker);
    if (arm) return { entry: arm.entryTrigger, markers: [arm.stopLoss, arm.target1, arm.target2].filter(Boolean) };
    return { entry: quotesMap[chartSourceTicker]?.quote?.last || 0, markers: [] as number[] };
  }, [openTrades, pendingOrders, chartSourceTicker, quotesMap]);

  const totalPnl = (ledger?.realizedPnl ?? 0) + (ledger?.unrealizedPnl ?? 0);
  const summaryCards = [
    {
      label: 'Spot Price',
      value: inr(activeQuote?.last),
      tone: toneForChange(activeQuote?.change),
      subtext: `${activeSnap?.symbol || symFromTicker(selectedTicker)} · ${activeSnap?.venue || 'NSE'}`
    },
    {
      label: 'Day Change',
      value: activeQuote?.change != null ? `${activeQuote.change >= 0 ? '+' : ''}${activeQuote.change.toFixed(2)}%` : '—',
      tone: toneForChange(activeQuote?.change),
      subtext: dayChange != null ? `${dayChange >= 0 ? '+' : ''}${inr(dayChange)}` : 'Previous close'
    },
    {
      label: 'Day Range',
      value: activeQuote?.low && activeQuote?.high ? `${activeQuote.low.toFixed(1)} – ${activeQuote.high.toFixed(1)}` : '—',
      tone: 'text-white',
      subtext: activeQuote?.volume ? `Vol ${activeQuote.volume.toLocaleString('en-IN')}` : 'NSE / BSE Cash'
    },
    {
      label: 'Portfolio Value (₹5L)',
      value: shortInr(ledger?.totalEquity ?? 500_000),
      tone: toneForChange(totalPnl),
      subtext: `Net P&L ${totalPnl >= 0 ? '+' : ''}${shortInr(totalPnl)}`
    },
    {
      label: 'Available Cash',
      value: shortInr(ledger?.balance ?? 500_000),
      tone: 'text-white',
      subtext: `${openTrades.length}/${ledger?.settings?.maxOpenPositions ?? 10} open · Win ${ledger?.winRate?.toFixed(0) ?? 0}%`
    }
  ];

  return (
    <div className="min-h-screen bg-[#050505] text-white font-sans selection:bg-emerald-500/30">
      <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
        <div className="h-[600px] w-[800px] rounded-full bg-emerald-500/8 blur-[120px]" />
      </div>

      <div className="relative mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        {toast && (
          <div className={`mb-4 rounded-xl border px-4 py-2.5 text-sm font-medium ${toast.tone === 'ok' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-red-500/30 bg-red-500/10 text-red-300'}`}>
            {toast.text}
          </div>
        )}

        {/* Header Section — matches OptionsPage.tsx */}
        <div className="mb-6 flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">Stock Terminal</h1>
            <p className="mt-1 max-w-xl text-sm text-white/50">
              Live equity quotes, charting, watchlist, and ₹5,00,000 automated paper execution.
            </p>
          </div>
          <div className="flex w-full max-w-lg flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex-1">
              <ListingSearch
                label="Search NSE / BSE stock"
                value={searchInput}
                onChange={setSearchInput}
                onSelect={selectTicker}
                className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-white outline-none focus:border-emerald-500/50"
              />
            </div>
            <a
              href="#/research"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs font-semibold text-white/70 hover:text-white hover:border-white/20 transition-colors whitespace-nowrap"
            >
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              Research Models →
            </a>
          </div>
        </div>

        {/* 5-Card KPI Strip — matches OptionsPage.tsx */}
        {isOwner ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 px-4 py-3 text-xs text-emerald-200">
            <span>Signed in as Trading Administrator</span>
            <button className="underline" onClick={requestOwnerLogin}>Sign in again</button>
          </div>
        ) : (
          <div className="mb-5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            <span className="font-bold uppercase tracking-wider text-amber-300">View-Only Mode</span>
            <span className="mx-2 text-amber-400/50">·</span>
            <span>
              You can view quotes, charts, and the trade ledger. Sign in as the trading administrator to manage orders and trading settings.
            </span>
            <button className="ml-2 underline" onClick={requestOwnerLogin}>Administrator sign-in</button>
          </div>
        )}

        <div className="mb-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {summaryCards.map((card) => (
            <div
              key={card.label}
              className="flex flex-col justify-center rounded-xl bg-white/[0.03] border border-white/10 p-4 relative overflow-hidden group hover:border-white/20 transition-colors"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-white/[0.04] to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
              <div className="text-caption font-bold text-white/35 uppercase tracking-[0.15em]">{card.label}</div>
              <div className={`mt-1 text-lg font-bold ${card.tone}`}>{card.value}</div>
              <div className="mt-1 text-caption font-medium text-white/40">{card.subtext}</div>
            </div>
          ))}
        </div>

        {/* Controls Bar — matches OptionsPage.tsx */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-lg bg-white/[0.03] border border-white/10 px-3 py-1.5">
              <span className="text-xs font-bold text-white/35 uppercase tracking-[0.15em]">Symbol</span>
              <span className="text-sm font-semibold text-white">{activeSnap?.symbol || symFromTicker(selectedTicker)}</span>
            </div>
            <>
              <button
                onClick={() => openOrderFor(selectedTicker, 'BUY')}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/30 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/30 transition-colors"
              >
                <ArrowUpRight className="h-3.5 w-3.5" /> Buy
              </button>
              <button
                onClick={() => openOrderFor(selectedTicker, 'SELL')}
                className="flex items-center gap-1.5 rounded-lg bg-red-500/20 border border-red-500/30 px-3 py-2 text-xs font-bold text-red-300 hover:bg-red-500/30 transition-colors"
              >
                <ArrowDownRight className="h-3.5 w-3.5" /> Sell / Short
              </button>
              <button
                onClick={handleToggleAutoTrade}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  ledger?.settings?.autoTradePreMarket
                    ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                    : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
                }`}
              >
                Auto-Trade: {ledger?.settings?.autoTradePreMarket ? 'ON' : 'OFF'}
              </button>
            </>
            <button
              onClick={() => setReloadNonce(v => v + 1)}
              className="flex items-center gap-1.5 rounded-lg bg-white/[0.03] border border-white/10 px-3 py-2 text-xs font-medium text-white/50 hover:text-white transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="text-caption font-medium text-white/40 tracking-wider">
              {quoteError || (activeQuote ? `${activeQuote.source} · ${activeQuote.status}` : loadingQuotes ? 'Loading quotes…' : 'Quote unavailable')}
            </div>
            {pendingOrders.length > 0 && (
              <div className="rounded-full bg-amber-500/10 border border-amber-500/20 px-3 py-1 text-caption font-bold text-amber-400 tracking-wider">
                {pendingOrders.length} Armed Trigger{pendingOrders.length > 1 ? 's' : ''}
              </div>
            )}
            {openTrades.length > 0 && (
              <div className="rounded-full bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 text-caption font-bold text-emerald-400 tracking-wider">
                {openTrades.length} Open Position{openTrades.length > 1 ? 's' : ''}
              </div>
            )}
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="flex w-full overflow-x-auto justify-start gap-1 border-b border-white/10 bg-transparent p-0 pb-px">
            <TabsTrigger value="terminal" className={TAB_CLASS}>Market Terminal</TabsTrigger>
            <TabsTrigger value="all-stocks" className={TAB_CLASS}>All Stocks</TabsTrigger>
            <TabsTrigger value="ledger" className={TAB_CLASS}>Positions & Ledger</TabsTrigger>
            <TabsTrigger value="chart" className={TAB_CLASS}>Chart</TabsTrigger>
            <TabsTrigger value="watchlist" className={TAB_CLASS}>
              Watchlist
              {watchlist.length > 0 && (
                <span className="ml-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-500/20 text-micro font-bold text-amber-400">
                  {watchlist.length}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          <div className="mt-5">
            <TabsContent value="all-stocks" className="m-0">
              <EquityMarket title="All stock prices" refreshKey={reloadNonce} onSelect={ticker => {
                selectTicker(ticker);
                setActiveTab('terminal');
              }} />
            </TabsContent>
            {/* TAB 1: Market Terminal */}
            <TabsContent value="terminal" className="m-0">
              <div className="rounded-xl border border-white/10 bg-[#0a0c10]/60 overflow-hidden">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                  <div>
                    <h2 className="text-sm font-bold text-white">Live Equity Quote Desk</h2>
                    <p className="text-xs text-white/40">Searched symbol, pinned watchlist, armed triggers, and open positions.</p>
                  </div>
                  <button
                    onClick={() => openOrderFor(selectedTicker, 'BUY', { orderType: 'ARM_TRIGGER' })}
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-white/70 hover:text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> New Trigger Order
                  </button>
                </div>

                {loadingQuotes && !Object.keys(quotesMap).length ? (
                  <div className="p-8 text-center text-sm text-white/40">Loading live market quotes…</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/10 bg-white/[0.02] text-white/40 uppercase tracking-wider">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Symbol</th>
                          <th className="px-4 py-3 font-semibold text-right">LTP</th>
                          <th className="px-4 py-3 font-semibold text-right">Chg %</th>
                          <th className="px-4 py-3 font-semibold text-right">Day Low – High</th>
                          <th className="px-4 py-3 font-semibold text-right">Volume</th>
                          <th className="px-4 py-3 font-semibold">Position / Trigger</th>
                          <th className="px-4 py-3 font-semibold text-right">Execute</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {terminalTickers.map((t) => {
                          const snap = quotesMap[t];
                          const q = snap?.quote;
                          const isSelected = t === selectedTicker;
                          const openPos = openTrades.find(tr => tr.ticker === t);
                          const armed = pendingOrders.find(po => po.ticker === t);
                          const isWatched = watchlist.some(w => w.ticker === t);

                          return (
                            <tr
                              key={t}
                              onClick={() => selectTicker(t)}
                              className={`cursor-pointer transition-colors hover:bg-white/[0.03] ${isSelected ? 'bg-emerald-500/5' : ''}`}
                            >
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-white">{snap?.symbol || symFromTicker(t)}</span>
                                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white/60">{snap?.venue || 'NSE'}</span>
                                </div>
                                <div className="text-[11px] text-white/40 truncate max-w-[220px]">{snap?.name || t}</div>
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-semibold text-white">
                                {inr(q?.last)}
                                {q?.asOf && <div className="text-[10px] font-normal text-white/50">
                                  {quoteError ? 'Last known quote' : q.status} · {new Date(q.asOf).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} IST
                                </div>}
                              </td>
                              <td className={`px-4 py-3 text-right font-mono font-semibold ${toneForChange(q?.change)}`}>
                                {q?.change != null ? `${q.change >= 0 ? '+' : ''}${q.change.toFixed(2)}%` : '—'}
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-white/60">
                                {q?.low && q?.high ? `${q.low.toFixed(1)} – ${q.high.toFixed(1)}` : '—'}
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-white/60">
                                {q?.volume ? q.volume.toLocaleString('en-IN') : '—'}
                              </td>
                              <td className="px-4 py-3">
                                {openPos ? (
                                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${openPos.action === 'BUY' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>
                                    OPEN {openPos.action} {openPos.qty} · {(openPos.unrealizedPnl ?? 0) >= 0 ? '+' : ''}{shortInr(openPos.unrealizedPnl)}
                                  </span>
                                ) : armed ? (
                                  <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                                    ARMED {armed.action} @ ₹{armed.entryTrigger}
                                  </span>
                                ) : (
                                  <span className="text-white/30">Ready</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                                <div className="inline-flex items-center gap-1.5">
                                  <>
                                    <button
                                      onClick={() => openOrderFor(t, 'BUY')}
                                      className="rounded bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                                    >
                                      BUY
                                    </button>
                                    <button
                                      onClick={() => openOrderFor(t, 'SELL')}
                                      className="rounded bg-red-500/20 px-2.5 py-1 text-[11px] font-bold text-red-300 hover:bg-red-500/30"
                                    >
                                      SELL
                                    </button>
                                  </>
                                  <button
                                    onClick={() => { setChartSourceTicker(t); setActiveTab('chart'); }}
                                    className="rounded border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-white/70 hover:text-white"
                                  >
                                    Chart
                                  </button>
                                  {snap && (
                                    <button
                                      onClick={() => toggleWatch(snap)}
                                      title={isWatched ? 'Remove from watchlist' : 'Add to watchlist'}
                                      className={`rounded border p-1 ${isWatched ? 'border-amber-400/30 text-amber-400 bg-amber-500/10' : 'border-white/10 text-white/35 hover:text-white'}`}
                                    >
                                      <Pin className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </TabsContent>

            {/* TAB 2: Positions & Ledger */}
            <TabsContent value="ledger" className="m-0 space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#0a0c10]/60 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                  <div className="flex gap-1.5">
                    {([
                      ['open', `Open Positions (${openTrades.length})`],
                      ['armed', `Armed Triggers (${pendingOrders.length})`],
                      ['closed', `Closed History (${closedTrades.length})`],
                      ['stats', 'Stats & Risk Controls']
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        onClick={() => setLedgerSubTab(key)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          ledgerSubTab === key ? 'bg-white/10 text-white' : 'text-white/40 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleFlattenAll}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/20"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" /> Flatten All
                    </button>
                    <button
                      onClick={handleReset}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-white/60 hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset ₹5L
                    </button>
                  </div>
                </div>

                {ledgerSubTab === 'open' && (
                  openTrades.length === 0 ? (
                    <div className="p-8 text-center text-sm text-white/40">No open equity positions. Send a setup from Research Models or place an order from Market Terminal.</div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 bg-white/[0.02] text-white/40 uppercase tracking-wider">
                          <tr>
                            <th className="px-4 py-3">Stock</th>
                            <th className="px-4 py-3">Side / Product</th>
                            <th className="px-4 py-3 text-right">Qty</th>
                            <th className="px-4 py-3 text-right">Entry</th>
                            <th className="px-4 py-3 text-right">LTP</th>
                            <th className="px-4 py-3 text-right">SL / T1 / T2</th>
                            <th className="px-4 py-3 text-right">Unrealized P&L</th>
                            <th className="px-4 py-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {openTrades.map((t) => (
                            <tr key={t.id} className="hover:bg-white/[0.02]">
                              <td className="px-4 py-3">
                                <div className="font-bold text-white">{t.symbol}</div>
                                <div className="text-[11px] text-white/40">{t.source}</div>
                              </td>
                              <td className="px-4 py-3">
                                <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${t.action === 'BUY' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                                  {t.action}
                                </span>
                                <span className="ml-1.5 text-[11px] text-white/40">{t.product}</span>
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-white">{t.qty}</td>
                              <td className="px-4 py-3 text-right font-mono text-white/80">{inr(t.entryPrice)}</td>
                              <td className="px-4 py-3 text-right font-mono font-semibold text-white">{inr(t.currentLtp)}</td>
                              <td className="px-4 py-3 text-right font-mono text-[11px] text-white/60">
                                <span className="text-red-300">{t.stopLoss}{t.t1Reached ? ' (BE)' : ''}</span> / <span className="text-emerald-300">{t.target1}</span> / {t.target2}
                              </td>
                              <td className={`px-4 py-3 text-right font-mono font-bold ${toneForChange(t.unrealizedPnl)}`}>
                                {(t.unrealizedPnl ?? 0) >= 0 ? '+' : ''}{inr(t.unrealizedPnl)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  onClick={() => handleClosePosition(t)}
                                  className="rounded border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-500/20 hover:border-red-500/30 hover:text-red-300"
                                >
                                  Close
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {ledgerSubTab === 'armed' && (
                  pendingOrders.length === 0 ? (
                    <div className="p-8 text-center text-sm text-white/40">No armed limit triggers waiting in queue.</div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 bg-white/[0.02] text-white/40 uppercase tracking-wider">
                          <tr>
                            <th className="px-4 py-3">Stock</th>
                            <th className="px-4 py-3">Action</th>
                            <th className="px-4 py-3 text-right">Qty</th>
                            <th className="px-4 py-3 text-right">Trigger Zone</th>
                            <th className="px-4 py-3 text-right">Stop Loss</th>
                            <th className="px-4 py-3 text-right">T1 / T2</th>
                            <th className="px-4 py-3">Source</th>
                            <th className="px-4 py-3 text-right">Cancel</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {pendingOrders.map((p) => (
                            <tr key={p.id} className="hover:bg-white/[0.02]">
                              <td className="px-4 py-3 font-bold text-white">{p.symbol}</td>
                              <td className="px-4 py-3">
                                <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${p.action === 'BUY' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                                  {p.action}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right font-mono">{p.qty}</td>
                              <td className="px-4 py-3 text-right font-mono text-amber-300">₹{p.entryTrigger} – ₹{p.entryMax}</td>
                              <td className="px-4 py-3 text-right font-mono text-red-300">₹{p.stopLoss}</td>
                              <td className="px-4 py-3 text-right font-mono text-emerald-300">₹{p.target1} / ₹{p.target2}</td>
                              <td className="px-4 py-3 text-white/50">{p.source}</td>
                              <td className="px-4 py-3 text-right">
                                <button onClick={() => handleCancelPending(p.id)} className="text-red-300 hover:text-red-200">
                                  <Trash2 className="h-4 w-4 inline" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {ledgerSubTab === 'closed' && (
                  closedTrades.length === 0 ? (
                    <div className="p-8 text-center text-sm text-white/40">No completed equity trades yet.</div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 bg-white/[0.02] text-white/40 uppercase tracking-wider">
                          <tr>
                            <th className="px-4 py-3">Stock</th>
                            <th className="px-4 py-3">Side</th>
                            <th className="px-4 py-3 text-right">Qty</th>
                            <th className="px-4 py-3 text-right">Entry</th>
                            <th className="px-4 py-3 text-right">Exit</th>
                            <th className="px-4 py-3">Reason</th>
                            <th className="px-4 py-3 text-right">Net P&L</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {closedTrades.slice(0, 50).map((t) => (
                            <tr key={t.id} className="hover:bg-white/[0.02]">
                              <td className="px-4 py-3">
                                <div className="font-bold text-white">{t.symbol}</div>
                                <div className="text-[11px] text-white/40">{t.source}</div>
                              </td>
                              <td className="px-4 py-3">{t.action}</td>
                              <td className="px-4 py-3 text-right font-mono">{t.qty}</td>
                              <td className="px-4 py-3 text-right font-mono">{inr(t.entryPrice)}</td>
                              <td className="px-4 py-3 text-right font-mono">{inr(t.exitPrice)}</td>
                              <td className="px-4 py-3 text-white/60">{t.exitReason || 'Closed'}</td>
                              <td className={`px-4 py-3 text-right font-mono font-bold ${toneForChange(t.netPnl)}`}>
                                {(t.netPnl ?? 0) >= 0 ? '+' : ''}{inr(t.netPnl)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {ledgerSubTab === 'stats' && (
                  <div className="p-5 grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-2 text-xs">
                      <h3 className="font-bold text-white uppercase tracking-wider">Account Risk Limits</h3>
                      <div className="flex justify-between text-white/60"><span>Initial Paper Capital</span><strong className="text-white">{shortInr(ledger?.initialCapital ?? 500_000)}</strong></div>
                      <div className="flex justify-between text-white/60"><span>Realized P&L (Net Charges)</span><strong className={toneForChange(ledger?.realizedPnl)}>{inr(ledger?.realizedPnl)}</strong></div>
                      <div className="flex justify-between text-white/60"><span>Blocked Margin</span><strong className="text-white">{shortInr(ledger?.blockedMargin)}</strong></div>
                      <div className="flex justify-between text-white/60"><span>Max Open Positions</span><strong className="text-white">{ledger?.settings?.maxOpenPositions ?? 10}</strong></div>
                      <div className="flex justify-between text-white/60"><span>Max Capital / Position</span><strong className="text-white">{shortInr(ledger?.settings?.maxCapitalPerTrade)}</strong></div>
                      <div className="flex justify-between text-white/60"><span>Daily Max Drawdown Stop</span><strong className="text-red-300">{shortInr(ledger?.settings?.dailyMaxLoss)}</strong></div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-2 text-xs">
                      <h3 className="font-bold text-white uppercase tracking-wider">Source Attribution</h3>
                      {ledger?.attribution && Object.keys(ledger.attribution).length > 0 ? (
                        Object.entries(ledger.attribution).map(([src, row]) => (
                          <div key={src} className="flex items-center justify-between border-b border-white/5 py-1.5 last:border-0">
                            <span className="text-white/70 font-medium">{src}</span>
                            <span className="text-white/50">{row.trades} trades · {row.wins} wins</span>
                            <span className={`font-mono font-bold ${toneForChange(row.netPnl)}`}>{inr(row.netPnl)}</span>
                          </div>
                        ))
                      ) : (
                        <div className="text-white/40">No attribution stats recorded yet.</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>

            {/* TAB 3: Chart — Reuses OptionsChartPanel identically */}
            <TabsContent value="chart" className="m-0 space-y-4">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-caption uppercase tracking-[0.2em] text-white/35">Chart Source & Timeframe</span>
                  <div className="flex gap-1.5">
                    {(['1d', '5m'] as const).map(tf => (
                      <button
                        key={tf}
                        onClick={() => setChartInterval(tf)}
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          chartInterval === tf ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-white/[0.03] text-white/40 border border-white/10'
                        }`}
                      >
                        {tf.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {terminalTickers.slice(0, 12).map((t) => (
                    <button
                      key={t}
                      onClick={() => setChartSourceTicker(t)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold tracking-wide transition-colors ${
                        chartSourceTicker === t
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                          : 'bg-white/[0.03] text-white/40 hover:text-white border border-white/10'
                      }`}
                    >
                      {symFromTicker(t)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {Object.entries(chartOverlays).map(([key, enabled]) => (
                  <button
                    key={key}
                    onClick={() => setChartOverlays(cur => ({ ...cur, [key]: !enabled }))}
                    className={`rounded-full px-4 py-1.5 text-xs font-bold tracking-wide transition-colors ${
                      enabled
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                        : 'bg-white/[0.03] text-white/40 hover:text-white border border-white/10'
                    }`}
                  >
                    {key.toUpperCase()}
                  </button>
                ))}
              </div>

              {loadingChart ? (
                <div className="rounded-xl bg-white/[0.03] border border-white/10 p-6 text-sm text-white/40">Loading chart…</div>
              ) : errorChart ? (
                <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-6 text-sm text-red-200">{errorChart}</div>
              ) : chartCandles.length === 0 ? (
                <div className="rounded-xl bg-white/[0.03] border border-white/10 p-8 text-center text-sm text-white/40">
                  No chart data available for {chartSourceTicker}.
                </div>
              ) : (
                <OptionsChartPanel
                  candles={chartCandles}
                  atmStrike={activeChartLevels.entry}
                  strikeMarkers={activeChartLevels.markers}
                  overlays={chartOverlays}
                  chartLabel={`${chartMeta.label}${chartMeta.source ? ` · ${chartMeta.source}` : ''}`}
                />
              )}
            </TabsContent>

            {/* TAB 4: Watchlist — Matches OptionsWatchlistPanel styling */}
            <TabsContent value="watchlist" className="m-0">
              {watchlist.length === 0 ? (
                <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-8 text-center text-white/40">
                  No stocks saved to your watchlist yet. Pin any ticker from Market Terminal.
                </div>
              ) : (
                <div className="rounded-3xl border border-white/10 bg-white/[0.03] overflow-hidden">
                  <div className="divide-y divide-white/10">
                    {watchlist.map((item) => {
                      const q = quotesMap[item.ticker]?.quote;
                      return (
                        <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                          <div>
                            <div className="flex items-center gap-2 font-semibold text-white">
                              <span>{item.symbol}</span>
                              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/60">{item.venue}</span>
                              {item.pinned && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">Pinned</span>}
                            </div>
                            <div className="mt-0.5 text-sm text-white/40">
                              {item.name} · LTP {inr(q?.last)} {q?.change != null ? `(${q.change >= 0 ? '+' : ''}${q.change.toFixed(2)}%)` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => openOrderFor(item.ticker, 'BUY')}
                              className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/30"
                            >
                              Buy
                            </button>
                            <button
                              onClick={() => openOrderFor(item.ticker, 'SELL')}
                              className="rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/30"
                            >
                              Sell
                            </button>
                            <button
                              onClick={() => { setChartSourceTicker(item.ticker); setActiveTab('chart'); }}
                              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white/60 hover:text-white"
                            >
                              <Activity className="h-3.5 w-3.5 inline mr-1" />Chart
                            </button>
                            <button
                              onClick={() => setWatchlist(cur => cur.map(x => x.id === item.id ? { ...x, pinned: !x.pinned } : x))}
                              className={`flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors ${
                                item.pinned ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-white/[0.03] text-white/40 border-white/10 hover:text-white'
                              }`}
                            >
                              <Pin className="h-3.5 w-3.5" />
                              {item.pinned ? 'Pinned' : 'Pin'}
                            </button>
                            <button
                              onClick={() => setWatchlist(cur => cur.filter(x => x.id !== item.id))}
                              className="rounded-xl border border-white/10 p-2 text-white/40 hover:text-red-400 transition-colors"
                              aria-label={`Remove ${item.symbol}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </TabsContent>
          </div>
        </Tabs>
      </div>

      {/* Execution Modal — Matches OptionsOrderModal styling */}
      {isOwner && orderModalOpen && draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0a0c10] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-emerald-400" />
                  {draft.symbol} Paper Order
                </h3>
                <p className="text-xs text-white/40">{draft.ticker} · Paper Capital {shortInr(ledger?.balance)}</p>
              </div>
              <button onClick={() => setOrderModalOpen(false)} className="text-white/40 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                {(['BUY', 'SELL'] as const).map(side => (
                  <button
                    key={side}
                    onClick={() => setDraft(d => d ? { ...d, action: side, product: side === 'SELL' ? 'INTRADAY' : d.product } : d)}
                    className={`rounded-lg py-2 font-bold border ${
                      draft.action === side
                        ? side === 'BUY' ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300' : 'border-red-500/40 bg-red-500/20 text-red-300'
                        : 'border-white/10 bg-white/[0.02] text-white/40'
                    }`}
                  >
                    {side === 'BUY' ? 'BUY (LONG)' : 'SELL (SHORT)'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {([
                  ['MARKET_NOW', 'Execute Now'],
                  ['ARM_TRIGGER', 'Arm Trigger']
                ] as const).map(([mode, label]) => (
                  <button
                    key={mode}
                    onClick={() => setDraft(d => d ? { ...d, orderType: mode } : d)}
                    className={`rounded-lg py-2 font-semibold border ${
                      draft.orderType === mode ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200' : 'border-white/10 bg-white/[0.02] text-white/40'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-white/40 uppercase">Quantity</span>
                  <input
                    type="number"
                    min={1}
                    value={draft.qty}
                    onChange={(e) => setDraft(d => d ? { ...d, qty: Math.max(1, Number(e.target.value) || 1) } : d)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-white outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-white/40 uppercase">{draft.orderType === 'ARM_TRIGGER' ? 'Trigger ₹' : 'Price ₹'}</span>
                  <input
                    type="number"
                    step="0.05"
                    value={draft.price}
                    onChange={(e) => setDraft(d => d ? { ...d, price: Number(e.target.value) || 0 } : d)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-white outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="text-red-300/80 uppercase">Stop Loss</span>
                  <input
                    type="number"
                    step="0.05"
                    value={draft.stopLoss}
                    onChange={(e) => setDraft(d => d ? { ...d, stopLoss: Number(e.target.value) || 0 } : d)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-white outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-emerald-300/80 uppercase">Target 1</span>
                  <input
                    type="number"
                    step="0.05"
                    value={draft.target1}
                    onChange={(e) => setDraft(d => d ? { ...d, target1: Number(e.target.value) || 0 } : d)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-white outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-emerald-300/80 uppercase">Target 2</span>
                  <input
                    type="number"
                    step="0.05"
                    value={draft.target2}
                    onChange={(e) => setDraft(d => d ? { ...d, target2: Number(e.target.value) || 0 } : d)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-white outline-none"
                  />
                </label>
              </div>

              <div className="rounded-lg bg-white/[0.03] border border-white/10 p-3 flex justify-between text-white/60">
                <span>Est. Position Value</span>
                <strong className="text-white">{shortInr(draft.qty * draft.price)}</strong>
              </div>

              <button
                disabled={submitting}
                onClick={submitOrder}
                className={`w-full rounded-xl py-2.5 text-sm font-bold text-white transition-colors ${
                  draft.action === 'BUY' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-red-600 hover:bg-red-500'
                } disabled:opacity-50`}
              >
                {submitting ? 'Submitting…' : draft.orderType === 'ARM_TRIGGER' ? `Arm ${draft.action} Trigger` : `Place Paper ${draft.action}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default EquityTerminalPage;
