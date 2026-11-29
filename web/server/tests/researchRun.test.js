import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { randomUUID } from 'node:crypto';

// Run with node --experimental-test-module-mocks --test tests/researchRun.test.js
test('the research API completes a scan and serves its latest prices with Redis offline', {
    skip: !process.execArgv.includes('--experimental-test-module-mocks'),
}, async t => {
    const live = process.env.RESEARCH_LIVE_SCAN === '1';
    const today = new Date().toISOString().slice(0, 10);
    const bars = Array.from({ length: 530 }, (_, i) => {
        const close = 100 + i * 0.65 + 2 * Math.sin(i);
        return { symbol: 'TEST', date: new Date(Date.parse(today) - (529 - i) * 86400000).toISOString().slice(0, 10),
            open: close - 0.5, close, high: close + 1, low: close - 1, volume: 4e6, traded_value: close * 4e6 };
    });
    const tables = { analysis_runs: [], trade_plans: [], daily_ohlcv: live ? [] : [...bars], market_regime: [], chart_annotations: [] };
    const backend = express();
    backend.use(express.json({ limit: '2mb' }));
    backend.all('/rest/v1/:table', (req, res) => {
        const rows = tables[req.params.table] ??= [];
        let selected = rows.filter(row => Object.entries(req.query).every(([k, v]) =>
            String(v).startsWith('lte.') ? String(row[k]) <= v.slice(4) :
                !String(v).startsWith('eq.') || String(row[k]) === v.slice(3)));
        if (req.method === 'PATCH') {
            selected.forEach(row => Object.assign(row, req.body));
            return res.sendStatus(204);
        }
        if (req.method === 'HEAD') return res.set('Content-Range', '*/' + selected.length).end();
        if (req.method === 'POST') {
            const inserted = [];
            for (const value of [req.body].flat()) {
                const keys = String(req.query.on_conflict || 'id').split(',');
                const existing = rows.find(row => keys.every(k => value[k] != null && row[k] === value[k]));
                if (existing) Object.assign(existing,value);
                else rows.push({id:randomUUID(), ...value});
                inserted.push(existing ?? rows.at(-1));
            }
            return req.query.select ? res.status(201).json(req.headers.accept?.includes('vnd.pgrst.object') ? inserted[0] : inserted) : res.status(201).end();
        }
        if (req.query.order) {
            const [key, direction] = req.query.order.split('.');
            selected.sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (direction === 'desc' ? -1 : 1));
        }
        res.json(selected.slice(0, Number(req.query.limit ?? selected.length)));
    });
    async function listen(app) {
        const server = app.listen(0, '127.0.0.1');
        await new Promise(resolve => server.once('listening', resolve));
        t.after(() => new Promise(resolve => server.close(resolve)));
        return `http://127.0.0.1:${server.address().port}`;
    }
    process.env.SUPABASE_URL = await listen(backend);
    process.env.SUPABASE_SERVICE_ROLE = 'fixture-key';
    t.mock.module('../services/queue/connection.js', { namedExports: {
        connection: { connect: async () => { throw new Error('offline'); }, disconnect() {} },
    } });
    if (!live) t.mock.module('yahoo-finance2', { defaultExport: class {
        async chart() { return { quotes: bars.map(bar => ({ ...bar, open:100, high:101, low:99, close:100 })) }; }
    } });
    const { UniverseBuilder } = await import('../services/universe/universeBuilder.js');
    const { SecurityMaster } = await import('../services/universe/securityMaster.js');
    const { FundamentalEngine } = await import('../services/compute/fundamentalEngine.js');
    const { docIntelPipeline } = await import('../services/docintel/pipeline.js');
    const symbols = live ? ['RELIANCE','SBIN','WIPRO','TCS','INFY','ICICIBANK','HDFCBANK','LT',
        'TATASTEEL','HINDALCO','BAJFINANCE','BEL','SUNPHARMA','BHARTIARTL','NTPC','AXISBANK'] : ['TEST'];
    const universe = symbols.map(symbol => ({symbol, exchange:'NSE'}));
    t.mock.method(UniverseBuilder.prototype, 'buildDailyUniverse', async () => universe);
    t.mock.method(SecurityMaster, 'upsertSymbolsBatch', async () => {});
    t.mock.method(SecurityMaster, 'getActiveUniverse', async () => universe);
    if (!live) t.mock.method(FundamentalEngine, 'scoreFundamentals', async () => ({ score: null, metrics: null }));
    if (!live) t.mock.method(docIntelPipeline, 'getCompanyIntel', async () => [{ filing_date: today, metadata: {
        source_title:'Annual results', source_name:'Exchange', source_url:'https://example.org/filing.pdf' }, extracted_facts:[]}]);
    const api = express();
    api.use('/api/research', (await import('../routes/research.js')).default);
    const url = (await listen(api)) + '/api/research';
    const started = await (await fetch(url + '/run', { method: 'POST' })).json();
    assert.ok(started.runId, JSON.stringify(started));
    let run;
    for (let i = 0; i < (live ? 1800 : 100); i++) {
        run = (await (await fetch(url + '/status')).json()).run;
        if (run?.status !== 'RUNNING') break;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(run?.status, 'COMPLETED', JSON.stringify(run));
    const list = await (await fetch(url + '/watchlist')).json();
    assert.equal(list.run.summary.priced, symbols.length);
    assert.ok(list.run.summary.patterns <= list.run.summary.momentum);
    if (live) {
        assert.ok(tables.stock_features?.length, 'Expected measured features for live equities');
        assert.equal(run.candidates_remaining, tables.trade_plans.length);
        for (const plan of list.watchlist) assert.ok(plan.thesis.asOf && plan.thesis.bulletPoints.length);
        console.log('Market verification', JSON.stringify({equities:symbols.length, bars:tables.daily_ohlcv.length,
            features:tables.stock_features.length, plans:list.watchlist.map(p=>[p.symbol,p.date,p.setup_type,p.trade_readiness])}));
        return;
    }
    assert.equal(list.watchlist[0]?.symbol, 'TEST');
    tables.trade_plans.push({ symbol: 'TEST', run_id: 'partial', date: '2099-01-01' });
    const detail = await (await fetch(url + '/stock/TEST?runId=' + started.runId)).json();
    assert.equal(detail.plan?.run_id, started.runId);
    assert.match(detail.plan.thesis.summary, /TEST closed at/);
    assert.ok(detail.plan.thesis.bulletPoints.some(line => line.includes('excluded from the score')));
    assert.equal(detail.plan.thesis.documents[0].title, 'Annual results');
    assert.equal(detail.plan.thesis.assessment.direction, 'Uptrend');
    assert.ok(detail.plan.thesis.assessment.confidence.matches >= 12);
    assert.equal(detail.plan.confidence, detail.plan.thesis.assessment.confidence.rate);
    assert.equal(list.watchlist[0].thesis.assessment.asOf,detail.plan.date);
    assert.equal(detail.ohlcv.length, 250);
    assert.equal(detail.ohlcv.at(-1).date, detail.plan.date);
    const brief = await (await fetch(url + '/brief/%5ENSEI')).json();
    assert.equal(brief.symbol, '^NSEI');
    assert.equal(brief.assessment.direction,'Mixed');
    assert.equal(brief.assessment.confidence,null);
    assert.ok(brief.observations.some(o => o.label === 'Breakout check'));
    assert.equal((await fetch(url + '/brief/INVALID!')).status, 400);
});
