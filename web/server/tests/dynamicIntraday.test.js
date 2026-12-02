import test from 'node:test';
import assert from 'node:assert/strict';
import { createDynamicScanner, freshDynamicQuote, studyWindow, topTen } from '../services/compute/dynamicIntraday.js';
import { createEquityAutoTrader } from '../services/equityAutoTrader.js';

const minute = 60000;
const open = Date.parse('2026-12-01T09:15:00+05:30');
const cutoff = open + 15 * minute;
const nse = { key: 'NSE_EQ|X', ticker: 'ONE.NS', symbol: 'ONE', isin: 'X', venue: 'NSE' };
const bse = { key: 'BSE_EQ|Y', ticker: 'TWO.BO', symbol: 'TWO', isin: 'Y', venue: 'BSE' };

function candle(i, direction = 1) {
    const price = 100 + direction * i;
    return { ts: open + i * minute, open: price, high: price + 0.6, low: price - 0.6,
        close: price + 0.5 * direction, volume: i < 10 ? 100 : 180 };
}

test('only the fifteen exact closed minutes qualify, regardless of order or partial candles', () => {
    const history = new Map();
    for (let i = 15; i >= 0; i--) history.set(open + i * minute, candle(i));
    const result = studyWindow(nse, history, cutoff);
    assert.equal(result.signal.action, 'BUY');
    assert.equal(result.signal.price, candle(14).close);
    assert.equal(result.signal.dataAsOf, new Date(cutoff).toISOString());
    history.delete(open + minute);
    history.set(open - minute, candle(-1));
    assert.equal(studyWindow(nse, history, cutoff).signal, null);
    history.set(open + minute, { ...candle(1), low: 9999 });
    assert.equal(studyWindow(nse, history, cutoff).count, 14);
});

test('downward structure, a breakdown and expanding volume must agree for a sell', () => {
    const history = new Map(Array.from({ length: 15 }, (_, i) => [open + i * minute, candle(i, -1)]));
    assert.equal(studyWindow(bse, history, cutoff).signal.action, 'SELL');
    for (const bar of history.values()) bar.volume = 100;
    assert.equal(studyWindow(bse, history, cutoff).signal, null);
});

test('one top ten across exchanges and directions with one entry per stock', () => {
    const rows = Array.from({ length: 18 }, (_, i) => ({ ticker: String(i), isin: String(i), score: i }));
    rows.push({ ticker: '17.BO', isin: '17', score: -80 });
    const ranked = topTen(rows);
    assert.equal(ranked.length, 10);
    assert.equal(ranked[0].ticker, '17.BO');
    assert.equal(ranked[9].rank, 10);
    assert.equal(new Set(ranked.map(row => row.isin)).size, 10);
});

test('full-directory collector publishes only scheduled windows and expires paper confirmations', async () => {
    let now = open;
    const scanner = createDynamicScanner({
        clock: () => now,
        listings: async venue => venue === 'NSE' ? [nse] : [bse],
        readBatch: async stocks => stocks.map(s => {
            const i = Math.floor((now - open) / minute) - 1;
            return { instrument_token: s.key, prev_ohlc: candle(i, s === bse ? -1 : 1), live_ohlc: candle(i + 1) };
        })
    });
    for (let i = 1; i <= 14; i++) {
        now = open + i * minute;
        await scanner.tick(() => 'test');
        assert.deepEqual(scanner.status().picks, []);
    }
    now = cutoff;
    await scanner.tick(() => 'test');
    const report = scanner.status();
    assert.equal(report.analyzed, 2);
    assert.equal(report.picks.length, 2);
    const through = new Date(cutoff).toISOString();
    assert.ok(scanner.confirmed(nse.ticker, 'BUY', through));
    assert.ok(!scanner.confirmed(nse.ticker, 'SELL', through));
    assert.ok(!scanner.confirmed(nse.ticker, 'BUY', undefined));
    now += 29 * minute;
    await scanner.tick(() => 'test');
    assert.equal(scanner.status().completedAt, report.completedAt);
    now += minute;
    assert.ok(!scanner.confirmed(nse.ticker, 'BUY', through));
    await scanner.tick(() => 'test');
    assert.deepEqual(scanner.status().picks, []);
    now += 86400000;
    assert.equal(scanner.status().completedAt, null);
});

test('paper fills require a recent, usable quote', () => {
    const quote = { last: 100, status: 'Live snapshot', asOf: new Date(cutoff).toISOString() };
    assert.ok(freshDynamicQuote(quote, cutoff));
    assert.ok(!freshDynamicQuote(quote, cutoff + 3 * minute));
    assert.ok(!freshDynamicQuote({ ...quote, status: 'Last known quote' }, cutoff));
});

test('paper triggers discard legacy dynamic orders and fill confirmed buys as intraday', async () => {
    const through = new Date(cutoff).toISOString();
    const pending = { id: 'current', ticker: nse.ticker, action: 'BUY', qty: 1, entryTrigger: 100, entryMax: 102,
        source: 'DYNAMIC_LIVE', signalAsOf: through };
    const removed = [], fills = [];
    const store = {
        getState: () => ({ settings: {}, trades: [], unrealizedPnl: 0, pendingOrders: [
            { ...pending, id: 'legacy', signalAsOf: undefined }, pending
        ] }),
        removePendingOrder: id => removed.push(id),
        openEquityTrade: order => { fills.push(order); return { trade: order }; }
    };
    const trader = createEquityAutoTrader({ store, marketOpenFn: () => true, notify: () => {},
        confirmDynamic: (ticker, action, time) => ticker === nse.ticker && action === 'BUY' && time === through,
        fetchQuotes: async () => [{ ticker: nse.ticker, quote: { last: 101, status: 'Live snapshot', asOf: new Date().toISOString() } }]
    });
    await trader.pollCycle();
    assert.deepEqual(removed, ['legacy', 'current']);
    assert.equal(fills.length, 1);
    assert.equal(fills[0].product, 'INTRADAY');
});

test('collector accepts unrotated live_ohlc at end-minute and retries transient batch errors', async () => {
    let now = open;
    let attempts = 0;
    const scanner = createDynamicScanner({
        clock: () => now,
        listings: async venue => venue === 'NSE' ? [nse] : [],
        readBatch: async stocks => {
            const idx = Math.floor((now - open) / minute) - 1;
            if (idx === 5 && attempts++ === 0) throw new Error('transient timeout');
            return stocks.map(s => ({
                instrument_token: s.key,
                prev_ohlc: idx === 10 ? candle(9) : candle(idx),
                live_ohlc: idx === 10 ? candle(10) : candle(idx + 1),
            }));
        }
    });
    for (let i = 1; i <= 15; i++) {
        now = open + i * minute;
        await scanner.tick(() => 'test');
    }
    const report = scanner.status();
    assert.equal(report.analyzed, 1);
    assert.equal(report.picks.length, 1);
    assert.equal(report.error, null);
});

test('mid-session startup backfills current cutoff when analyzed is 0', async () => {
    let now = cutoff + minute;
    const scanner = createDynamicScanner({
        clock: () => now,
        listings: async venue => venue === 'NSE' ? [nse] : [],
        readBatch: async stocks => stocks.map(s => ({ instrument_token: s.key, prev_ohlc: candle(14), live_ohlc: candle(15) })),
        readIntraday: async () => Array.from({ length: 15 }, (_, i) => [open + i * minute, candle(i)]),
        backfillDelayMs: 0,
    });
    await scanner.tick(() => 'test');
    await new Promise(r => setTimeout(r, 20));
    const report = scanner.status();
    assert.equal(report.analyzed, 1);
    assert.equal(report.picks.length, 1);
    assert.equal(report.picks[0].ticker, nse.ticker);
});
