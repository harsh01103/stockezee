import YahooFinance from 'yahoo-finance2';
import { directory, indiaDay, lookupEquity } from '../market/equityResearchMarket.js';
import { buildTradeLevels } from './equityTradeLevels.js';

const minute = 60_000;
const cycle = 30 * minute;
const yahoo = new YahooFinance();

export function freshDynamicQuote(quote, now = Date.now()) {
    const age = now - Date.parse(quote?.asOf);
    return quote?.last > 0 && ['Live snapshot', 'Public snapshot'].includes(quote.status)
        && age >= 0 && age <= 2 * minute;
}

function session(now) {
    const day = indiaDay(now);
    const open = Date.parse(day + 'T09:15:00+05:30');
    const first = open + 15 * minute;
    const close = open + 375 * minute;
    const weekday = new Date(open).getUTCDay();
    const cutoff = weekday > 0 && weekday < 6 && now >= first
        ? first + Math.floor((Math.min(now, close) - first) / cycle) * cycle : null;
    return { day, open, close, cutoff, weekday };
}

function validBar(bar) {
    return [bar.open, bar.high, bar.low, bar.close].every(p => Number.isFinite(p) && p > 0)
        && bar.high >= Math.max(bar.close, bar.open) && bar.low <= Math.min(bar.close, bar.open)
        && Number.isFinite(bar.volume) && bar.volume >= 0;
}

// Use the exact fifteen exchange timestamps ending at the scheduled close.
export function studyWindow(stock, bars, cutoff) {
    const through = new Date(cutoff).toISOString();
    const base = { ticker: stock.ticker, venue: stock.venue, through, signal: null };
    const window = Array.from({ length: 15 }, (_, i) => bars?.get(cutoff - (15 - i) * minute));
    const count = window.filter(b => b && validBar(b)).length;
    if (count !== 15) return { ...base, count, evidence: [`Received ${count} of 15 completed minute candles.`] };

    const first = window.slice(0, 5);
    const middle = window.slice(5, 10);
    const prior = window.slice(0, 10);
    const high = rows => Math.max(...rows.map(b => b.high));
    const low = rows => Math.min(...rows.map(b => b.low));
    const volume = rows => rows.reduce((sum, b) => sum + b.volume, 0);
    const resistance = high(prior), support = low(prior);
    const close = window[14].close;
    const up = high(middle) > high(first) && low(middle) > low(first);
    const down = high(middle) < high(first) && low(middle) < low(first);
    const total = volume(window);
    const vwap = total ? window.reduce((sum, b) => sum + (b.high + b.low + b.close) / 3 * b.volume, 0) / total : null;
    const ratio = volume(prior) ? 2 * volume(window.slice(10)) / volume(prior) : 0;
    const direction = up && close > resistance && close > vwap ? 1
        : down && close < support && close < vwap ? -1 : 0;
    const ranges = window.slice(1).map((b, i) => Math.max(b.high, window[i].close) - Math.min(b.low, window[i].close));
    const atr = ranges.reduce((a, b) => a + b, 0) / ranges.length;
    const evidence = [
        up ? 'Higher highs and higher lows across the first two five-minute blocks.'
            : down ? 'Lower highs and lower lows across the first two five-minute blocks.' : 'Mixed highs and lows.',
        `First ten minutes: support ₹${support.toFixed(2)}, resistance ₹${resistance.toFixed(2)}. Final close ₹${close.toFixed(2)}.`,
        `15-minute VWAP ${vwap == null ? 'unavailable' : '₹' + vwap.toFixed(2)}. Final five-minute volume per minute ${ratio.toFixed(2)}× the preceding ten.`
    ];
    const study = { ...base, count, evidence };
    if (!direction || !vwap || !atr || ratio <= 1 || window[14].volume <= 0) return study;

    const breakout = Math.abs(close - (direction > 0 ? resistance : support)) / atr;
    const score = direction * Math.round(100 * (0.6 * Math.min(breakout / 3, 1) + 0.4 * Math.min(ratio / 3, 1)) * 10) / 10;
    const levels = buildTradeLevels({ direction: direction > 0 ? 'LONG' : 'SHORT', lastClose: close,
        atr, resistance, support, last10Low: low(window.slice(-10)), last10High: high(window.slice(-10)) });
    if (!(levels.stopLoss > 0 && levels.target2 > 0 && (close - levels.stopLoss) * direction > 0
        && (levels.target2 - levels.target1) * direction > 0 && (levels.target1 - levels.entryTrigger) * direction > 0)) return study;
    return { ...study, signal: { ...levels, ticker: stock.ticker, symbol: stock.symbol, name: stock.name,
        venue: stock.venue, isin: stock.isin, price: close, dataAsOf: through, score, atr14: +atr.toFixed(3),
        evidence, quoteStatus: 'Completed 1m close', executionRules: { ...levels.executionRules,
            confirmWindow: '15 completed minutes with trend, breakout and volume confirmation' } } };
}

export function topTen(signals) {
    const ranked = signals.sort((a, b) => Math.abs(b.score) - Math.abs(a.score) || a.ticker.localeCompare(b.ticker));
    const seen = new Set();
    return ranked.filter(row => {
        const id = row.isin || row.ticker;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
    }).slice(0, 10).map((row, i) => ({ ...row, rank: i + 1 }));
}

async function brokerData(path, token) {
    const response = await fetch('https://api.upstox.com/v3/' + path, {
        headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) {
        const message = response.status === 401 ? 'Reconnect the Upstox market-data session (HTTP 401).'
            : 'Upstox candle request returned HTTP ' + response.status;
        throw Object.assign(new Error(message), { status: response.status });
    }
    return (await response.json()).data;
}

async function minuteBatch(stocks, token) {
    const params = new URLSearchParams({ instrument_key: stocks.map(s => s.key).join(','), interval: 'I1' });
    return Object.values(await brokerData('market-quote/ohlc?' + params, token));
}

export function createDynamicScanner({ clock = Date.now, listings = directory, readBatch = minuteBatch } = {}) {
    const bars = new Map();
    let report, attempted = 0, running = false, error = null, collectionDay, timer;

    async function fetchBatchWithRetry(group, token) {
        try {
            return await readBatch(group, token);
        } catch (err) {
            if ([401, 403, 429].includes(err?.status)) throw err;
            return await readBatch(group, token);
        }
    }

    async function tick(getToken) {
        const now = clock(), { day, open, close, cutoff, weekday } = session(now);
        const end = Math.floor(now / minute) * minute;
        if (running || attempted === end || weekday === 0 || weekday === 6 || end <= open || end > close) return;
        running = true;
        attempted = end;
        try {
            if (day !== collectionDay) { bars.clear(); report = null; collectionDay = day; }
            const token = getToken?.();
            if (!token) throw new Error('A connected Upstox market-data session is required for the exchange-wide scan.');
            const stocks = (await Promise.all(['NSE', 'BSE'].map(listings))).flat();
            const failures = [];
            // Keep concurrency modest so bursty I1 polling never starves the Node event loop.
            for (let i = 0; i < stocks.length; i += 500) {
                const group = stocks.slice(i, i + 500);
                const batches = [];
                for (let j = 0; j < group.length; j += 250) batches.push(fetchBatchWithRetry(group.slice(j, j + 250), token));
                for (const result of await Promise.allSettled(batches)) {
                    if (result.status === 'rejected') {
                        if ([401, 403, 429].includes(result.reason?.status)) throw result.reason;
                        failures.push(result.reason);
                        continue;
                    }
                    for (const row of result.value) {
                        const key = row?.instrument_token;
                        if (!key) continue;
                        // Upstox leaves the closed bar in live_ohlc until the next trade rotates prev_ohlc.
                        const closed = [row.prev_ohlc, row.live_ohlc].find(b => b?.ts === end - minute && validBar(b));
                        const backfill = row.prev_ohlc && row.prev_ohlc.ts >= end - 16 * minute
                            && row.prev_ohlc.ts < end - minute && validBar(row.prev_ohlc) ? row.prev_ohlc : null;
                        if (!closed && !backfill) continue;
                        if (!bars.has(key)) bars.set(key, new Map());
                        const history = bars.get(key);
                        if (backfill) history.set(backfill.ts, backfill);
                        if (closed) history.set(closed.ts, closed);
                        while (history.size > 30) history.delete(Math.min(...history.keys()));
                    }
                }
            }
            error = failures.length ? String(failures[0]?.message || 'Some candle batches were unavailable') : null;
            if (cutoff && report?.cutoff !== cutoff) {
                const studies = stocks.map(s => studyWindow(s, bars.get(s.key), cutoff));
                report = { cutoff, completedAt: new Date(clock()).toISOString(), total: stocks.length,
                    analyzed: studies.filter(s => s.count === 15).length,
                    picks: topTen(studies.flatMap(s => s.signal ? [s.signal] : [])) };
            }
        } catch (err) { error = err.message; }
        finally { running = false; }
    }

    function status() {
        const now = clock(), { day, cutoff, open, close, weekday } = session(now);
        const current = cutoff && report?.cutoff === cutoff ? report : null;
        const acceptingOrders = !!current && now < close - 12 * minute;
        const inSession = weekday > 0 && weekday < 6 && now >= open && now < close;
        const next = inSession ? (cutoff ? cutoff + cycle : open + 15 * minute) : null;
        const picks = current?.picks ?? [];
        return { day, picks, bullish: picks.filter(p => p.action === 'BUY'), bearish: picks.filter(p => p.action === 'SELL'),
            completedAt: current?.completedAt ?? null,
            dataAsOf: cutoff ? new Date(cutoff).toISOString() : null, acceptingOrders,
            nextScanAt: next, refreshIntervalSec: 1800, total: current?.total ?? 0, analyzed: current?.analyzed ?? 0,
            running, error: collectionDay === day ? error : null,
            intradayMode: inSession ? 'Regular session' : 'Market closed' };
    }

    function confirmed(ticker, action, through) {
        const feed = status();
        return feed.acceptingOrders && feed.picks.find(p => p.ticker === ticker && p.action === action && p.dataAsOf === through);
    }

    function start(getToken) {
        if (timer) return;
        // Wait 12s after the minute boundary so the broker rotates previous-minute bars cleanly.
        const run = () => { if (clock() % minute >= 12000) void tick(getToken); };
        run();
        timer = setInterval(run, 5000);
        timer.unref();
    }
    return { tick, start, status, confirmed, stop() { clearInterval(timer); timer = null; } };
}

export const dynamicScanner = createDynamicScanner();

function reviewSession(stock, history, latest) {
    const { cutoff, open } = session(latest);
    if (!cutoff) return null;
    const last = studyWindow(stock, history, cutoff);
    if (last.count === 15) return last;
    for (let end = cutoff - cycle; end >= open + 15 * minute; end -= cycle) {
        const earlier = studyWindow(stock, history, end);
        if (earlier.count === 15) return earlier;
    }
    return last;
}

export async function researchIntraday(ticker, token, now = Date.now()) {
    const stock = await lookupEquity(ticker);
    if (!stock || !stock.isin) return null;
    const trading = session(now);
    const cutoff = trading.cutoff;
    const regular = trading.weekday > 0 && trading.weekday < 6 && now >= trading.open && now < trading.close;
    if (regular && !cutoff) return { ticker: stock.ticker, count: 0, signal: null, evidence: ['Waiting for the first 15 completed minutes of this session.'] };
    let bars, source;
    try {
        if (!token) throw new Error('Broker session unavailable');
        const data = await brokerData('historical-candle/intraday/' + encodeURIComponent(stock.key) + '/minutes/1', token);
        bars = data.candles.map(([date, open, high, low, close, volume]) => [Date.parse(date), { open, high, low, close, volume }]);
        if (!bars.length) throw new Error('No broker candles available');
        source = 'Upstox';
    } catch {
        const end = regular ? cutoff : now;
        const data = await yahoo.chart(stock.ticker, { period1: new Date(end - (regular ? 16 * minute : 5 * 86400000)), period2: new Date(end), interval: '1m' },
            { validateResult: false, fetchOptions: { signal: AbortSignal.timeout(8000) } });
        if (data.meta?.symbol !== stock.ticker) throw new Error('Unexpected candle instrument');
        bars = data.quotes.map(b => [new Date(b.date).getTime(), b]);
        source = 'Yahoo Finance';
    }
    const history = new Map(bars);
    if (regular) return { ...studyWindow(stock, history, cutoff), source };
    const latest = bars.reduce((last, [time, bar]) => time + minute <= now && validBar(bar)
        ? Math.max(last, time + minute) : last, 0);
    const study = latest && reviewSession(stock, history, latest);
    return { ...(study || { ticker: stock.ticker, count: 0, signal: null, evidence: ['No completed session window is available.'] }),
        source, historical: true };
}
