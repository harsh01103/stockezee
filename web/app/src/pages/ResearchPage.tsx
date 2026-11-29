import { useEffect, useState, useCallback, useRef } from 'react';
import {
    Brain, TrendingUp, Loader2, Target, ShieldAlert,
    BarChart2, Activity, CheckCircle2, Clock,
    Layers, ChevronDown, ChevronUp, ExternalLink,
    Zap, AlertTriangle, Eye, Play
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { LightweightChart } from '../components/LightweightChart';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ResearchBrief } from '../components/ResearchBrief';
import { TrendAssessment, type Assessment } from '../components/TrendAssessment';

/* ─── Types ─────────────────────────────────────────── */
interface TradePlan {
    id: string;
    run_id: string;
    symbol: string;
    date: string;
    setup_type: string;
    opportunity_score: number;
    trade_readiness: 'READY' | 'DEVELOPING' | 'EXTENDED' | 'NEAR_TRIGGER';
    entry_trigger: number;
    stop_loss: number;
    target_1: number;
    target_2: number;
    risk_reward: number;
    expected_horizon: string;
    confidence: number | null;
    thesis: {
        summary: string;
        bulletPoints: string[];
        score: string;
        assessment?: Assessment;
    };
    chart_annotations?: any[];
    fundamental_metrics?: any;
}

interface MarketRegime {
    date: string;
    regime_state: string;
    nifty_trend_score: number;
    breadth_above_50dma_pct: number;
    volatility_percentile: number;
}

/* ─── TradingView Widget ──────────────────────────── */

/* ─── Readiness Badge ─────────────────────────────── */
function ReadinessBadge({ readiness }: { readiness: string }) {
    const configs: Record<string, { bg: string; text: string; icon: any; label: string }> = {
        READY: { bg: 'bg-emerald-500/20', text: 'text-emerald-400', icon: CheckCircle2, label: 'Ready' },
        NEAR_TRIGGER: { bg: 'bg-amber-500/20', text: 'text-amber-400', icon: Zap, label: 'Near Trigger' },
        DEVELOPING: { bg: 'bg-blue-500/20', text: 'text-blue-400', icon: Clock, label: 'Developing' },
        EXTENDED: { bg: 'bg-red-500/20', text: 'text-red-400', icon: AlertTriangle, label: 'Extended' },
    };
    const cfg = configs[readiness] || configs.DEVELOPING;
    const Icon = cfg.icon;

    return (
        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.text}`}>
            <Icon className="w-3 h-3" />
            {cfg.label}
        </span>
    );
}

/* ─── Setup Type Badge ────────────────────────────── */
function SetupBadge({ type }: { type: string }) {
    const label = type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
    return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-caption font-bold uppercase tracking-wider bg-violet-500/20 text-violet-300 border border-violet-500/30">
            <Layers className="w-3 h-3" />
            {label}
        </span>
    );
}

/* ─── Regime Card ─────────────────────────────────── */
function RegimeCard({ regime }: { regime: MarketRegime | null }) {
    if (!regime) return null;

    const stateColors: Record<string, string> = {
        STRONG_RISK_ON: 'text-emerald-400',
        RISK_ON: 'text-green-400',
        SELECTIVE_BULL: 'text-lime-400',
        NEUTRAL: 'text-slate-400',
        SELECTIVE_BEAR: 'text-orange-400',
        RISK_OFF: 'text-red-400',
    };

    return (
        <div className="bg-[#0a0a0a] rounded-2xl border border-slate-800 p-5">
            <div className="flex items-center gap-2 mb-3">
                <Activity className="w-5 h-5 text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">NIFTY 50 regime</h3>
            </div>
            <div className={`text-2xl font-black ${stateColors[regime.regime_state] || 'text-slate-400'}`}>
                {regime.regime_state.replace(/_/g, ' ')}
                <div className="text-xs font-normal text-slate-400">Index trend through {regime.date}</div>
            </div>
            <div className="grid grid-cols-2 gap-3 mt-4">
                <div className="bg-slate-900/50 rounded-lg p-2.5 text-center">
                    <div className="text-caption text-slate-500 uppercase">Trend</div>
                    <div className="text-lg font-bold text-white">{regime.nifty_trend_score?.toFixed(0) || '—'}</div>
                </div>
                <div className="bg-slate-900/50 rounded-lg p-2.5 text-center">
                    <div className="text-caption text-slate-500 uppercase">20-session volatility percentile</div>
                    <div className="text-lg font-bold text-white">{regime.volatility_percentile?.toFixed(0) || '—'}</div>
                </div>
            </div>
        </div>
    );
}

/* ─── Stock Card ──────────────────────────────────── */
function StockCard({ plan, onSelect, isSelected }: { plan: TradePlan; onSelect: () => void; isSelected: boolean }) {
    const [expanded, setExpanded] = useState(false);
    const rr = plan.risk_reward?.toFixed(1) || '—';

    return (
        <motion.div
            layout
            className={`bg-[#0a0a0a] rounded-2xl border transition-all duration-300 cursor-pointer ${isSelected ? 'border-emerald-500/60 shadow-lg shadow-emerald-500/10' : 'border-slate-800 hover:border-slate-600'}`}
            onClick={onSelect}
        >
            <div className="p-5">
                {/* Header */}
                <div className="flex items-start justify-between mb-3">
                    <div>
                        <div className="flex items-center gap-2.5 mb-1">
                            <span className="text-lg font-black text-white">{plan.symbol}</span>
                            <ReadinessBadge readiness={plan.trade_readiness} />
                        </div>
                        <SetupBadge type={plan.setup_type} />
                    </div>
                    <div className="text-right">
                        <div className="text-3xl font-black text-white">{plan.opportunity_score?.toFixed(0)}</div>
                        <div className="text-caption text-slate-500 uppercase tracking-wider">Opportunity score</div>
                        {plan.thesis?.assessment && <div className="text-xs text-cyan-300">{plan.thesis.assessment.direction} ·
                            {' '}{plan.thesis.assessment.confidence?.rate != null ? Math.round(plan.thesis.assessment.confidence.rate*100)+'% directional confidence' : 'Confidence unscored'}</div>}
                    </div>
                </div>

                {/* Fundamentals Quick View */}
                {plan.fundamental_metrics && plan.fundamental_metrics.peRatio && (
                    <div className="flex gap-2 mt-2 mb-2">
                        <span className="text-caption px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            P/E: {plan.fundamental_metrics.peRatio.toFixed(1)}
                        </span>
                        {plan.fundamental_metrics.roe && (
                            <span className="text-caption px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                                ROE: {(plan.fundamental_metrics.roe * 100).toFixed(1)}%
                            </span>
                        )}
                        {plan.fundamental_metrics.revenueGrowth && (
                            <span className="text-caption px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                                Rev Growth: {(plan.fundamental_metrics.revenueGrowth * 100).toFixed(1)}%
                            </span>
                        )}
                    </div>
                )}

                {/* Levels Grid */}
                <div className="grid grid-cols-4 gap-2 mt-4">
                    <div className="bg-emerald-500/10 rounded-lg p-2 text-center">
                        <div className="text-micro text-emerald-400/70 uppercase font-bold">Entry</div>
                        <div className="text-sm font-bold text-emerald-400">₹{plan.entry_trigger?.toFixed(1)}</div>
                    </div>
                    <div className="bg-red-500/10 rounded-lg p-2 text-center">
                        <div className="text-micro text-red-400/70 uppercase font-bold">Stop</div>
                        <div className="text-sm font-bold text-red-400">₹{plan.stop_loss?.toFixed(1)}</div>
                    </div>
                    <div className="bg-cyan-500/10 rounded-lg p-2 text-center">
                        <div className="text-micro text-cyan-400/70 uppercase font-bold">Target</div>
                        <div className="text-sm font-bold text-cyan-400">₹{plan.target_1?.toFixed(1)}</div>
                    </div>
                    <div className="bg-violet-500/10 rounded-lg p-2 text-center">
                        <div className="text-micro text-violet-400/70 uppercase font-bold">R:R</div>
                        <div className={`text-sm font-bold ${Number(rr) >= 2 ? 'text-emerald-400' : 'text-amber-400'}`}>{rr}</div>
                    </div>
                </div>

                {/* Expand Toggle */}
                <button
                    onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
                    className="flex items-center gap-1 mt-3 text-xs text-slate-500 hover:text-white transition-colors"
                >
                    {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    {expanded ? 'Hide' : 'Show'} Analysis
                </button>

                {/* Thesis */}
                <AnimatePresence>
                    {expanded && (
                        <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden"
                        >
                            <div className="mt-3 pt-3 border-t border-slate-800">
                                <p className="text-sm text-slate-300 leading-relaxed">
                                    {plan.thesis?.summary || 'No analysis available.'}
                                </p>
                                {plan.thesis?.bulletPoints && (
                                    <ul className="mt-2 space-y-1">
                                        {plan.thesis.bulletPoints.map((bp, i) => (
                                            <li key={i} className="flex items-start gap-2 text-xs text-slate-400">
                                                <CheckCircle2 className="w-3 h-3 mt-0.5 text-emerald-500 shrink-0" />
                                                {bp}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                <div className="flex items-center gap-4 mt-3 text-caption text-slate-600">
                                    <span>Horizon: {plan.expected_horizon || '—'}</span>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </motion.div>
    );
}

/* ─── Main Page ──────────────────────────────────── */
export function ResearchPage() {
    const [watchlist, setWatchlist] = useState<TradePlan[]>([]);
    const [regime, setRegime] = useState<MarketRegime | null>(null);
    const [loading, setLoading] = useState(true);
    const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
    const [horizon, setHorizon] = useState<'all' | 'next_session' | 'next_week'>('all');
    const [showArchive,setShowArchive]=useState(false);
    const [isPipelineRunning, setIsPipelineRunning] = useState(false);
    const [pipelineRun, setPipelineRun] = useState<any>(null);
    const [selectedStockData, setSelectedStockData] = useState<any>(null);
    const [detailError, setDetailError] = useState('');
    const detailRequest = useRef(0);

    const [dataError, setDataError] = useState('');
    const [statusError, setStatusError] = useState('');
    const [lastCompleted, setLastCompleted] = useState<string | null>(null);
    const [coverage, setCoverage] = useState<{priced:number; momentum:number; patterns:number; setups:number; universe:number} | null>(null);

    const fetchData = useCallback(async (isBackground = false) => {
        if (!isBackground) setLoading(true);
        try {
            const [watchlistRes, regimeRes] = await Promise.all([
                axios.get(`/api/research/watchlist?horizon=${horizon}`),
                axios.get('/api/research/regime')
            ]);
            setDataError('');
            setLastCompleted(watchlistRes.data.run?.end_time ?? null);
            const scan = watchlistRes.data.run;
            setCoverage(scan?.summary ? {...scan.summary, setups:scan.setups, universe:scan.universe} : null);
            if (watchlistRes.data.success) setWatchlist(watchlistRes.data.watchlist || []);
            if (regimeRes.data.success) setRegime(regimeRes.data.regime || null);
        } catch (err) {
            setDataError(axios.isAxiosError(err) ? err.response?.data?.error || err.message : 'Research data unavailable');
        } finally {
            if (!isBackground) setLoading(false);
        }
    }, [horizon]);

    const fetchStatus = useCallback(async () => {
        try {
            const res = await axios.get('/api/research/status');
            setStatusError('');
            if (res.data.success && res.data.run) {
                setPipelineRun(res.data.run);
                if (res.data.run.status === 'RUNNING') {
                    setIsPipelineRunning(true);
                } else {
                    setIsPipelineRunning(prev => {
                        if (prev) {
                            // Run just transitioned to completed, fetch latest trade plans
                            fetchData(true);
                        }
                        return false;
                    });
                }
            }
        } catch (err) {
            setStatusError(axios.isAxiosError(err) ? err.response?.data?.error || err.message : 'Run status unavailable');
        }
    }, [fetchData]);

    useEffect(() => { 
        fetchData(); 
        fetchStatus(); 
    }, [fetchData, fetchStatus]);

    useEffect(() => {
        let interval: any;
        if (isPipelineRunning) {
            interval = setInterval(() => {
                fetchStatus();
                fetchData(true);
            }, 3000);
        }
        return () => {
            if (interval) clearInterval(interval);
        };
    }, [isPipelineRunning, fetchStatus, fetchData]);

    const handleSelectStock = async ({ symbol, run_id }: TradePlan) => {
        const request = ++detailRequest.current;
        setSelectedSymbol(symbol);
        setSelectedStockData(null);
        setDetailError('');
        try {
            const res = await axios.get(`/api/research/stock/${encodeURIComponent(symbol)}`, { params: { runId: run_id } });
            if (request === detailRequest.current && res.data.success) {
                setSelectedStockData(res.data);
            }
        } catch {
            if (request === detailRequest.current) setDetailError('Stock details could not be loaded. Select this stock to retry.');
        }
    };

    const readyCount = watchlist.filter(w => w.trade_readiness === 'READY').length;
    const devCount = watchlist.filter(w => w.trade_readiness === 'DEVELOPING').length;

    const handleRunPipeline = async () => {
        setIsPipelineRunning(true);
        try {
            const res = await axios.post('/api/research/run');
            if (res.data.success) {
                fetchStatus();
            } else {
                alert('Failed to start pipeline: ' + res.data.error);
                setIsPipelineRunning(false);
            }
        } catch (err: any) {
            alert('Error triggering pipeline: ' + (err.response?.data?.error || err.message));
            setIsPipelineRunning(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#050505] px-4 py-6 max-w-7xl mx-auto">
            {/* Page Header */}
            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 flex items-center justify-center">
                        <Brain className="w-6 h-6 text-white" />
                    </div>
                    <div>
                        <h1 className="text-2xl font-black text-white tracking-tight">Deep Research Engine</h1>
                        <p className="text-xs text-slate-500">Indian Equity Swing & Momentum Intelligence</p>
                    </div>
                </div>
                <div className="flex gap-2"><button aria-pressed={!showArchive} onClick={()=>setShowArchive(false)} className="rounded-lg border border-cyan-900 px-3 py-2 text-cyan-300">Current market</button>
                    <button aria-pressed={showArchive} onClick={()=>setShowArchive(true)} className="rounded-lg border border-slate-700 px-3 py-2 text-slate-300">Saved scans</button></div>
            </div>
            {!showArchive ? <ResearchBrief/> : <>
                <h2 className="mb-3 text-lg text-white">Saved end-of-day scans</h2>
                <div className="mb-4 flex flex-wrap gap-1 bg-slate-900 rounded-xl p-1">
                    {[
                        { key: 'all', label: 'All' },
                        { key: 'next_session', label: 'Next Session' },
                        { key: 'next_week', label: 'Next Week' },
                    ].map(tab => (
                        <button
                            key={tab.key}
                            onClick={() => setHorizon(tab.key as any)}
                            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${horizon === tab.key
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'text-slate-500 hover:text-white hover:bg-white/5'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                    <button
                        onClick={handleRunPipeline}
                        disabled={isPipelineRunning}
                        className={`ml-2 px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all ${
                            isPipelineRunning 
                                ? 'bg-slate-800 text-slate-500 cursor-not-allowed' 
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                        }`}
                    >
                        {isPipelineRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                        {isPipelineRunning ? 'Running...' : 'Run Pipeline'}
                    </button>
                </div>
            {(dataError || statusError) && <p role="alert" className="mb-4 text-amber-400">Research service unavailable. {dataError || statusError}</p>}
            {['FAILED', 'INTERRUPTED'].includes(pipelineRun?.status) && <p role="alert" className="mb-4 text-amber-400">Research run {pipelineRun.status.toLowerCase()}. {pipelineRun.errors?.message}</p>}
            {lastCompleted && <p className="mb-4 text-sm text-slate-400">Watchlist from the scan completed {new Date(lastCompleted).toLocaleString()}.</p>}
            {coverage && <p className="mb-4 text-sm text-slate-300">The scan found usable prices for {coverage.priced} of {coverage.universe} equities.
                {' '}{coverage.momentum} passed liquidity and momentum checks, {coverage.patterns} passed the chart-pattern checks, and {coverage.setups} qualified for the watchlist.</p>}
            {/* Pipeline progress tracker */}
            {pipelineRun && pipelineRun.status === 'RUNNING' && (() => {
                const stages = [
                    { key: 'UNIVERSE', label: '1. Universe', desc: 'Building equity list' },
                    { key: 'INGESTION', label: '2. Ingestion', desc: 'Fetching OHLCV data' },
                    { key: 'COMPUTE', label: '3. Momentum Gate', desc: 'Liquidity & trend filters' },
                    { key: 'DEEP_ANALYSIS', label: '4. Technical Scan', desc: 'Pattern detection' },
                    { key: 'FUNDAMENTALS', label: '5. Fundamentals', desc: 'Financial health scoring' },
                    { key: 'SENTIMENT', label: '6. Filings', desc: 'Documents & sources' },
                    { key: 'FUSION', label: '7. Fusion', desc: 'Score & trade plan' },
                ];
                const stageOrder = stages.map(s => s.key);
                const currentIdx = stageOrder.indexOf(pipelineRun.current_stage);
                return (
                    <div className="mb-6 bg-slate-900 border border-slate-800 rounded-xl p-5 overflow-hidden relative">
                        <div className="flex items-center gap-2 mb-4">
                            <Activity className="w-4 h-4 text-emerald-500 animate-pulse" />
                            <span className="text-slate-300 font-semibold tracking-wide text-xs uppercase">
                                Pipeline Running — Stage {currentIdx + 1}/{stages.length}
                            </span>
                            <span className="ml-auto text-xs text-slate-500 font-mono">
                                {pipelineRun.current_stage === 'UNIVERSE' ? 'Building Universe...' :
                                 `${pipelineRun.processed_symbols ?? 0} / ${pipelineRun.universe_size ?? '…'} stocks with price data`}
                            </span>
                        </div>
                        <div className="flex gap-1.5">
                            {stages.map((stage, i) => {
                                const isActive = i === currentIdx;
                                const isCompleted = i < currentIdx;
                                return (
                                    <div key={stage.key} className="flex-1 relative">
                                        <div className={`h-1.5 rounded-full transition-all duration-500 ${
                                            isCompleted ? 'bg-emerald-500' :
                                            isActive ? 'bg-emerald-500 animate-pulse' :
                                            'bg-slate-800'
                                        }`} />
                                        <div className={`mt-2 text-center transition-colors ${
                                            isActive ? 'text-emerald-400' :
                                            isCompleted ? 'text-slate-400' :
                                            'text-slate-700'
                                        }`}>
                                            <div className="text-micro font-bold uppercase tracking-wider">{stage.label}</div>
                                            <div className="text-micro mt-0.5 hidden lg:block">{stage.desc}</div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                );
            })()}

            {/* Stats Bar */}
            <div className="grid grid-cols-4 gap-3 mb-6">
                <div className="bg-[#0a0a0a] rounded-xl border border-slate-800 p-4 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                        <Target className="w-5 h-5 text-emerald-400" />
                    </div>
                    <div>
                        <div className="text-2xl font-black text-white">{readyCount}</div>
                        <div className="text-caption text-slate-500 uppercase tracking-wider">Ready Now</div>
                    </div>
                </div>
                <div className="bg-[#0a0a0a] rounded-xl border border-slate-800 p-4 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                        <Eye className="w-5 h-5 text-blue-400" />
                    </div>
                    <div>
                        <div className="text-2xl font-black text-white">{devCount}</div>
                        <div className="text-caption text-slate-500 uppercase tracking-wider">Developing</div>
                    </div>
                </div>
                <div className="bg-[#0a0a0a] rounded-xl border border-slate-800 p-4 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-violet-500/10 flex items-center justify-center">
                        <BarChart2 className="w-5 h-5 text-violet-400" />
                    </div>
                    <div>
                        <div className="text-2xl font-black text-white">{watchlist.length}</div>
                        <div className="text-caption text-slate-500 uppercase tracking-wider">Total Setups</div>
                    </div>
                </div>
                <RegimeCard regime={regime} />
            </div>

            {/* Main Content */}
            {loading ? (
                <div className="flex flex-col items-center justify-center py-20">
                    <Loader2 className="w-10 h-10 text-emerald-500 animate-spin mb-4" />
                    <p className="text-slate-500 text-sm">Loading Deep Research Intelligence...</p>
                </div>
            ) : dataError ? null : watchlist.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 bg-[#0a0a0a] rounded-2xl border border-slate-800">
                    <ShieldAlert className="w-12 h-12 text-amber-500/50 mb-4" />
                    <h3 className="text-lg font-bold text-white mb-1">{lastCompleted ? 'No High-Conviction Setups' : 'No completed scan yet'}</h3>
                    <p className="text-sm text-slate-500 max-w-md text-center">
                        {lastCompleted ? 'No stocks met the criteria for this horizon in the latest completed scan.' : 'Start a research scan to build the watchlist.'}
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
                    {/* Left: Candidate List */}
                    <div className="lg:col-span-2 space-y-3 max-h-[calc(100vh-280px)] overflow-y-auto pr-2 custom-scrollbar">
                        {watchlist.map(plan => (
                            <StockCard
                                key={plan.id || plan.symbol}
                                plan={plan}
                                onSelect={() => handleSelectStock(plan)}
                                isSelected={selectedSymbol === plan.symbol}
                            />
                        ))}
                    </div>

                    {/* Right: Interactive Chart & Analysis */}
                    <div className="lg:col-span-3">
                        <ErrorBoundary fallbackTitle="Chart Display Notice">
                            {selectedSymbol ? (
                                <div className="space-y-4">
                                    {detailError && <p role="alert" className="text-amber-400">{detailError}</p>}
                                    <div className="bg-[#0a0a0a] rounded-2xl border border-slate-800 p-4">
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 flex items-center justify-center">
                                                <TrendingUp className="w-4 h-4 text-cyan-400" />
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <h2 className="text-xl font-black text-white">{selectedSymbol}</h2>
                                                    {selectedStockData?.plan?.trade_readiness && (
                                                        <ReadinessBadge readiness={selectedStockData.plan.trade_readiness} />
                                                    )}
                                                    {selectedStockData?.plan?.setup_type && (
                                                        <SetupBadge type={selectedStockData.plan.setup_type} />
                                                    )}
                                                </div>
                                                <p className="text-xs text-slate-500">Interactive Technical Candlestick Chart & Engineered Levels</p>
                                            </div>
                                            <a
                                                href={`https://www.tradingview.com/chart/?symbol=NSE:${selectedSymbol}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="ml-auto text-xs text-slate-400 hover:text-cyan-400 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 transition-colors"
                                            >
                                                TradingView <ExternalLink className="w-3.5 h-3.5" />
                                            </a>
                                        </div>

                                        {selectedStockData?.ohlcv?.length ? (() => {
                                            let parsedAnnotations: any[] = [];
                                            try {
                                                const raw = selectedStockData.annotations;
                                                if (Array.isArray(raw)) parsedAnnotations = raw;
                                                else if (typeof raw === 'string' && raw.length > 0) parsedAnnotations = JSON.parse(raw);
                                                else if (raw && typeof raw === 'object') parsedAnnotations = [raw];
                                            } catch { /* ignore parse errors */ }
                                            return (
                                                <LightweightChart 
                                                    data={selectedStockData.ohlcv} 
                                                    annotations={parsedAnnotations}
                                                    plan={selectedStockData.plan}
                                                />
                                            );
                                        })() : selectedStockData ? <p className="text-sm text-slate-400">No completed price bars are available for this chart.</p> : !detailError && (
                                            <div className="flex flex-col items-center justify-center h-[480px] bg-[#050505] rounded-xl border border-slate-800/80">
                                                <Loader2 className="w-8 h-8 text-emerald-500 animate-spin mb-3" />
                                                <p className="text-sm text-slate-400">Loading Chart Data for {selectedSymbol}...</p>
                                            </div>
                                        )}
                                    </div>

                                    {/* Stock Deep Analysis & Thesis */}
                                    {selectedStockData?.plan && (
                                        <div className="bg-[#0a0a0a] rounded-2xl border border-slate-800 p-5 space-y-4">
                                            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                                                <div>
                                                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">Research Trade Plan</h3>
                                                    <p className="text-xs text-slate-500">Quantitative Target & Invalidation Levels</p>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-2xl font-black text-emerald-400">
                                                        {selectedStockData.plan.opportunity_score?.toFixed(0)}
                                                    </div>
                                                    <div className="text-caption text-slate-500 uppercase">Opportunity Score</div>
                                                </div>
                                            </div>

                                            {/* Key Trade Levels Grid */}
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                                <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3 text-center">
                                                    <div className="text-caption text-emerald-400 font-semibold uppercase">Entry Trigger</div>
                                                    <div className="text-base font-black text-emerald-400">
                                                        ₹{selectedStockData.plan.entry_trigger?.toFixed(1) || '—'}
                                                    </div>
                                                </div>
                                                <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 text-center">
                                                    <div className="text-caption text-red-400 font-semibold uppercase">Stop Loss</div>
                                                    <div className="text-base font-black text-red-400">
                                                        ₹{selectedStockData.plan.stop_loss?.toFixed(1) || '—'}
                                                    </div>
                                                </div>
                                                <div className="bg-cyan-500/10 border border-cyan-500/20 rounded-xl p-3 text-center">
                                                    <div className="text-caption text-cyan-400 font-semibold uppercase">Target 1</div>
                                                    <div className="text-base font-black text-cyan-400">
                                                        ₹{selectedStockData.plan.target_1?.toFixed(1) || '—'}
                                                    </div>
                                                </div>
                                                <div className="bg-violet-500/10 border border-violet-500/20 rounded-xl p-3 text-center">
                                                    <div className="text-caption text-violet-400 font-semibold uppercase">Risk : Reward</div>
                                                    <div className="text-base font-black text-violet-400">
                                                        1 : {selectedStockData.plan.risk_reward?.toFixed(1) || '—'}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Thesis & Analysis */}
                                            {selectedStockData.plan.thesis?.assessment
                                                ? <TrendAssessment key={selectedStockData.plan.id} assessment={selectedStockData.plan.thesis.assessment}
                                                    plan={selectedStockData.plan} earningsDates={selectedStockData.plan.thesis.earningsDates}/>
                                                : <p className="text-xs text-slate-400">This archived plan predates directional confidence scoring.</p>}
                                            {selectedStockData.plan.thesis && (
                                                <div className="bg-slate-900/60 rounded-xl p-4 border border-slate-800">
                                                    <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wide mb-2">
                                                        Algorithmic Thesis
                                                    </h4>
                                                    <p className="text-sm text-slate-300 leading-relaxed mb-3">
                                                        {selectedStockData.plan.thesis.summary}
                                                    </p>
                                                    {selectedStockData.plan.thesis.bulletPoints && selectedStockData.plan.thesis.bulletPoints.length > 0 && (
                                                        <ul className="space-y-1.5">
                                                            {selectedStockData.plan.thesis.bulletPoints.map((bp: string, i: number) => (
                                                                <li key={i} className="flex items-start gap-2 text-xs text-slate-400">
                                                                    <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-400 shrink-0" />
                                                                    <span>{bp}</span>
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    )}
                                                    {selectedStockData.plan.thesis.documents?.map((doc: {url:string; title:string; source:string; date:string; excerpt?:string; facts?:{metric:string;value:string;period:string;excerpt?:string}[]}) =>
                                                        <div key={doc.url} className="mt-3 text-sm text-slate-300">
                                                            <a href={doc.url} target="_blank" rel="noreferrer" className="text-cyan-300 underline">{doc.title}</a>
                                                            <span className="ml-2 text-xs">{doc.source} · {doc.date}</span>
                                                            {doc.excerpt && <p>{doc.excerpt}</p>}
                                                            {doc.facts?.map((fact,i) => <p key={i}>{fact.metric.toLowerCase().replaceAll('_',' ')} · {fact.value} · {fact.period}{fact.excerpt && <q className="block text-slate-400">{fact.excerpt}</q>}</p>)}
                                                        </div>)}
                                                    <div className="flex items-center gap-6 mt-4 pt-3 border-t border-slate-800/80 text-xs text-slate-400">
                                                        <span>Expected horizon <strong className="text-white">{selectedStockData.plan.expected_horizon || 'Unavailable'}</strong></span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center h-[500px] bg-[#0a0a0a] rounded-2xl border border-slate-800">
                                    <BarChart2 className="w-12 h-12 text-slate-700 mb-3" />
                                    <p className="text-sm text-slate-400 font-medium">Select a stock to view its chart & intelligence</p>
                                    <p className="text-xs text-slate-600 mt-1">Click on any candidate card on the left</p>
                                </div>
                            )}
                        </ErrorBoundary>
                    </div>
                </div>
            )}
            </>}
        </div>
    );
}
