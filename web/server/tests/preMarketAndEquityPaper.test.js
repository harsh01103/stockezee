import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    buildTradeLevels,
    scoreMurphyTechnicals,
    scoreGrahamFundamentals,
    scoreHeadlinePolarity,
    selectDiversifiedTopN,
    assessMarketRegime
} from '../services/compute/preMarketPicks.js';
import { simulateWalkForward } from '../services/compute/equityBacktest.js';
import { createEquityLedgerStore, EQUITY_INITIAL_CAPITAL } from '../services/equityLedgerService.js';
import { createEquityAutoTrader } from '../services/equityAutoTrader.js';

function makeUptrendBars(count = 85, startPrice = 100) {
    const bars = [];
    let price = startPrice;
    for (let i = 0; i < count; i++) {
        const d = new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10);
        const step = i % 4 === 2 ? -1.4 : i % 4 === 3 ? -0.4 : 1.6;
        price = Math.max(10, price + step);
        bars.push({
            date: d,
            open: price - 0.5,
            high: price + 2.0,
            low: price - 2.0,
            close: price + (step > 0 ? 1.1 : -0.7),
            volume: 1_000_000 + (step > 0 ? 400_000 : 0) + i * 10_000
        });
    }
    return bars;
}

test('Murphy & Graham scoring and ₹5L trade level sizing work accurately', () => {
    const bars = makeUptrendBars(75, 200);
    const murphy = scoreMurphyTechnicals('TEST.NS', bars, []);
    assert.equal(murphy.direction, 'Uptrend');
    assert.ok(murphy.bullScore >= 60);
    assert.ok(murphy.atr20 > 0);
    assert.ok(murphy.adx14 > 0);
    assert.ok(Array.isArray(murphy.checklist) && murphy.checklist.length === 8);
    assert.ok(murphy.checklistPassed >= 5);

    const graham = scoreGrahamFundamentals(
        280,
        { score: 75, metrics: { roe: 0.22, revenueGrowth: 0.18, epsGrowth: 0.20, peRatio: 18, priceToBook: 1.1, debtToEquity: 0.3, currentRatio: 1.8 } },
        {
            reference: 400, normalized: 24, bookValue: 296, latestQuarter: '2026-09-30',
            cashConversion: 1.2, interestCoverage: 6,
            periods: [{ date: '2026-03-31', eps: 28 }, { date: '2025-03-31', eps: 24 }, { date: '2024-03-31', eps: 20 }]
        }
    );
    assert.ok(graham.bullScore >= 75);
    assert.equal(graham.marginOfSafetyPct, 30);
    assert.equal(graham.allPositiveEps, true);
    assert.equal(graham.epsGrew3Y, true);
    assert.equal(graham.peTimesPb, 19.8);
    assert.equal(graham.checklistPassed, 7);

    const levels = buildTradeLevels({
        direction: 'LONG',
        lastClose: 280,
        atr20: 6,
        resistance: 285,
        support: 260,
        last10Low: 270,
        last10High: 288,
        capital: 500_000
    });
    assert.equal(levels.action, 'BUY');
    assert.ok(levels.entryTrigger >= 280);
    assert.ok(levels.stopLoss < levels.entryTrigger);
    assert.ok(levels.target1 > levels.entryTrigger);
    assert.ok(levels.target2 > levels.target1);
    assert.ok(levels.capitalRequired <= 75_000);
    assert.ok(levels.maxRiskRs <= 7_600);

    assert.equal(scoreHeadlinePolarity('Company profit surges after major order win'), 1);
    assert.equal(scoreHeadlinePolarity('Stock plunges after regulatory probe and loss warning'), -1);
});

test('₹5,00,000 equity paper ledger tracks open, charges, net P&L, short margin and reset', (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'eq-ledger-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const store = createEquityLedgerStore(join(dir, 'ledger.json'));

    const init = store.getState();
    assert.equal(init.initialCapital, EQUITY_INITIAL_CAPITAL);
    assert.equal(init.balance, 500_000);

    const { trade } = store.openEquityTrade({
        symbol: 'RELIANCE',
        ticker: 'RELIANCE.NS',
        action: 'BUY',
        qty: 20,
        entryPrice: 1000,
        stopLoss: 960,
        target1: 1080,
        target2: 1120,
        source: 'PRE_MARKET'
    });
    assert.equal(trade.status, 'OPEN');
    assert.ok(store.getState().balance < 480_000); // 20k capital + charges deducted

    const { trade: closed, state } = store.closeEquityTrade(trade.id, 1100, { exitReason: 'Hit Target 1' });
    assert.equal(closed.status, 'CLOSED');
    assert.equal(closed.grossPnl, 2000);
    assert.ok(closed.netPnl > 1900 && closed.netPnl < 2000);
    assert.ok(state.totalEquity > 501_900);
    assert.equal(state.winRate, 100);

    const reset = store.resetAccount();
    assert.equal(reset.balance, 500_000);
    assert.equal(reset.trades.length, 0);
});

test('Equity auto-trader executes armed trigger, trails SL at T1, and exits at T2', async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'eq-auto-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const store = createEquityLedgerStore(join(dir, 'ledger.json'));

    let price = 995;
    const notifications = [];
    const trader = createEquityAutoTrader({
        store,
        fetchQuotes: async (tickers) => tickers.map(ticker => ({ ticker, quote: { last: price, bid: price, ask: price } })),
        marketOpenFn: () => true,
        notify: (msg) => notifications.push(msg),
        preMarketProvider: async () => null
    });

    store.armPendingOrder({
        symbol: 'TCS',
        ticker: 'TCS.NS',
        action: 'BUY',
        qty: 10,
        entryTrigger: 1000,
        entryMax: 1010,
        stopLoss: 970,
        target1: 1040,
        target2: 1070,
        source: 'PRE_MARKET',
        forDate: '2026-11-27'
    });

    // Price below trigger -> stays pending
    await trader.pollCycle();
    assert.equal(store.getState().openCount, 0);
    assert.equal(store.getState().pendingOrders.length, 1);

    // Price crosses into trigger zone -> fills with slippage
    price = 1002;
    await trader.pollCycle();
    assert.equal(store.getState().openCount, 1);
    assert.equal(store.getState().pendingOrders.length, 0);
    assert.equal(notifications.length, 1);

    // Price reaches Target 1 -> SL trails to breakeven
    price = 1045;
    await trader.pollCycle();
    const openTrade = store.getState().trades.find(x => x.status === 'OPEN');
    assert.equal(openTrade.t1Reached, true);
    assert.equal(openTrade.stopLoss, openTrade.entryPrice);

    // Price reaches Target 2 -> closes trade with profit
    price = 1075;
    await trader.pollCycle();
    const finalState = store.getState();
    assert.equal(finalState.openCount, 0);
    assert.equal(finalState.closedCount, 1);
    assert.equal(finalState.trades[0].exitReason, 'Hit Target 2');
    assert.ok(finalState.realizedPnl > 650);
    assert.equal(notifications.length, 2);
});

test('Sector diversification cap, market regime filter, and zero-lookahead walk-forward backtester work properly', () => {
    const items = [
        { symbol: 'SBIN', sector: 'Banks', compositeScore: 95 },
        { symbol: 'ICICIBANK', sector: 'Banks', compositeScore: 92 },
        { symbol: 'HDFCBANK', sector: 'Banks', compositeScore: 90 },
        { symbol: 'INFY', sector: 'IT', compositeScore: 88 },
        { symbol: 'TCS', sector: 'IT', compositeScore: 85 },
        { symbol: 'WIPRO', sector: 'IT', compositeScore: 82 },
        { symbol: 'RELIANCE', sector: 'Energy', compositeScore: 80 }
    ];
    const diversified = selectDiversifiedTopN(items, 5, 2);
    assert.equal(diversified.length, 5);
    assert.deepEqual(
        diversified.map(i => i.symbol),
        ['SBIN', 'ICICIBANK', 'INFY', 'TCS', 'RELIANCE']
    );

    const bullBench = makeUptrendBars(120, 24000);
    const regime = assessMarketRegime(bullBench);
    assert.equal(regime.state, 'BULLISH');
    assert.ok(regime.benchmarkClose > regime.sma50);

    // Flip benchmark into bear phase for last 25 sessions to test Regime Defensive Cash exit
    const mixedBench = bullBench.map((b, i) => {
        if (i < 95) return b;
        const drop = (i - 94) * 90;
        return { ...b, open: b.open - drop, high: b.high - drop, low: b.low - drop, close: b.close - drop };
    });

    const seriesByTicker = {
        'ALPHA.NS': makeUptrendBars(120, 200),
        'BETA.NS': makeUptrendBars(120, 350)
    };
    const bt = simulateWalkForward({
        seriesByTicker,
        benchmarkBars: mixedBench,
        sectorByTicker: {
            'ALPHA.NS': 'Banks',
            'BETA.NS': 'IT'
        },
        capital: 500_000,
        topN: 4,
        maxPerSector: 2,
        rebalDays: 10
    });
    assert.equal(bt.initialCapital, 500_000);
    assert.equal(bt.zeroLookahead, true);
    assert.ok(bt.tradingDays >= 50);
    assert.ok(bt.totalTrades >= 2);
    assert.equal(bt.openAtEnd, 0);
    assert.ok(bt.maxDrawdownPct >= 0);
    assert.ok(Array.isArray(bt.monthlyReturns) && bt.monthlyReturns.length >= 1);
    assert.ok(Array.isArray(bt.yearlyReturns) && bt.yearlyReturns.length >= 1);
});
