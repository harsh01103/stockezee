import { dynamicScanner, researchIntraday } from '../services/compute/dynamicIntraday.js';
import { Router } from 'express';
import {shareNews} from '../services/news/shareNews.js';
import YahooFinance from 'yahoo-finance2';
import { completedBars, extendDailyHistory, priceResearch } from '../services/compute/priceResearch.js';
import { fetchFilings, filingDay } from '../services/docintel/fetchers/exchangeFetcher.js';
import { FundamentalEngine } from '../services/compute/fundamentalEngine.js';
import { marketPage, marketSnapshot, lookupEquity, suggestions } from '../services/market/equityResearchMarket.js';
import { equityPickScheduler, rankingCsv } from '../services/compute/pickScheduler.js';
import { annualAccounts, valueResearch } from '../services/compute/valueResearch.js';
import { intradayResearch } from '../services/compute/intradayResearch.js';
import { indiaDay } from '../services/market/equityResearchMarket.js';
import {
    generatePreMarketTop10,
    listPreMarketDates,
    readPreMarketReport,
    preMarketScheduler
} from '../services/compute/preMarketPicks.js';
import { runLiveWalkForwardBacktest } from '../services/compute/equityBacktest.js';
import { createOwnerGuard } from '../services/ownerAuth.js';

const yahoo = new YahooFinance();
const cache = new Map();
export async function loadSeries(ticker, supabase = null) {
    const cached = cache.get(ticker);
    if (cached?.expires > Date.now()) return cached;
    const since = new Date();
    since.setUTCFullYear(since.getUTCFullYear() - 2);
    let rows = [];
    let providerFailed = false;
    try {
        const chart = await yahoo.chart(ticker, { period1: since, interval: '1d' }, { fetchOptions: { signal: AbortSignal.timeout(10000) } });
        rows = completedBars(chart.quotes ?? []);
    } catch {
        providerFailed = true;
    }
    let source = 'Yahoo Finance';
    let url = 'https://finance.yahoo.com/quote/' + encodeURIComponent(ticker) + '/history/';
    if (rows.length<260 || Date.now()-Date.parse(rows.at(-1)?.date)>36*3600000) {
        try {
            const stock=await lookupEquity(ticker);
            if (stock) {
                const path='https://api.upstox.com/v3/historical-candle/'+encodeURIComponent(stock.key)+'/days/1/'
                    +new Date().toISOString().slice(0,10)+'/'+since.toISOString().slice(0,10);
                const r=await fetch(path,{signal:AbortSignal.timeout(6500)});
                if (r.ok) {
                    const raw=(await r.json()).data?.candles ?? [];
                    const history=completedBars(raw.map(([date,open,high,low,close,volume])=>({date:date.slice(0,10),open,high,low,close,volume})));
                    const latest=history.at(-1)?.date;
                    const joined=extendDailyHistory(rows,history);
                    if (joined) {
                        rows=joined; source='Upstox through '+latest+', then Yahoo Finance'; url=path;
                    } else if (latest && (latest>(rows.at(-1)?.date ?? '') || (latest===rows.at(-1)?.date && history.length>rows.length))) {
                        rows=history; source='Upstox'; url=path;
                    }
                }
            }
        } catch { /* Continue with available provider or stored history. */ }
    }
    if (supabase && (rows.length < 21 || Date.now()-Date.parse(rows.at(-1)?.date) > 5*86400000)) {
        const symbol = ticker.replace(/\.(NS|BO)$/, '');
        // The storage schema keys bars by bare symbol. Verify the exchange before reuse.
        try {
            const { data: master } = await supabase.from('security_master').select('exchange').eq('symbol', symbol).limit(1).maybeSingle();
            if (ticker === '^NSEI' || master?.exchange?.startsWith(ticker.endsWith('.BO') ? 'BSE' : 'NSE')) {
                const { data: stored } = await supabase.from('daily_ohlcv').select('date,open,high,low,close,volume')
                    .eq('symbol', symbol).order('date', {ascending: false}).limit(500);
                const saved = completedBars(stored ?? []);
                const newer = saved.at(-1)?.date > (rows.at(-1)?.date ?? '');
                const longer = saved.at(-1)?.date === rows.at(-1)?.date && saved.length > rows.length;
                if (saved.length && (newer || longer)) { rows = saved; source = 'Stored daily prices'; }
            }
        } catch { /* Keep the available provider observations during a storage outage. */ }
    }
    if (!rows.length) {
        const error = new Error(providerFailed ? 'The price provider is unavailable or does not recognize this symbol. No usable stored history was found.' : 'This symbol has fewer than 21 completed sessions of prices.');
        error.status = providerFailed ? 503 : 422;
        throw error;
    }
    const series = { rows, source, url: source === 'Stored daily prices' ? null : url, expires: Date.now() + 300000 };
    if (cache.size >= 256) cache.delete(cache.keys().next().value);
    cache.set(ticker, series);
    return series;
}

export function researchBriefRouter(supabase) {
    const router = Router();
    const requireOwner = createOwnerGuard(supabase);
    router.get('/news/:symbol',async(req,res)=>{
        try {res.set('Cache-Control','no-store').json(await shareNews(req.params.symbol.trim().toUpperCase()));}
        catch {res.status(503).json({error:'Unable to retrieve news for this listing'});}
    });
    router.get('/suggest',async(req,res)=>{
        const venue=String(req.query.venue ?? '').toUpperCase();
        if (venue && !['NSE','BSE'].includes(venue)) return res.status(400).json({error:'Unknown exchange'});
        try {res.json(await suggestions(String(req.query.q ?? '').slice(0,80),venue));}
        catch {res.status(503).json({error:'Listing suggestions unavailable'});}
    });
    router.get('/picks',(req,res)=>{
        void equityPickScheduler.tick(req.app.locals.researchToken);
        res.set('Cache-Control','no-store').json(equityPickScheduler.status());
    });
    router.get('/picks/latest.csv',(req,res)=>{
        void equityPickScheduler.tick(req.app.locals.researchToken);
        const report=equityPickScheduler.status().result;
        res.set('Cache-Control','no-store');
        if (!report) return res.status(503).set('Retry-After','15').json({error:'First ranking run is pending'});
        res.attachment('Equity_picks_'+report.day+'.csv').type('text/csv').send(rankingCsv(report));
    });
    router.get('/premarket', async (req, res) => {
        try {
            const requestedDate = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
                ? req.query.date
                : null;
            const dates = await listPreMarketDates();
            let report = requestedDate ? await readPreMarketReport(requestedDate) : preMarketScheduler.status().report;
            if (!report && dates.length) {
                report = await readPreMarketReport(dates[0]);
            }
            if (!report) {
                void preMarketScheduler.tick({ supabase });
            }
            const status = preMarketScheduler.status();
            res.set('Cache-Control', 'no-store').json({
                today: indiaDay(Date.now()),
                report,
                dates,
                running: status.running,
                error: status.error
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
    router.get('/dynamic-live', (_req, res) => {
        res.set('Cache-Control', 'no-store').json(dynamicScanner.status());
    });
    router.get('/dynamic-live/:ticker', async (req, res) => {
        try {
            const study = await researchIntraday(req.params.ticker.trim().toUpperCase(), req.app.locals.researchToken?.());
            if (!study) return res.status(404).json({ error: 'No matching NSE or BSE share' });
            res.set('Cache-Control', 'no-store').json(study);
        } catch {
            res.status(503).json({ error: 'Minute candles are unavailable for this listing.' });
        }
    });
    router.get('/backtest', async (_req, res) => {
        try {
            const backtest = await runLiveWalkForwardBacktest({ supabase });
            res.json({ success: true, backtest });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });
    router.post('/backtest', async (_req, res) => {
        try {
            const backtest = await runLiveWalkForwardBacktest({ supabase });
            res.json({ success: true, backtest });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });
    router.get('/market', async (req,res) => {
        const venue = String(req.query.venue ?? 'NSE').toUpperCase();
        if (!['NSE','BSE'].includes(venue)) return res.status(400).json({error:'Unknown exchange'});
        const offset = Math.max(0,parseInt(req.query.offset,10)||0);
        try {
            res.json(await marketPage(venue,String(req.query.q ?? '').slice(0,80),String(req.query.pattern ?? ''),offset,
                req.app.locals.researchToken?.()));
        } catch { res.status(503).json({error:venue+' listing directory is unavailable. Retry to refresh it.'}); }
    });
    router.get('/snapshot/:symbol', async (req,res) => {
        const raw = req.params.symbol.trim().toUpperCase();
        try {
            const token = req.app.locals.researchToken?.();
            const item = await marketSnapshot(raw,token);
            if (!item) return res.status(404).json({error:'No matching exchange listing'});
            const daily = loadSeries(item.ticker,supabase).then(s=>s.rows).catch(()=>[]);
            res.json({...item,intraday:await intradayResearch(item,daily)});
        } catch { res.status(503).json({error:'Market snapshot unavailable'}); }
    });
    router.get('/brief/:symbol', async (req, res) => {
        const raw = req.params.symbol.trim().toUpperCase();
        if (!/^(?:\^NSEI|[A-Z0-9&._-]{1,50})$/.test(raw)) {
            return res.status(400).json({ error: 'Use an NSE ticker, a BSE ticker ending in .BO, or ^NSEI.' });
        }
        let ticker = raw === '^NSEI' || /\.(BO|NS)$/.test(raw) ? raw : raw + '.NS';
        try {
            if (/^\d+\.BO$/.test(ticker) || /^INE[A-Z0-9]{9}\./.test(ticker)) {
                const listing = await lookupEquity(ticker);
                if (!listing) return res.status(404).json({error:'Unknown exchange listing'});
                ticker = listing.ticker;
            }
            const equity = ticker !== '^NSEI';
            const [series, benchmark, filings, financials, annual] = await Promise.all([
                loadSeries(ticker, supabase).catch(()=>null),
                equity ? loadSeries('^NSEI', supabase).catch(() => null) : null,
                equity ? fetchFilings(ticker.slice(0,-3), ticker.endsWith('.BO') ? 'BSE_EQ' : 'NSE_EQ').catch(() => null) : null,
                equity ? FundamentalEngine.scoreFundamentals(ticker) : null,
                equity ? annualAccounts(ticker) : []
            ]);
            const rows = series?.rows ?? [];
            const brief = priceResearch(ticker, rows, benchmark?.rows) ?? {symbol:ticker,sessions:rows.length,
                asOf:rows.at(-1)?.date ?? null, observations:[], assessment:null};
            const documents = filings?.slice(0,3).map(d => ({title:d.title, url:d.url, source:d.source_name,
                date:filingDay(d.published_at), excerpt:d.excerpt})) ?? [];
            res.json({ ...brief, source:series?.source, sourceUrl:series?.url, benchmarkSource:benchmark?.source,
                valuation:equity ? valueResearch(financials,annual) : null,
                documents, filingsStatus:equity ? (filings === null ? 'unavailable' : 'checked') : null,
                financials:financials?.metrics ?? null, earningsDates:financials?.earningsDates ?? [],
                stale: Date.now() - Date.parse(brief.asOf) > 5 * 86400000 });
        } catch (error) {
            res.status(error.status ?? 503).json({ error: error.message });
        }
    });
    return router;
}
