import test from 'node:test';
import assert from 'node:assert/strict';
import {
    getOptionsDashboard,
    getOptionChain,
    __setUpstoxHttpClientForTests,
    __resetOptionsCacheForTests,
} from '../optionsService.js';

function makeMockResponses() {
    return {
        '/v2/option/contract': {
            data: [{ expiry: '2026-12-03', underlying_key: 'NSE_INDEX|Nifty 50' }],
        },
        '/v3/market-quote/ohlc': {
            data: {
                'NSE_INDEX:India VIX': { instrument_token: 'NSE_INDEX|India VIX', last_price: 13.25 },
                'NSE_INDEX:Nifty 50': { instrument_token: 'NSE_INDEX|Nifty 50', last_price: 24250, live_ohlc: { open: 24180, high: 24280, low: 24150, volume: 120000 }, prev_ohlc: { close: 24190 } },
            },
        },
        '/v2/option/chain': {
            data: [
                {
                    strike_price: 24250,
                    call_options: { instrument_key: 'NSE_FO|1', market_data: { ltp: 140, bid_price: 139.5, ask_price: 140.5, oi: 50000, prev_oi: 48000, volume: 10000, close_price: 130 }, option_greeks: { iv: 13.5 } },
                    put_options: { instrument_key: 'NSE_FO|2', market_data: { ltp: 125, bid_price: 124.5, ask_price: 125.5, oi: 60000, prev_oi: 59000, volume: 11000, close_price: 120 }, option_greeks: { iv: 13.8 } },
                },
            ],
        },
    };
}

test('optionsService deduplicates concurrent calls, caches contracts, and falls back on 429', async () => {
    __resetOptionsCacheForTests();
    const responses = makeMockResponses();
    const calls = [];
    let simulate429 = false;

    __setUpstoxHttpClientForTests(async (url) => {
        if (simulate429) {
            const err = new Error('Too Many Requests');
            err.response = {
                status: 429,
                headers: { 'retry-after': '10' },
                data: { errors: [{ message: 'Too Many Request Sent' }] },
            };
            throw err;
        }
        calls.push(url);
        if (url.includes('/v2/option/contract')) return { data: responses['/v2/option/contract'] };
        if (url.includes('/v3/market-quote/ohlc')) return { data: responses['/v3/market-quote/ohlc'] };
        if (url.includes('/v2/option/chain')) return { data: responses['/v2/option/chain'] };
        throw new Error(`Unexpected url: ${url}`);
    });

    try {
        // Concurrent getOptionChain calls share one upstream fetch per endpoint
        const [c1, c2] = await Promise.all([
            getOptionChain('NIFTY', '', [], 'test-token'),
            getOptionChain('NIFTY', '', [], 'test-token'),
        ]);
        assert.equal(c1.rows.length, 1);
        assert.equal(c2.rows.length, 1);
        assert.equal(calls.length, 3);

        // Even when upstream flips to 429, warm cache satisfies dashboard/chain cleanly
        simulate429 = true;
        const dash = await getOptionsDashboard('NIFTY', [], 'test-token');
        assert.equal(dash.expiry, '2026-12-03');
        assert.equal(dash.quote.price, 24250);
        assert.equal(dash.quote.change, 60);
        assert.equal(dash.quote.volume, 120000);
        assert.equal(dash.vix, '13.25');
    } finally {
        __setUpstoxHttpClientForTests(null);
        __resetOptionsCacheForTests();
    }
});

test('optionsService enters cooldown when cold Upstox requests return 429', async () => {
    __resetOptionsCacheForTests();
    let hitCount = 0;

    __setUpstoxHttpClientForTests(async () => {
        hitCount += 1;
        const err = new Error('Too Many Requests');
        err.response = {
            status: 429,
            headers: { 'retry-after': '120' },
            data: { errors: [{ message: 'Too Many Request Sent' }] },
        };
        throw err;
    });

    try {
        await assert.rejects(() => getOptionsDashboard('NIFTY', [], 'test-token'), { status: 429, retryAfter: 120 });
        assert.equal(hitCount, 1);

        // Second immediate call uses cooldown without hitting upstream again
        await assert.rejects(() => getOptionsDashboard('NIFTY', [], 'test-token'), /rate-limited/i);
        assert.equal(hitCount, 1);
    } finally {
        __setUpstoxHttpClientForTests(null);
        __resetOptionsCacheForTests();
    }
});
