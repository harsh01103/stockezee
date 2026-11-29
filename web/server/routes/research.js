import express from 'express';
import { createClient } from '@supabase/supabase-js';
import { startNightlyPipeline, runProgress, runSummary } from '../services/compute/pipelineOrchestrator.js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { regimeEngine } from '../services/regime/regimeEngine.js';
import { researchBriefRouter } from './researchBrief.js';
import { completedBars } from '../services/compute/priceResearch.js';
import { createOwnerGuard } from '../services/ownerAuth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE;
const supabase = createClient(supabaseUrl, supabaseKey);

const router = express.Router();
const requireOwner = createOwnerGuard(supabase);
router.use(researchBriefRouter(supabase));

/**
 * GET /api/research/regime
 * Returns the latest market regime analysis.
 */
router.get('/regime', async (req, res) => {
    try {
        const regime = await regimeEngine.fetchAndClassify(supabase, {persist:false});
        res.json({ success: true, regime });
    } catch (err) {
        res.status(503).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/research/watchlist
 * Returns high-conviction trade plans for the given horizon.
 * @query horizon (e.g., 'next_session', 'next_week')
 */
router.get('/watchlist', async (req, res) => {
    try {
        const { horizon } = req.query;

        const { data: run } = await supabase.from('analysis_runs')
            .select('*').eq('status', 'COMPLETED')
            .order('start_time', { ascending: false }).limit(1).maybeSingle().throwOnError();
        if (!run) return res.json({ success: true, watchlist: [], run: null });

        let query = supabase.from('trade_plans').select('*').eq('run_id', run.id)
            .order('opportunity_score', { ascending: false }).limit(30);

        if (horizon === 'next_session') {
            query = query.eq('trade_readiness', 'READY');
        } else if (horizon === 'next_week') {
            query = query.eq('trade_readiness', 'DEVELOPING');
        } else {
            query = query.in('trade_readiness', ['READY', 'DEVELOPING', 'NEAR_TRIGGER', 'EXTENDED']);
        }

        const { data, error } = await query;
        if (error) throw error;
        
        const uniqueData = [];
        const seen = new Set();
        for (const item of (data || [])) {
            if (!seen.has(item.symbol)) {
                seen.add(item.symbol);
                uniqueData.push(item);
            }
        }
        
        res.json({ success: true, watchlist: uniqueData, run: {id:run.id, end_time:run.end_time,
            setups:run.candidates_remaining, universe:run.universe_size, summary:runSummary(run)} });
    } catch (err) {
        res.status(503).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/research/stock/:symbol
 * Full deep analysis and chart annotations for a specific stock.
 */
router.get('/stock/:symbol', async (req, res) => {
    try {
        const { symbol } = req.params;
        const normalizedSymbol = symbol.toUpperCase();
        let runQuery = supabase.from('analysis_runs').select('id').eq('status', 'COMPLETED');
        if (req.query.runId) runQuery = runQuery.eq('id', req.query.runId);
        const { data: run } = await runQuery.order('start_time', { ascending: false }).limit(1).maybeSingle().throwOnError();

        const [planRes, annotationsRes] = await Promise.all([
            run ? supabase.from('trade_plans').select('*').eq('run_id', run.id).eq('symbol', normalizedSymbol).order('date', { ascending: false }).limit(1).maybeSingle() : { data: null },
            run ? supabase.from('chart_annotations').select('annotations').eq('run_id', run.id).eq('symbol', normalizedSymbol).order('date', { ascending: false }).limit(1).maybeSingle() : { data: null }
        ]);
        let prices = supabase.from('daily_ohlcv').select('date, open, high, low, close, volume').eq('symbol', normalizedSymbol);
        if (planRes.data?.date) prices = prices.lte('date', planRes.data.date);
        const ohlcvRes = await prices.order('date', {ascending:false}).limit(251);
        for (const result of [planRes, annotationsRes, ohlcvRes]) {
            if (result.error) throw result.error;
        }
        res.json({
            success: true,
            plan: planRes.data || null,
            annotations: annotationsRes.data?.annotations || null,
            ohlcv: completedBars(ohlcvRes.data ?? []).slice(-250)
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * POST /api/research/run
 * Triggers the full nightly research pipeline.
 */
router.post('/run', requireOwner, async (req, res) => {
    try {
        const runId = await startNightlyPipeline(crypto.randomUUID());
        res.json({ success: true, runId, message: 'Pipeline started.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/research/status
 * Returns the latest pipeline run status.
 */
router.get('/status', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('analysis_runs')
            .select('*')
            .order('start_time', { ascending: false })
            .limit(1)
            .maybeSingle();
        
        if (error) throw error;

        if (!data) return res.json({ success: true, run: null });
        const processed = await runProgress(data);
        if (processed === null) {
            return res.json({ success: true, run: { ...data, status: 'INTERRUPTED',
                errors: { message: 'The worker for this scan is unavailable. Start a new scan to refresh the watchlist.' } } });
        }
        res.json({ success: true, run: { ...data, processed_symbols: processed } });
    } catch (err) {
        res.status(503).json({ success: false, error: err.message });
    }
});

export default router;

