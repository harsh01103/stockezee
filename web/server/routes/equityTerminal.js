import { dynamicScanner, freshDynamicQuote, researchIntraday } from '../services/compute/dynamicIntraday.js';
import { Router } from 'express';
import {
    preMarketScheduler,
    generatePreMarketTop10,
    listPreMarketDates,
    readPreMarketReport,
    enrichDynamicPick
} from '../services/compute/preMarketPicks.js';
import { equityPickScheduler } from '../services/compute/pickScheduler.js';
import { equityLedgerStore } from '../services/equityLedgerService.js';
import { equityAutoTrader, realisticEquityEntryFill, realisticEquityExitFill } from '../services/equityAutoTrader.js';
import { marketSnapshot, marketSnapshots, lookupEquity, indiaDay } from '../services/market/equityResearchMarket.js';
import { loadSeries } from './researchBrief.js';
import { fetchIntraday5mCandles } from '../services/compute/intradayResearch.js';
import { isMarketOpen } from '../services/ledgerService.js';
import { createOwnerGuard } from '../services/ownerAuth.js';

export function equityTerminalRouter(supabase = null) {
    const router = Router();
    const requireOwner = createOwnerGuard(supabase);

    router.get('/state', async (req, res) => {
        try {
            const requestedDate = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
                ? req.query.date
                : null;
            const dates = await listPreMarketDates();
            let preMarket = requestedDate ? await readPreMarketReport(requestedDate) : preMarketScheduler.status().report;
            if (!preMarket && dates.length) {
                preMarket = await readPreMarketReport(dates[0]);
            }
            const ledger = equityLedgerStore.getState(equityAutoTrader.getLiveLtps());
            const preMarketStatus = preMarketScheduler.status();
            const dynamicFeed = dynamicScanner.status();
            res.set('Cache-Control', 'no-store').json({
                marketOpen: isMarketOpen(),
                today: indiaDay(Date.now()),
                preMarket,
                preMarketDates: dates,
                preMarketRunning: preMarketStatus.running,
                preMarketError: preMarketStatus.error,
                dynamicRunning: dynamicFeed.running,
                dynamicResult: { ...equityPickScheduler.status().result, ...dynamicFeed,
                    intraday: { bullish: dynamicFeed.bullish, bearish: dynamicFeed.bearish } },
                ledger
            });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.post('/premarket/run', requireOwner, async (req, res) => {
        try {
            const force = req.body?.force !== false;
            const forDate = typeof req.body?.forDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.forDate)
                ? req.body.forDate
                : indiaDay(Date.now());
            const report = await generatePreMarketTop10({ forDate, supabase, force });
            res.json({ success: true, report, dates: await listPreMarketDates() });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.get('/premarket/:date', async (req, res) => {
        try {
            const report = await readPreMarketReport(req.params.date);
            if (!report) return res.status(404).json({ error: 'Pre-market report not found for date' });
            res.json({ report });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.get('/dynamic', async (req, res) => {
        try {
            void equityPickScheduler.tick(req.app.locals.researchToken);
            const feed = equityPickScheduler.status();
            const report = feed.result;
            const dynamic = dynamicScanner.status();
            const investRows = [...(report?.investment?.bullish ?? []).slice(0, 10), ...(report?.investment?.bearish ?? []).slice(0, 4)];
            const investment = await Promise.all(investRows.map(r => enrichDynamicPick(r, { supabase, includeNews: false })));
            res.set('Cache-Control', 'no-store').json({
                ...dynamic,
                intraday: dynamic.picks,
                investment
            });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.get('/quotes', async (req, res) => {
        try {
            const rawList = typeof req.query.tickers === 'string'
                ? req.query.tickers.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)
                : [];
            const unique = [...new Set(rawList)].slice(0, 30);
            const token = req.app.locals.researchToken?.();
            const results = await marketSnapshots(unique, token);
            if (unique.length && !results.some(s => s.quote)) {
                return res.status(503).json({ error: 'No quotes are currently available for the requested stocks.' });
            }
            res.set('Cache-Control', 'no-store').json({
                marketOpen: isMarketOpen(),
                updatedAt: new Date().toISOString(),
                quotes: results
            });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.get('/chart/:symbol', async (req, res) => {
        try {
            const raw = req.params.symbol.trim().toUpperCase();
            if (!raw) return res.status(400).json({ error: 'Symbol is required' });
            const ticker = raw === '^NSEI' || /\.(BO|NS)$/.test(raw) ? raw : `${raw}.NS`;
            const interval = req.query.interval === '5m' ? '5m' : '1d';
            const listing = await lookupEquity(ticker).catch(() => null);
            const resolvedTicker = listing?.ticker || ticker;

            let rawBars = [];
            let source = 'Yahoo Finance';
            if (interval === '5m' && listing?.key) {
                const intra = await fetchIntraday5mCandles(listing).catch(() => ({ series: [], source: null }));
                rawBars = intra.series ?? [];
                source = intra.source || source;
            }
            if (!rawBars.length) {
                const daily = await loadSeries(resolvedTicker, supabase).catch(() => null);
                rawBars = daily?.rows ?? [];
                source = daily?.source || source;
            }

            const byTime = new Map();
            for (const b of rawBars) {
                const ts = typeof b.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date)
                    ? Math.floor(Date.parse(`${b.date}T09:15:00+05:30`) / 1000)
                    : Math.floor(new Date(b.date).getTime() / 1000);
                if (!Number.isFinite(ts) || !Number.isFinite(b.open) || !Number.isFinite(b.high) || !Number.isFinite(b.low) || !Number.isFinite(b.close)) continue;
                if (b.close <= 0 || b.open <= 0) continue;
                byTime.set(ts, {
                    time: ts,
                    open: b.open,
                    high: b.high,
                    low: b.low,
                    close: b.close,
                    volume: Number.isFinite(b.volume) ? b.volume : 0
                });
            }
            const candles = [...byTime.values()].sort((a, b) => a.time - b.time).slice(-260);
            res.set('Cache-Control', 'no-store').json({
                ticker: resolvedTicker,
                symbol: listing?.symbol || resolvedTicker.replace(/\.(NS|BO)$/, ''),
                name: listing?.name || resolvedTicker,
                interval,
                source,
                candles
            });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.get('/enrich/:ticker', async (req, res) => {
        try {
            const raw = req.params.ticker.trim().toUpperCase();
            const ticker = raw.endsWith('.NS') || raw.endsWith('.BO') ? raw : `${raw}.NS`;
            const investment = equityPickScheduler.status().result?.investment;
            const match = [...(investment?.bullish ?? []), ...(investment?.bearish ?? [])].find(row => row.ticker === ticker);
            const ranked = dynamicScanner.status().picks.find(row => row.ticker === ticker);
            if (ranked) return res.json({ pick: ranked });
            if (match) return res.json({ pick: await enrichDynamicPick(match, { supabase, includeNews: true }) });
            const study = await researchIntraday(ticker, req.app.locals.researchToken?.());
            if (!study) return res.status(404).json({ error: 'Unknown listing' });
            res.json({ pick: study.signal, study });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.post('/arm', requireOwner, (req, res) => {
        try {
            const p = req.body;
            if (!p?.symbol || !(Number(p?.entryTrigger) > 0)) {
                return res.status(400).json({ error: 'Missing symbol or entryTrigger' });
            }
            const dynamic = p.source === 'DYNAMIC_LIVE';
            const pick = dynamic && dynamicScanner.confirmed(p.ticker, p.action, p.signalAsOf);
            if (dynamic && !pick) return res.status(409).json({ error: 'This intraday signal has expired.' });
            const result = equityLedgerStore.armPendingOrder({
                ...p, ...(pick || {}),
                forDate: p.forDate || indiaDay(Date.now())
            });
            res.json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.post('/order', requireOwner, async (req, res) => {
        try {
            const { ticker, symbol, name, action, qty, entryPrice, stopLoss, target1, target2, source, product, notes } = req.body;
            if (!symbol && !ticker) return res.status(400).json({ error: 'Missing symbol or ticker' });
            const resolvedTicker = String(ticker || `${symbol}.NS`).toUpperCase();
            const dynamic = source === 'DYNAMIC_LIVE';
            let execPrice = dynamic ? 0 : Number(entryPrice);
            if (!(execPrice > 0)) {
                const snap = await marketSnapshot(resolvedTicker, req.app.locals.researchToken?.()).catch(() => null);
                if (dynamic && !freshDynamicQuote(snap?.quote)) return res.status(409).json({ error: 'Waiting for a current market quote.' });
                const ltp = snap?.quote?.last;
                execPrice = realisticEquityEntryFill(action === 'SELL' ? 'SELL' : 'BUY', snap?.quote, ltp) || 0;
            }
            if (!(execPrice > 0)) return res.status(400).json({ error: 'Live price unavailable for execution' });

            const pick = dynamic && dynamicScanner.confirmed(resolvedTicker, action, req.body.signalAsOf);
            if (dynamic && !pick) return res.status(409).json({ error: 'This intraday signal has expired.' });
            const result = equityLedgerStore.openEquityTrade({
                ticker: resolvedTicker,
                symbol: symbol || resolvedTicker.replace(/\.(NS|BO)$/, ''),
                name,
                action,
                qty,
                entryPrice: execPrice,
                stopLoss: pick ? pick.stopLoss : stopLoss,
                target1: pick ? pick.target1 : target1,
                target2: pick ? pick.target2 : target2,
                source: source || 'MANUAL',
                product: dynamic ? 'INTRADAY' : product,
                forDate: indiaDay(Date.now()),
                notes
            });
            res.json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.post('/close/:id', requireOwner, async (req, res) => {
        try {
            const state = equityLedgerStore.getState(equityAutoTrader.getLiveLtps());
            const trade = state.trades.find(t => t.id === req.params.id && t.status === 'OPEN');
            if (!trade) return res.status(404).json({ error: 'Open trade not found' });

            let px = Number(req.body?.exitPrice);
            if (!(px > 0)) {
                const snap = await marketSnapshot(trade.ticker, req.app.locals.researchToken?.()).catch(() => null);
                const fallback = snap?.quote?.last || trade.currentLtp || trade.entryPrice;
                px = realisticEquityExitFill(trade.action, snap?.quote, fallback);
            }
            const result = equityLedgerStore.closeEquityTrade(trade.id, px, {
                exitReason: req.body?.exitReason || 'Manual Terminal Close'
            });
            res.json({ success: true, ...result });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.delete('/pending/:id', requireOwner, (req, res) => {
        try {
            const state = equityLedgerStore.removePendingOrder(req.params.id);
            res.json({ success: true, state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.post('/flatten', requireOwner, async (req, res) => {
        try {
            equityLedgerStore.clearPending();
            const state = equityLedgerStore.getState(equityAutoTrader.getLiveLtps());
            for (const trade of state.trades.filter(t => t.status === 'OPEN')) {
                const snap = await marketSnapshot(trade.ticker, req.app.locals.researchToken?.()).catch(() => null);
                const px = realisticEquityExitFill(trade.action, snap?.quote, snap?.quote?.last || trade.currentLtp || trade.entryPrice);
                equityLedgerStore.closeEquityTrade(trade.id, px, { exitReason: 'Manual Flatten All' });
            }
            res.json({ success: true, state: equityLedgerStore.getState(equityAutoTrader.getLiveLtps()) });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.post('/reset', requireOwner, (_req, res) => {
        res.json({ success: true, state: equityLedgerStore.resetAccount() });
    });

    router.post('/settings', requireOwner, (req, res) => {
        try {
            const allowed = {};
            if (typeof req.body?.autoTradePreMarket === 'boolean') allowed.autoTradePreMarket = req.body.autoTradePreMarket;
            if (Number.isFinite(Number(req.body?.maxOpenPositions))) allowed.maxOpenPositions = Math.max(1, Math.min(20, Number(req.body.maxOpenPositions)));
            if (Number.isFinite(Number(req.body?.maxCapitalPerTrade))) allowed.maxCapitalPerTrade = Math.max(5000, Math.min(250000, Number(req.body.maxCapitalPerTrade)));
            if (Number.isFinite(Number(req.body?.dailyMaxLoss))) allowed.dailyMaxLoss = -Math.abs(Number(req.body.dailyMaxLoss));
            res.json({ success: true, state: equityLedgerStore.updateSettings(allowed) });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    return router;
}
