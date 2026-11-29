import YahooFinance from 'yahoo-finance2';
import { calculateEquityCharges, EQUITY_INITIAL_CAPITAL } from '../equityLedgerService.js';
import { loadSeries } from '../../routes/researchBrief.js';
import { FeatureEngine } from './featureEngine.js';
import { TechnicalEngine } from './technicalEngine.js';

const yahoo = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
const round2 = n => Math.round(n * 100) / 100;
const SLIPPAGE_PCT = 0.001;

const BACKTEST_UNIVERSE = [
    ['RELIANCE.NS', 'Energy'], ['TCS.NS', 'IT'], ['INFY.NS', 'IT'], ['HDFCBANK.NS', 'Banks'],
    ['ICICIBANK.NS', 'Banks'], ['SBIN.NS', 'Banks'], ['AXISBANK.NS', 'Banks'], ['KOTAKBANK.NS', 'Banks'],
    ['LT.NS', 'Infra'], ['ITC.NS', 'FMCG'], ['BHARTIARTL.NS', 'Telecom'], ['SUNPHARMA.NS', 'Pharma'],
    ['MARUTI.NS', 'Auto'], ['M&M.NS', 'Auto'], ['HINDALCO.NS', 'Metals'], ['TATASTEEL.NS', 'Metals'],
    ['JSWSTEEL.NS', 'Metals'], ['NTPC.NS', 'Power'], ['COALINDIA.NS', 'Energy'], ['ONGC.NS', 'Energy'],
    ['IOC.NS', 'Energy'], ['GAIL.NS', 'Energy'], ['BAJFINANCE.NS', 'Finance'], ['BAJAJFINSV.NS', 'Finance'],
    ['BANKBARODA.NS', 'Banks'], ['PNB.NS', 'Banks'], ['UNIONBANK.NS', 'Banks'], ['CANBK.NS', 'Banks'],
    ['PFC.NS', 'Finance'], ['RECLTD.NS', 'Finance'], ['HAL.NS', 'Defense'], ['BEL.NS', 'Defense'],
    ['BHEL.NS', 'Industrials'], ['DLF.NS', 'Realty'], ['PRESTIGE.NS', 'Realty'], ['ASIANPAINT.NS', 'Consumer'],
    ['INDIGO.NS', 'Aviation'], ['TITAN.NS', 'Consumer'], ['TRENT.NS', 'Retail'], ['WIPRO.NS', 'IT'],
    ['HCLTECH.NS', 'IT'], ['TECHM.NS', 'IT'], ['ADANIPORTS.NS', 'Infra'], ['POWERGRID.NS', 'Power'],
    ['ULTRACEMCO.NS', 'Cement'], ['GRASIM.NS', 'Cement'], ['DRREDDY.NS', 'Pharma'], ['CIPLA.NS', 'Pharma'],
    ['DIVISLAB.NS', 'Pharma'], ['TATAPOWER.NS', 'Power'], ['BPCL.NS', 'Energy'], ['HINDUNILVR.NS', 'FMCG'],
    ['HEROMOTOCO.NS', 'Auto'], ['EICHERMOT.NS', 'Auto'], ['TVSMOTOR.NS', 'Auto'], ['BAJAJ-AUTO.NS', 'Auto'],
    ['SIEMENS.NS', 'Industrials'], ['ABB.NS', 'Industrials'], ['CHOLAFIN.NS', 'Finance']
];

async function fetch5YrDaily(ticker) {
    const since = new Date();
    since.setUTCFullYear(since.getUTCFullYear() - 5);
    const chart = await yahoo.chart(ticker, { period1: since, interval: '1d' }, { fetchOptions: { signal: AbortSignal.timeout(10000) } });
    return (chart.quotes ?? [])
        .filter(q => q.close > 0 && q.open > 0 && q.high > 0 && q.low > 0 && q.date)
        .map(q => ({
            date: new Date(q.date).toISOString().slice(0, 10),
            open: q.open,
            high: q.high,
            low: q.low,
            close: q.close,
            volume: Number.isFinite(q.volume) ? q.volume : 0
        }));
}

/**
 * Strictly zero-lookahead walk-forward simulation of the Murphy Primary-Trend
 * Volatility-Adjusted Momentum + NIFTY 50 Regime Rotation portfolio.
 * Uses only daily OHLCV bars strictly prior to trade day t (no future fundamental lookahead),
 * executes at day t open with 0.1% slippage + full NSE delivery charges, and caps sector exposure.
 */
export function simulateWalkForward({
    seriesByTicker,
    benchmarkBars,
    sectorByTicker = {},
    capital = EQUITY_INITIAL_CAPITAL,
    topN = 6,
    maxPerSector = 2,
    rebalDays = 20
}) {
    const allDates = [...new Set(benchmarkBars.map(b => b.date))].sort();
    if (allDates.length < 90) {
        throw new Error('Insufficient benchmark history for walk-forward backtest');
    }

    const barByDate = new Map();
    const indexByDate = new Map();
    for (const [ticker, bars] of Object.entries(seriesByTicker)) {
        const m = new Map();
        const idxMap = new Map();
        bars.forEach((b, idx) => { m.set(b.date, b); idxMap.set(b.date, idx); });
        barByDate.set(ticker, m);
        indexByDate.set(ticker, idxMap);
    }

    const benchMap = new Map();
    benchmarkBars.forEach((b, idx) => benchMap.set(b.date, idx));

    const longWindow = allDates.length >= 280;
    const startIdx = longWindow ? 255 : 65;

    let cash = capital;
    let peakEquity = capital;
    let maxDrawdownPct = 0;
    const openPositions = new Map();
    const closedTrades = [];
    const equityCurve = [];

    for (let dIdx = startIdx; dIdx < allDates.length; dIdx++) {
        const today = allDates[dIdx];
        const prevDay = allDates[dIdx - 1];

        if ((dIdx - startIdx) % rebalDays === 0) {
            const bPrevIdx = benchMap.get(prevDay);
            const benchSlice = bPrevIdx != null ? benchmarkBars.slice(Math.max(0, bPrevIdx - 205), bPrevIdx + 1) : [];
            const benchCloses = benchSlice.map(b => b.close);
            const bLast = benchCloses.at(-1);
            const bSma50 = FeatureEngine.computeSMA(benchCloses, 50);
            const marketUp = Boolean(bLast && bSma50 && bLast > bSma50);

            const ranked = [];
            if (marketUp) {
                for (const [ticker, bars] of Object.entries(seriesByTicker)) {
                    const prevIdx = indexByDate.get(ticker)?.get(prevDay);
                    const minBars = longWindow ? 252 : 55;
                    if (prevIdx == null || prevIdx < minBars) continue;

                    const hist = bars.slice(Math.max(0, prevIdx - 252), prevIdx + 1);
                    const cls = hist.map(b => b.close);
                    const last = cls.at(-1);
                    const sma20 = FeatureEngine.computeSMA(cls, 20);
                    const sma50 = FeatureEngine.computeSMA(cls, 50);
                    const sma200 = FeatureEngine.computeSMA(cls, 200);

                    if (longWindow) {
                        if (!(sma200 && sma50 && last > sma200 && sma50 > sma200)) continue;
                    } else if (!(sma50 && sma20 && last > sma50 && last > sma20)) {
                        continue;
                    }

                    const len = cls.length;
                    const ret6m = len >= 127 ? (last / cls[len - 127]) - 1 : (last / cls[0]) - 1;
                    const ret3m = len >= 64 ? (last / cls[len - 64]) - 1 : (last / cls[Math.max(0, len - 30)]) - 1;
                    const ret12_1 = len >= 252 ? (cls[len - 22] / cls[0]) - 1 : ret6m;
                    if (ret6m <= 0) continue;

                    const atrPct = (TechnicalEngine.computeATR(hist, 20) || last * 0.02) / last;
                    const obvBoost = FeatureEngine.isOBVRising(hist, 20) ? 0.8 : 0;
                    const sharpeMom = ((0.45 * ret6m + 0.35 * ret3m + 0.20 * ret12_1) / Math.max(0.01, atrPct)) + obvBoost;
                    ranked.push({
                        ticker,
                        sector: sectorByTicker[ticker] || 'Other',
                        score: sharpeMom
                    });
                }
                ranked.sort((a, b) => b.score - a.score);
            }

            const targets = [];
            const secCount = {};
            for (const cand of ranked) {
                if (targets.length >= topN) break;
                const used = secCount[cand.sector] || 0;
                if (used >= maxPerSector) continue;
                targets.push(cand.ticker);
                secCount[cand.sector] = used + 1;
            }
            const targetSet = new Set(targets);

            // Exit positions no longer in Top-N or rotated out during bear regime
            for (const [ticker, pos] of [...openPositions.entries()]) {
                if (targetSet.has(ticker)) continue;
                const bar = barByDate.get(ticker)?.get(today);
                if (!bar) continue;
                const exitPrice = round2(bar.open * (1 - SLIPPAGE_PCT));
                const exitCharges = calculateEquityCharges(exitPrice, pos.qty, 'SELL', 'DELIVERY');
                const grossPnl = round2((exitPrice - pos.entryPrice) * pos.qty);
                const netPnl = round2(grossPnl - pos.entryCharges.total - exitCharges.total);
                cash = round2(cash + pos.capitalBlocked + grossPnl - exitCharges.total);
                closedTrades.push({
                    ticker,
                    action: 'BUY',
                    entryDate: pos.entryDate,
                    exitDate: today,
                    entryPrice: pos.entryPrice,
                    exitPrice,
                    qty: pos.qty,
                    grossPnl,
                    netPnl,
                    exitReason: marketUp ? 'Rank Rotation' : 'Regime Defensive Cash'
                });
                openPositions.delete(ticker);
            }

            // Equal-weight deploy into new targets
            let openVal = 0;
            for (const [ticker, pos] of openPositions.entries()) {
                const openMark = barByDate.get(ticker)?.get(today)?.open ?? pos.entryPrice;
                openVal += pos.qty * openMark;
            }
            const totalEquityNow = cash + openVal;
            const slotCap = (totalEquityNow / topN) * 0.98;

            for (const ticker of targets) {
                if (openPositions.has(ticker)) continue;
                const bar = barByDate.get(ticker)?.get(today);
                if (!bar) continue;
                const entryPrice = round2(bar.open * (1 + SLIPPAGE_PCT));
                const qty = Math.floor(slotCap / entryPrice);
                if (qty < 1) continue;
                const entryCharges = calculateEquityCharges(entryPrice, qty, 'BUY', 'DELIVERY');
                const capitalBlocked = round2(entryPrice * qty);
                const totalRequired = round2(capitalBlocked + entryCharges.total);
                if (cash < totalRequired) continue;
                cash = round2(cash - totalRequired);
                openPositions.set(ticker, {
                    ticker,
                    qty,
                    entryDate: today,
                    entryPrice,
                    capitalBlocked,
                    entryCharges
                });
            }
        }

        let openMtm = 0;
        for (const [ticker, pos] of openPositions.entries()) {
            const closeMark = barByDate.get(ticker)?.get(today)?.close ?? pos.entryPrice;
            openMtm += pos.qty * closeMark;
        }
        const equity = round2(cash + openMtm);
        peakEquity = Math.max(peakEquity, equity);
        const dd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
        maxDrawdownPct = Math.max(maxDrawdownPct, dd);
        equityCurve.push({ date: today, equity });
    }

    const startDate = equityCurve[0]?.date || allDates[startIdx];
    const endDate = equityCurve.at(-1)?.date || allDates.at(-1);
    const finalEquity = equityCurve.at(-1)?.equity ?? capital;
    const totalReturnPct = round2(((finalEquity - capital) / capital) * 100);
    const years = Math.max(0.1, (Date.parse(endDate) - Date.parse(startDate)) / (365.25 * 86_400_000));
    const cagrPct = round2((Math.pow(finalEquity / capital, 1 / years) - 1) * 100);

    const bStart = benchmarkBars[benchMap.get(startDate) ?? startIdx]?.close;
    const bEnd = benchmarkBars[benchMap.get(endDate) ?? (benchmarkBars.length - 1)]?.close;
    const benchmarkTotalReturnPct = bStart && bEnd ? round2(((bEnd / bStart) - 1) * 100) : null;
    const benchmarkCagrPct = bStart && bEnd ? round2((Math.pow(bEnd / bStart, 1 / years) - 1) * 100) : null;

    const byYear = new Map();
    for (const pt of equityCurve) byYear.set(pt.date.slice(0, 4), pt.equity);
    const yearlyReturns = [];
    let prevYrEq = capital;
    for (const y of [...byYear.keys()].sort()) {
        const eq = byYear.get(y);
        yearlyReturns.push({ year: y, equity: eq, returnPct: round2(((eq - prevYrEq) / prevYrEq) * 100) });
        prevYrEq = eq;
    }

    const byMonth = new Map();
    for (const pt of equityCurve) byMonth.set(pt.date.slice(0, 7), pt.equity);
    const monthlyReturns = [];
    let prevEq = capital;
    for (const m of [...byMonth.keys()].sort()) {
        const eq = byMonth.get(m);
        monthlyReturns.push({ month: m, equity: eq, returnPct: round2(((eq - prevEq) / prevEq) * 100) });
        prevEq = eq;
    }

    const wins = closedTrades.filter(t => t.netPnl > 0);
    const losses = closedTrades.filter(t => t.netPnl < 0);
    const grossWin = wins.reduce((s, t) => s + t.netPnl, 0);
    const grossLoss = losses.reduce((s, t) => s + Math.abs(t.netPnl), 0);

    return {
        modelName: 'Murphy Primary-Trend Sharpe-Momentum + NIFTY Regime Rotation',
        zeroLookahead: true,
        initialCapital: capital,
        finalEquity,
        startDate,
        endDate,
        tradingDays: equityCurve.length,
        totalReturnPct,
        cagrPct,
        benchmarkTotalReturnPct,
        benchmarkCagrPct,
        alphaCagrPct: benchmarkCagrPct != null ? round2(cagrPct - benchmarkCagrPct) : null,
        maxDrawdownPct: round2(maxDrawdownPct),
        totalTrades: closedTrades.length,
        openAtEnd: openPositions.size,
        winRatePct: closedTrades.length ? round2((wins.length / closedTrades.length) * 100) : 0,
        profitFactor: grossLoss > 0 ? round2(grossWin / grossLoss) : (grossWin > 0 ? 99 : 0),
        yearlyReturns,
        monthsTested: monthlyReturns.length,
        monthsPositive: monthlyReturns.filter(m => m.returnPct > 0).length,
        monthsAbove3Pct: monthlyReturns.filter(m => m.returnPct >= 3).length,
        monthlyReturns,
        recentTrades: closedTrades.slice(-20).reverse()
    };
}

let backtestCache = { expires: 0, result: null };

export async function runLiveWalkForwardBacktest({ supabase = null, capital = EQUITY_INITIAL_CAPITAL, force = false } = {}) {
    if (!force && backtestCache.result && backtestCache.expires > Date.now()) return backtestCache.result;

    const [bench5Y, benchRecent] = await Promise.all([
        fetch5YrDaily('^NSEI').catch(() => []),
        loadSeries('^NSEI', supabase).then(s => s?.rows ?? []).catch(() => [])
    ]);
    const benchMergedMap = new Map();
    for (const b of bench5Y) benchMergedMap.set(b.date, b);
    for (const b of benchRecent) benchMergedMap.set(b.date, b);
    const benchmarkBars = [...benchMergedMap.values()].sort((a, b) => a.date.localeCompare(b.date));

    const seriesByTicker = {};
    const sectorByTicker = {};
    for (let i = 0; i < BACKTEST_UNIVERSE.length; i += 10) {
        const batch = BACKTEST_UNIVERSE.slice(i, i + 10);
        await Promise.all(batch.map(async ([ticker, sector]) => {
            try {
                const rows = await fetch5YrDaily(ticker);
                if (rows.length >= 280) {
                    seriesByTicker[ticker] = rows;
                    sectorByTicker[ticker] = sector;
                }
            } catch { /* skip missing */ }
        }));
    }

    const result = simulateWalkForward({
        seriesByTicker,
        benchmarkBars,
        sectorByTicker,
        capital
    });
    result.universeCount = Object.keys(seriesByTicker).length;
    backtestCache = { expires: Date.now() + 1800_000, result };
    return result;
}
