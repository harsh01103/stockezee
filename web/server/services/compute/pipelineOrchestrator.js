import { createHash } from 'node:crypto';
import { Queue, Worker } from 'bullmq';
import { connection } from '../queue/connection.js';
import { UniverseBuilder } from '../universe/universeBuilder.js';
import { SecurityMaster } from '../universe/securityMaster.js';
import { DataAcquisitionManager } from '../ingestion/providerInterface.js';
import { YahooFinanceProvider } from '../ingestion/providers/yahooFinanceProvider.js';
import { FeatureEngine } from './featureEngine.js';
import { TechnicalEngine } from './technicalEngine.js';
import { PatternEngine } from './patternEngine.js';
import { FusionEngine } from './fusionEngine.js';
import { FundamentalEngine } from './fundamentalEngine.js';
import { completedBars, relativePerformance } from './priceResearch.js';
import { assessTrend } from './trendAssessment.js';
import { SectorRotationEngine } from './sectorRotationEngine.js';
import { docIntelPipeline } from '../docintel/pipeline.js';
import { regimeEngine } from '../regime/regimeEngine.js';
import YahooFinance from 'yahoo-finance2';
const yahooFinance = new YahooFinance();
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const supabase = createClient(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE
);

const acquisitionManager = new DataAcquisitionManager();
acquisitionManager.registerProvider(new YahooFinanceProvider());

// The desktop launcher runs a single API process. A local scan can execute the same
// stages in order when the configured Redis service is unavailable.
const distributed = await connection.connect().then(() => true, () => false);
if (!distributed) connection.disconnect();
const handlers = new Map();
const queues = new Map();
const localRuns = new Map();
export const runSummary = run => run?.research_summary ?? run?.errors?.research_summary ?? null;

function register(name, handler, concurrency = 1) {
    handlers.set(name, handler);
    if (distributed) {
        queues.set(name, new Queue(name, { connection }));
        const worker = new Worker(name, handler, { connection, concurrency });
        worker.on('failed', (job, error) => {
            if (job && job.attemptsMade >= (job.opts.attempts || 1)) {
                failRun(job.data.runId, error).catch(err => console.error('[Research] Could not persist failure:', err.message));
            }
        });
    }
}

export async function runProgress(run) {
    if (run.status !== 'RUNNING') return run.status === 'COMPLETED' ? run.universe_size : 0;
    if (localRuns.has(run.id)) return localRuns.get(run.id).processed;
    if (run.model_version === 'local-v1' || !distributed) return null;
    const counts = await connection.hvals(`run:${run.id}:ingested`);
    return counts.reduce((sum, value) => sum + Number(value), 0);
}

/**
 * Triggers the full nightly analysis pipeline.
 */
export async function startNightlyPipeline(runId) {
    console.log(`[Pipeline] Starting nightly run: ${runId}`);
    if (!distributed && localRuns.size) return localRuns.keys().next().value;
    if (!distributed) localRuns.set(runId, { processed: 0, finished: new Map() });
    try {
        await supabase.from('analysis_runs').insert({
            id: runId, status: 'RUNNING', current_stage: 'UNIVERSE',
            model_version: distributed ? 'queue-v2' : 'local-v1', start_time: new Date().toISOString()
        }).throwOnError();
        if (distributed) {
            await queues.get('UniverseQueue').add('build_universe', { runId }, { jobId: runId, attempts: 3 });
        } else {
            setImmediate(() => handlers.get('UniverseQueue')({ data: { runId } })
                .catch(error => failRun(runId, error))
                .catch(error => console.error('[Research] Could not persist failure:', error.message))
                .finally(() => localRuns.delete(runId)));
        }
        return runId;
    } catch (error) {
        localRuns.delete(runId);
        await failRun(runId, error);
        throw error;
    }
}

async function failRun(runId, error) {
    await supabase.from('analysis_runs').update({
        status: 'FAILED', errors: { message: error.message }, end_time: new Date().toISOString()
    }).eq('id', runId).eq('status', 'RUNNING').throwOnError();
}

async function enqueue(queue, name, batch, payload) {
    const stages = { compute_features: 'COMPUTE', deep_analysis: 'DEEP_ANALYSIS', fundamental_scan: 'FUNDAMENTALS',
        sentiment_scan: 'SENTIMENT', evidence_fusion: 'FUSION' };
    if (stages[name]) {
        await supabase.from('analysis_runs').update({ current_stage: stages[name] })
            .eq('id', batch.runId).eq('status', 'RUNNING').throwOnError();
    }
    const data = { ...batch, ...payload };
    if (!distributed) return handlers.get(queue)({ data });
    await queues.get(queue).add(name, data, {
        jobId: `${batch.runId}-${batch.index}`, attempts: 2,
        backoff: { type: 'exponential', delay: 5000 }
    });
}

async function finishBatch({ runId, index, total, priced = 0, momentum = 0, patterns = 0 }) {
    const key = `run:${runId}:outcomes`;
    const outcome = { priced, momentum, patterns };
    let finished;
    if (distributed) {
        await connection.hset(key, index, JSON.stringify(outcome));
        await connection.expire(key, 30 * 86400);
        finished = await connection.hlen(key);
    } else {
        finished = localRuns.get(runId).finished.set(index, outcome).size;
    }
    if (finished === total) {
        const outcomes = distributed ? (await connection.hvals(key)).map(value => JSON.parse(value)) : [...localRuns.get(runId).finished.values()];
        const summary = {priced:0, momentum:0, patterns:0};
        for (const result of outcomes) for (const key of Object.keys(summary)) summary[key] += result[key];
        if (!summary.priced) throw new Error('No symbols returned usable daily prices.');
        const {count} = await supabase.from('trade_plans').select('id', {count:'exact', head:true}).eq('run_id',runId).throwOnError();
        const completed = {
            status: 'COMPLETED', current_stage: 'DONE', candidates_remaining: count, end_time: new Date().toISOString()
        };
        const finish = values => supabase.from('analysis_runs').update(values).eq('id', runId).eq('status','RUNNING');
        const {error} = await finish({...completed,research_summary:summary});
        if (error) {
            if (!['PGRST204','42703'].includes(error.code) || !error.message.includes('research_summary')) throw error;
            // Older installations have only one JSON diagnostics field on the run.
            await finish({...completed,errors:{research_summary:summary}}).throwOnError();
        }
    }
}

// ─────────────────────────────────────────────────────────
// STAGE 1: UNIVERSE — Build active universe from Upstox
// ─────────────────────────────────────────────────────────
register('UniverseQueue', async (job) => {
    const { runId } = job.data;
    console.log(`[UniverseWorker] Building universe for run ${runId}...`);

    const builder = new UniverseBuilder();
    const fullUniverse = await builder.buildDailyUniverse();

    const insertChunkSize = 100;
    for (let i = 0; i < fullUniverse.length; i += insertChunkSize) {
        const chunk = fullUniverse.slice(i, i + insertChunkSize);
        await SecurityMaster.upsertSymbolsBatch(chunk);
    }

    const activeRecords = await SecurityMaster.getActiveUniverse();
    const activeSymbols = activeRecords.map(r => r.symbol);
    const exchange = new Map(activeRecords.map(r => [r.symbol, r.exchange]));

    if (!activeSymbols.length) throw new Error('The active equity universe is empty');
    console.log(`[UniverseWorker] Universe built: ${activeSymbols.length} active equities.`);

    await supabase.from('analysis_runs').update({
        current_stage: 'INGESTION',
        universe_size: activeSymbols.length
    }).eq('id', runId).eq('status', 'RUNNING').throwOnError();

    const chunkSize = 200;
    for (let i = 0; i < activeSymbols.length; i += chunkSize) {
        const chunk = activeSymbols.slice(i, i + chunkSize);
        const batch = { runId, index: i / chunkSize, total: Math.ceil(activeSymbols.length / chunkSize) };
        const bse = chunk.filter(symbol => String(exchange.get(symbol)).startsWith('BSE'));
        await enqueue('IngestionQueue', 'ingest_batch', batch, { symbols: chunk, bse });
    }
});

// ─────────────────────────────────────────────────────────
// STAGE 2: INGESTION — Verify data freshness, fetch if stale
// ─────────────────────────────────────────────────────────
register('IngestionQueue', async (job) => {
    const { symbols, ...batch } = job.data;
    const { runId } = batch;
    console.log(`[IngestionWorker] Verifying/ingesting OHLCV for ${symbols.length} stocks...`);


    const available = [];
    for (const symbol of symbols) {
        console.log(`[IngestionWorker] Processing data for: ${symbol}`);
        try {
            const { data: existing } = await supabase
                .from('daily_ohlcv')
                .select('date')
                .eq('symbol', symbol)
                .order('date', { ascending: false })
                .limit(1).throwOnError();

            let needsUpdate = true;
            if (existing && existing.length > 0) {
                const local = new Date(Date.now() + 330 * 60000);
                if (local.getUTCHours()*60+local.getUTCMinutes() < 940) local.setUTCDate(local.getUTCDate()-1);
                while ([0,6].includes(local.getUTCDay())) local.setUTCDate(local.getUTCDate()-1);
                needsUpdate = existing[0].date < local.toISOString().slice(0,10);
            }

            if (!needsUpdate) {
                available.push(symbol);
                continue;
            }

            const { count } = await supabase
                .from('daily_ohlcv')
                .select('*', { count: 'exact', head: true })
                .eq('symbol', symbol).throwOnError();

            const endDate = new Date();
            const startDate = new Date();
            startDate.setFullYear(endDate.getFullYear() - 2);
            if (count >= 250 && existing?.length) startDate.setTime(Math.max(startDate.getTime(), Date.parse(existing[0].date)));

            const data = await acquisitionManager.fetchHistoricalOHLCV(batch.bse?.includes(symbol) ? symbol + '.BO' : symbol, startDate, endDate);
            const complete = completedBars(data ?? []);
            if (complete.length && Date.now() - Date.parse(complete.at(-1).date) < 5 * 86400000) {
                const mapped = complete.map(q => ({
                    symbol, date: q.date,
                    open: q.open, high: q.high, low: q.low, close: q.close,
                    volume: q.volume, traded_value: q.traded_value
                }));
                await supabase.from('daily_ohlcv').upsert(mapped, { onConflict: 'symbol,date' }).throwOnError();
                available.push(symbol);
            }
        } catch (e) {
            console.warn(`[IngestionWorker] Failed for ${symbol}: ${e.message}`);
            // A provider outage is not a delisting. Keep the symbol eligible on the next run.
        }
        await new Promise(r => setTimeout(r, 100 + Math.random() * 200));
    }

    const progress = `run:${runId}:ingested`;
    if (distributed) {
        await connection.hset(progress, batch.index, available.length);
        await connection.expire(progress, 30 * 86400);
    } else {
        localRuns.get(runId).processed += available.length;
    }
    batch.priced = available.length;
    if (!available.length) return finishBatch(batch);
    await enqueue('ComputeQueue', 'compute_features', batch, { symbols: available });
}, 3);

let benchmarkCache = null;
let benchmarkCacheTime = 0;

async function getBenchmarks() {
    const now = Date.now();
    if (benchmarkCache && (now - benchmarkCacheTime < 3600000)) {
        return benchmarkCache;
    }
    const endDate = new Date();
    const startDate = new Date();
    startDate.setFullYear(endDate.getFullYear() - 2);

    const fetchQuotes = async (sym) => {
        try {
            const chartRes = await yahooFinance.chart(sym, { period1: startDate, period2: endDate, interval: '1d' });
            return completedBars(chartRes?.quotes ?? []);
        } catch (e) {
            console.warn(`[ComputeWorker] Failed to fetch benchmark ${sym}: ${e.message}`);
            return [];
        }
    };

    const niftyQuotes = await fetchQuotes('^NSEI');

    // Ingest ^NSEI to daily_ohlcv so regimeEngine can use it
    if (niftyQuotes.length > 0) {
        const mapped = niftyQuotes.map(q => ({
            symbol: '^NSEI',
            date: new Date(q.date).toISOString().split('T')[0],
            open: q.open,
            high: q.high ?? q.open,
            low: q.low ?? q.open,
            close: q.close,
            volume: q.volume || 0,
            traded_value: (q.close || 0) * (q.volume || 0)
        }));
        try {
            await supabase.from('security_master').upsert({ symbol: '^NSEI', company_name: 'NIFTY 50', exchange: 'NSE', instrument_type: 'INDEX', instrument_id: '^NSEI', is_active: false }, { onConflict: 'symbol' }).throwOnError();
            await supabase.from('daily_ohlcv').upsert(mapped, { onConflict: 'symbol,date' }).throwOnError();
            await regimeEngine.fetchAndClassify(supabase);
        } catch (e) {
            console.warn(`[ComputeWorker] Benchmark/regime upsert note: ${e.message}`);
        }
    }

    if (niftyQuotes.length < 67) throw new Error('Insufficient NIFTY benchmark history for relative strength');
    benchmarkCache = {
        niftyPrices: niftyQuotes
    };
    benchmarkCacheTime = now;
    console.log(`[ComputeWorker] Loaded ${niftyQuotes.length} NIFTY 50 sessions.`);
    return benchmarkCache;
}

// ─────────────────────────────────────────────────────────
// STAGE 3: COMPUTE — Strict Liquidity & Momentum Gate
// ─────────────────────────────────────────────────────────
register('ComputeQueue', async (job) => {
    const { symbols, ...batch } = job.data;
    const { runId } = batch;
    const { niftyPrices } = await getBenchmarks();

    const qualifiedSymbols = [];

    for (const symbol of symbols) {
        console.log(`[ComputeWorker] Running momentum gate on: ${symbol}`);
        try {
            // ETF / MF / Bond Exclusion Filter (cheap check first)
            if (symbol.includes('ETF') || symbol.includes('BEES') || symbol.includes('LIQUID') || 
                symbol.includes('GOLD') || symbol.includes('SILVER') || symbol.includes('NIFTYBEES') ||
                symbol.endsWith('MF') || symbol.includes('BOND')) continue;

            const { data: newestBars } = await supabase
                .from('daily_ohlcv')
                .select('date, open, high, low, close, volume, traded_value')
                .eq('symbol', symbol)
                .order('date', { ascending: false })
                .limit(500).throwOnError();
            const ohlcv = completedBars(newestBars);

            if (!ohlcv || ohlcv.length < 200) continue; // Require at least 200 days for Stage 2 checks

            const closes = ohlcv.map(d => d.close);
            const currentPrice = closes[closes.length - 1];

            // 1. Minimum Price Filter (avoid penny stocks)
            if (currentPrice < 20) continue;

            // 2. Liquidity Filter (Avg Traded Value > ₹10 Cr)
            const recent20 = ohlcv.slice(-20);
            const avgTradedValue = recent20.reduce((sum, d) => sum + (d.traded_value || d.close * d.volume), 0) / recent20.length;
            if (avgTradedValue < 100000000) continue;

            // 3. Relative Volume check
            const relVol = FeatureEngine.computeRelativeVolume(ohlcv, 20);

            // 4. Weinstein Stage 2 Check (Price > 50SMA > 200SMA)
            const stage2 = FeatureEngine.checkWeinsteinStage2(closes);
            
            // 5. Multi-Timeframe: Price must also be above 20 EMA (short-term trend)
            const ema20 = FeatureEngine.computeEMA(closes, 20);
            const aboveEMA20 = ema20 ? currentPrice > ema20 : false;

            // 6. Compute RSI & OBV
            const rsi = FeatureEngine.computeRSI(closes, 14);
            const isOBVRising = FeatureEngine.isOBVRising(ohlcv, 20);

            // 7. Accumulation/Distribution: Volume on up-days must exceed volume on down-days
            let upDayVol = 0, downDayVol = 0, upDays = 0, downDays = 0;
            for (const bar of recent20) {
                if (bar.close >= bar.open) { upDayVol += bar.volume; upDays++; }
                else { downDayVol += bar.volume; downDays++; }
            }
            const accumRatio = downDayVol > 0 ? upDayVol / downDayVol : 2.0;

            const rs3m = relativePerformance(ohlcv, niftyPrices);
            if (rs3m === null) continue;
            const benchmark = '^NSEI';
            // Persist features
            await supabase.from('stock_features').upsert({
                symbol, date: ohlcv.at(-1).date,
                rs_3m: rs3m,
                atr_20: TechnicalEngine.computeATR(ohlcv, 20),
                cmf_20: TechnicalEngine.computeCMF(ohlcv, 20),
                trend_quality_score: stage2.isStage2 ? 80 : 30
            }, { onConflict: 'symbol,date' }).throwOnError();

            // ── GATE ── Strict multi-factor filter
            if (
                stage2.conditions.aboveSMA50 && 
                stage2.conditions.aboveSMA200 &&
                (stage2.conditions.sma50AboveSMA200 || stage2.conditions.aboveSMA150) && // Allow early Stage 2 transitions
                (stage2.conditions.sma50Rising || stage2.conditions.sma150Rising) &&     // Trend is flattening/turning up
                aboveEMA20 &&                                                            // Short-term trend intact
                rs3m > 1.05 &&                                                           // STRICT: Must outperform benchmark by at least 5% over 3 months
                (isOBVRising || accumRatio > 1.0) &&                                     // Smart money accumulation
                rsi > 40 && rsi < 90                                                     // Not oversold or hyper-extended
            ) {
                qualifiedSymbols.push({
                    symbol,
                    rs3m, benchmark,
                    relVol,
                    isStage2: stage2.isStage2,
                    rsi,
                    isOBVRising,
                    accumRatio
                });
            }

        } catch (e) {
            throw new Error(`Feature computation failed for ${symbol}: ${e.message}`);
        }
    }

    console.log(`[ComputeWorker] ${qualifiedSymbols.length}/${symbols.length} passed momentum gate.`);

    

    batch.momentum = qualifiedSymbols.length;
    if (qualifiedSymbols.length > 0) {
        await enqueue('DeepAnalysisQueue', 'deep_analysis', batch, { symbols: qualifiedSymbols });
    } else {
        await finishBatch(batch);
    }
}, 3);

// ─────────────────────────────────────────────────────────
// STAGE 4: DEEP ANALYSIS — Patterns & Technical Setup Scan
// ─────────────────────────────────────────────────────────
register('DeepAnalysisQueue', async (job) => {
    const { symbols, ...batch } = job.data;
    const { runId } = batch;
    console.log(`[DeepAnalysisWorker] Scanning ${symbols.length} stocks for patterns...`);

    const passedCandidates = [];

    for (const cand of symbols) {
        console.log(`[DeepAnalysisWorker] Scanning patterns for: ${cand.symbol}`);
        try {
            const { data: newestBars } = await supabase
                .from('daily_ohlcv')
                .select('date, open, high, low, close, volume')
                .eq('symbol', cand.symbol)
                .order('date', { ascending: false })
                .limit(500).throwOnError();
            const ohlcv = completedBars(newestBars);

            if (ohlcv.length < 20) continue;

            const candleQuality = TechnicalEngine.candleQualityScore(ohlcv.slice(-10));
            const hasGapDown = TechnicalEngine.hasRecentGapDown(ohlcv, 5, 0.02);
            
            // If the chart is structurally broken with recent gaps, reject
            if (hasGapDown) continue;

            // Reject if today's candle is a massive red candle (false breakout indicator)
            const latestCandle = ohlcv[ohlcv.length - 1];
            const dailyReturn = (latestCandle.close - latestCandle.open) / latestCandle.open;
            if (dailyReturn < -0.02) continue; // Dropped more than 2% intraday

            // Volume analysis: check for volume dry-up in base (VCP signature)
            const isBaseDry = FeatureEngine.isVolumeDryingUp(ohlcv, 20);

            // Pattern Detection
            const vcp = PatternEngine.detectVCP(ohlcv);
            const flatBase = PatternEngine.detectFlatBase(ohlcv);
            const ath = PatternEngine.detectATHBreakout(ohlcv);
            const h52 = PatternEngine.detect52WeekHighProximity(ohlcv);
            const cup = PatternEngine.detectCupAndHandle(ohlcv);
            const ascTriangle = PatternEngine.detectAscendingTriangle(ohlcv);
            const hhhl = PatternEngine.detectHigherHighHigherLow(ohlcv);
            const nr7 = FeatureEngine.detectNR7(ohlcv);
            const insideBar = FeatureEngine.detectInsideBar(ohlcv);
            const pocketPivot = TechnicalEngine.detectPocketPivot(ohlcv);

            let setupType = null;
            let pivotPrice = null;
            let setupQuality = candleQuality; // Start with candle quality (0-100)

            // Boost quality for setups that have confirmed volume dry-up (institutional accumulation)
            if (isBaseDry) setupQuality = Math.min(100, setupQuality + 15);

            if (ath.isATH) {
                setupType = 'NEAR_RECORDED_HIGH';
                pivotPrice = ath.pivot;
            } else if (cup.isCupAndHandle) {
                setupType = 'CUP_AND_HANDLE';
                pivotPrice = cup.pivot;
            } else if (vcp.isVCP) {
                setupType = 'VCP_BREAKOUT';
                pivotPrice = vcp.pivot;
            } else if (ascTriangle.isAscendingTriangle) {
                setupType = 'ASCENDING_TRIANGLE';
                pivotPrice = ascTriangle.pivot;
            } else if (flatBase.isFlatBase) {
                setupType = 'FLAT_BASE';
                pivotPrice = flatBase.pivot;
            } else if (insideBar.isInsideBar && cand.isStage2) {
                setupType = 'INSIDE_BAR';
                pivotPrice = insideBar.motherBar.high;
            } else if (nr7 && cand.isStage2) {
                setupType = 'NR7_CONTRACTION';
                pivotPrice = Math.max(...ohlcv.slice(-2).map(q => q.high));
            } else if (pocketPivot.isPocketPivot && cand.isStage2) {
                setupType = 'POCKET_PIVOT';
                pivotPrice = pocketPivot.price;
            } else if (hhhl.isHHHL && cand.isStage2) {
                setupType = 'HH_HL_TREND';
                pivotPrice = hhhl.pivot;
            } else if (h52.is52WHigh) {
                setupType = '52W_HIGH';
                pivotPrice = h52.pivot;
            }

            if (setupType && pivotPrice) {
                passedCandidates.push({
                    symbol: cand.symbol,
                    setupType,
                    setupQuality,
                    pivotPrice,
                    rs3m: cand.rs3m, benchmark: cand.benchmark,
                    relVol: cand.relVol,
                    rsi: cand.rsi,
                    isOBVRising: cand.isOBVRising,
                    accumRatio: cand.accumRatio || 1.0
                });
            }
        } catch (e) {
            throw new Error(`Pattern scan failed for ${cand.symbol}: ${e.message}`);
        }
    }

    console.log(`[DeepAnalysisWorker] ${passedCandidates.length} found with valid setups.`);

    batch.patterns = passedCandidates.length;
    if (passedCandidates.length > 0) {
        await enqueue('FundamentalQueue', 'fundamental_scan', batch, { candidates: passedCandidates });
    } else {
        await finishBatch(batch);
    }
}, 2);

// ─────────────────────────────────────────────────────────
// STAGE 5: FUNDAMENTALS — Fetch Financials from Yahoo
// ─────────────────────────────────────────────────────────
register('FundamentalQueue', async (job) => {
    const { candidates, ...batch } = job.data;
    const { runId } = batch;
    console.log(`[FundamentalWorker] Fetching financials for ${candidates.length} stocks...`);

    

    const candidatesForFusion = [];

    for (const cand of candidates) {
        console.log(`[FundamentalWorker] Fetching financials for: ${cand.symbol}`);
        try {
            const fundamentals = await FundamentalEngine.scoreFundamentals(batch.bse?.includes(cand.symbol) ? cand.symbol + '.BO' : cand.symbol);
            
            // Delay to avoid hitting Yahoo Finance rate limits
            await new Promise(r => setTimeout(r, 1000 + Math.random() * 500));

            candidatesForFusion.push({
                ...cand,
                fundamentals
            });
        } catch (e) {
            console.warn(`[FundamentalWorker] Failed for ${cand.symbol}`);
            candidatesForFusion.push({ ...cand, fundamentals: { score: null, metrics: null, status: 'ERROR' } });
        }
    }

    if (candidatesForFusion.length > 0) {
        await enqueue('SentimentQueue', 'sentiment_scan', batch, { candidates: candidatesForFusion });
    } else {
        await finishBatch(batch);
    }
}, 1);

// ─────────────────────────────────────────────────────────
// STAGE 5b: SENTIMENT — Fetch latest documents and filings
// ─────────────────────────────────────────────────────────
register('SentimentQueue', async (job) => {
    const { candidates, ...batch } = job.data;
    const { runId } = batch;
    console.log(`[SentimentWorker] Fetching document intelligence for ${candidates.length} stocks...`);

    

    const candidatesWithSentiment = [];

    for (const cand of candidates) {
        console.log(`[SentimentWorker] Scanning docs/filings for: ${cand.symbol}`);
        try {
            const intel = await docIntelPipeline.getCompanyIntel(cand.symbol, { forceRefresh: true,
                exchange: batch.bse?.includes(cand.symbol) ? 'BSE_EQ' : 'NSE_EQ' });
            
            const documents = intel.filter(row => row.metadata?.source_url && /^https:\/\//i.test(row.metadata.source_url))
                .slice(0,5).map(row => ({title:row.metadata.source_title, url:row.metadata.source_url,
                    date:row.filing_date, source:row.metadata.source_name, excerpt:row.metadata.source_excerpt,
                    facts:(row.extracted_facts ?? []).filter(f => Number(f.confidence) >= 0.7)}));
            candidatesWithSentiment.push({ ...cand, documents });
        } catch (e) {
            console.warn(`[SentimentWorker] Failed for ${cand.symbol}`);
            candidatesWithSentiment.push({ ...cand, documents: [] });
        }
    }

    if (candidatesWithSentiment.length > 0) {
        await enqueue('FusionQueue', 'evidence_fusion', batch, { candidates: candidatesWithSentiment });
    } else {
        await finishBatch(batch);
    }
}, 2);

// ─────────────────────────────────────────────────────────
// STAGE 6: FUSION — Score, validate R/R, generate thesis
// ─────────────────────────────────────────────────────────
register('FusionQueue', async (job) => {
    const { candidates, ...batch } = job.data;
    const { runId } = batch;
    console.log(`[FusionWorker] Fusing data for ${candidates.length} candidates...`);

    

    const regime = await regimeEngine.fetchAndClassify(supabase);

    for (const cand of candidates) {
        console.log(`[FusionWorker] Generating trade plan for: ${cand.symbol}`);
        try {
            // Fetch enough data for both ATR and sector rotation comparison
            const { data: recentRows } = await supabase
                .from('daily_ohlcv')
                .select('date, open, high, low, close, volume')
                .eq('symbol', cand.symbol)
                .order('date', { ascending: false })
                .limit(500).throwOnError();
            const recentOhlcvDesc = completedBars(recentRows).reverse();

            if (recentOhlcvDesc.length < 21) continue;

            const currentPrice = recentOhlcvDesc[0].close;
            // Create ascending copy for ATR without mutating original
            const recentOhlcvAsc = [...recentOhlcvDesc].reverse();
            const atr = TechnicalEngine.computeATR(recentOhlcvAsc, 20);
            if (!(atr > 0)) continue;

            const entryTrigger = cand.pivotPrice;
            // Use the MOST RECENT 10 bars (descending) for structural low
            const structuralLow = Math.min(...recentOhlcvDesc.slice(0, 10).map(d => d.low));
            const stopLoss = Math.max(structuralLow, entryTrigger - (atr * 1.5));
            const target1 = entryTrigger + ((entryTrigger - stopLoss) * 2.0);
            const target2 = entryTrigger + ((entryTrigger - stopLoss) * 3.5);

            const riskPerShare = entryTrigger - stopLoss;
            const rewardPerShare = target1 - entryTrigger;
            const riskReward = riskPerShare > 0 ? rewardPerShare / riskPerShare : 0;

            const { niftyPrices } = await getBenchmarks();
            const nifty = new Map(niftyPrices.map(row => [row.date,row.close]));
            const pairs = recentOhlcvAsc.filter(row => nifty.has(row.date));
            const stockReturns = pairs.slice(1).map((row,i) => row.close / pairs[i].close - 1);
            const marketReturns = pairs.slice(1).map((row,i) => nifty.get(row.date) / nifty.get(pairs[i].date) - 1);
            const rotation = stockReturns.length >= 60 ? SectorRotationEngine.evaluateSector(stockReturns,marketReturns) : null;
            const inputs = {
                regime: { state: regime?.regime_state },
                momentum: { ratio: cand.rs3m, relVol: cand.relVol, benchmark: cand.benchmark },
                technical: {pattern:cand.setupType, quality:cand.setupQuality, pivot:entryTrigger,
                    isNearPivot:Math.abs(currentPrice-entryTrigger)/currentPrice < 0.03},
                fundamentals: cand.fundamentals, rotation, documents: cand.documents ?? [],
                symbol:cand.symbol, close:currentPrice, date:recentOhlcvDesc[0].date, stop:stopLoss, atr
            };
            const score = FusionEngine.generateOpportunityScore(inputs);
            let readiness = FusionEngine.evaluateReadiness(score, currentPrice, entryTrigger, stopLoss, target1);
            if (readiness === 'REJECTED' || currentPrice <= stopLoss || currentPrice >= target1) continue;
            const assessment = assessTrend(cand.symbol, recentOhlcvAsc);
            if (readiness === 'READY' && assessment.direction !== 'Uptrend') readiness = 'DEVELOPING';

            const thesis = FusionEngine.generateThesis(inputs, score, readiness);
            thesis.assessment = assessment;
            thesis.earningsDates = cand.fundamentals?.earningsDates ?? [];

            const { error } = await supabase.from('trade_plans').upsert({
                id: createHash('sha256').update(`${runId}/${cand.symbol}`).digest('hex').slice(0, 32),
                run_id: runId,
                symbol: cand.symbol,
                date: inputs.date,
                setup_type: cand.setupType,
                opportunity_score: score,
                trade_readiness: readiness,
                entry_trigger: entryTrigger,
                entry_high: entryTrigger * 1.01,
                stop_loss: stopLoss,
                target_1: target1,
                target_2: target2,
                risk_reward: riskReward,
                expected_horizon: '1-3 weeks',
                confidence: assessment.confidence?.rate ?? null,
                thesis: thesis
            });

            if (error) {
                throw error;
            } else {
                console.log(`[FusionWorker] ✔ ${cand.symbol}: Score=${score.toFixed(1)}, Setup=${cand.setupType}, Readiness=${readiness}`);
            }
        } catch (e) {
            throw new Error(`Trade plan failed for ${cand.symbol}: ${e.message}`);
        }
    }

    await finishBatch(batch);
});
