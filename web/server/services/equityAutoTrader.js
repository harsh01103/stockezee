import { dynamicScanner, freshDynamicQuote } from './compute/dynamicIntraday.js';
import axios from 'axios';
import { marketSnapshots, indiaDay } from './market/equityResearchMarket.js';
import { equityLedgerStore } from './equityLedgerService.js';
import { preMarketScheduler } from './compute/preMarketPicks.js';
import { isMarketOpen } from './ledgerService.js';

const SLIPPAGE_PCT = 0.001;
const TICK = 0.05;
const roundUpTick = p => Number((Math.ceil(p / TICK - 1e-9) * TICK).toFixed(2));
const roundDownTick = p => Number((Math.floor(p / TICK + 1e-9) * TICK).toFixed(2));

function notifyTelegram(text) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
    if (!token || !chatId) return;
    axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
        chat_id: chatId,
        text,
        parse_mode: 'Markdown'
    }).catch(() => {});
}

export function realisticEquityEntryFill(action, quote, fallbackLtp) {
    if (action === 'SELL') {
        const ref = quote?.bid > 0 ? quote.bid : fallbackLtp;
        return ref > 0 ? Math.max(TICK, roundDownTick(ref * (1 - SLIPPAGE_PCT))) : null;
    }
    const ref = quote?.ask > 0 ? quote.ask : fallbackLtp;
    return ref > 0 ? roundUpTick(ref * (1 + SLIPPAGE_PCT)) : null;
}

export function realisticEquityExitFill(action, quote, fallbackLtp) {
    if (action === 'SELL') {
        const ref = quote?.ask > 0 ? quote.ask : fallbackLtp;
        return ref > 0 ? roundUpTick(ref * (1 + SLIPPAGE_PCT)) : null;
    }
    const ref = quote?.bid > 0 ? quote.bid : fallbackLtp;
    return ref > 0 ? Math.max(TICK, roundDownTick(ref * (1 - SLIPPAGE_PCT))) : null;
}

export function createEquityAutoTrader({
    store = equityLedgerStore,
    fetchQuotes = marketSnapshots,
    marketOpenFn = isMarketOpen,
    confirmDynamic = dynamicScanner.confirmed,
    notify = notifyTelegram,
    preMarketProvider = async () => preMarketScheduler.status().report || await preMarketScheduler.tick().catch(() => null)
} = {}) {
    const liveQuotes = new Map();
    const extremes = new Map(); // tradeId -> { mfe, mae }
    let polling = false;
    let timer = null;
    let tokenFn = () => null;

    function getLiveLtps() {
        const map = {};
        for (const [ticker, q] of liveQuotes.entries()) {
            if (q?.last > 0) map[ticker] = q.last;
        }
        return map;
    }

    async function refreshQuotesForTickers(tickers) {
        const unique = [...new Set(tickers.filter(Boolean))];
        const token = tokenFn?.();
        for (const snap of await fetchQuotes(unique, token)) {
            if (snap.quote?.last > 0) liveQuotes.set(snap.ticker, snap.quote);
        }
    }

    async function maybeArmTodayPreMarket() {
        const state = store.getState(getLiveLtps());
        if (!state.settings?.autoTradePreMarket) return;
        const today = indiaDay(Date.now());
        if (state.armedDates.includes(today)) return;
        const report = await preMarketProvider();
        if (!report || report.forDate !== today) return;

        for (const pick of report.picks || []) {
            store.armPendingOrder({
                ticker: pick.ticker,
                symbol: pick.symbol,
                name: pick.name,
                action: pick.action,
                qty: pick.suggestedQty,
                entryTrigger: pick.entryTrigger,
                entryMax: pick.entryMax,
                stopLoss: pick.stopLoss,
                target1: pick.target1,
                target2: pick.target2,
                source: 'PRE_MARKET',
                forDate: today
            });
        }
        store.markDateArmed(today);
    }

    async function pollCycle() {
        if (polling) return;
        polling = true;
        try {
            if (marketOpenFn()) {
                await maybeArmTodayPreMarket();
            }

            const state = store.getState(getLiveLtps());
            const openTrades = state.trades.filter(t => t.status === 'OPEN');
            const pending = state.pendingOrders || [];
            if (!openTrades.length && !pending.length) return;

            await refreshQuotesForTickers([
                ...openTrades.map(t => t.ticker),
                ...pending.map(p => p.ticker)
            ]);

            if (!marketOpenFn()) return;

            const today = indiaDay(Date.now());
            const todayRealized = state.trades
                .filter(t => t.status === 'CLOSED' && String(t.exitTimestamp || '').startsWith(today))
                .reduce((s, t) => s + (Number(t.netPnl) || 0), 0);
            const dailyBreached = todayRealized + state.unrealizedPnl <= (state.settings?.dailyMaxLoss ?? -10_000);

            // 1. Evaluate pending armed trigger orders
            if (!dailyBreached) {
                let openCount = openTrades.length;
                for (const p of pending) {
                    if (openCount >= (state.settings?.maxOpenPositions ?? 10)) break;
                    const q = liveQuotes.get(p.ticker);
                    if (p.source === 'DYNAMIC_LIVE') {
                        if (!confirmDynamic(p.ticker, p.action, p.signalAsOf)) {
                            store.removePendingOrder(p.id);
                            continue;
                        }
                        if (!freshDynamicQuote(q)) continue;
                    }
                    const ltp = q?.last;
                    if (!(ltp > 0)) continue;

                    const triggered = p.action === 'SELL'
                        ? (ltp <= p.entryTrigger && ltp >= p.entryMax)
                        : (ltp >= p.entryTrigger && ltp <= p.entryMax);
                    if (!triggered) continue;

                    const fill = realisticEquityEntryFill(p.action, q, ltp);
                    if (!(fill > 0)) continue;
                    try {
                        const { trade } = store.openEquityTrade({
                            ticker: p.ticker,
                            symbol: p.symbol,
                            name: p.name,
                            action: p.action,
                            qty: p.qty,
                            entryPrice: fill,
                            stopLoss: p.stopLoss,
                            target1: p.target1,
                            target2: p.target2,
                            source: p.source,
                            product: p.source === 'DYNAMIC_LIVE' ? 'INTRADAY' : undefined,
                            forDate: p.forDate,
                            notes: `[AUTO] Trigger ₹${p.entryTrigger} filled @ ₹${fill}`
                        });
                        store.removePendingOrder(p.id);
                        openCount++;
                        notify(`✅ *EQUITY TRADE PLACED*\n━━━━━━━━━━━━━━━━━━━━━\n📌 *${trade.symbol}* (${trade.direction})\n📊 ${trade.action} ${trade.qty} @ ₹${trade.entryPrice}\n🎯 T1: ₹${trade.target1} | T2: ₹${trade.target2}\n🛑 SL: ₹${trade.stopLoss}`);
                    } catch {
                        // Insufficient funds or duplicate; skip cleanly
                    }
                }
            }

            // 2. Monitor open equity trades (Trailing SL at T1, exit at SL / T2)
            for (const trade of store.getState(getLiveLtps()).trades.filter(t => t.status === 'OPEN')) {
                const q = liveQuotes.get(trade.ticker);
                const ltp = q?.last;
                if (!(ltp > 0)) continue;

                const mult = trade.action === 'SELL' ? -1 : 1;
                const unrealPerShare = (ltp - trade.entryPrice) * mult;
                const prevExt = extremes.get(trade.id) || { mfe: 0, mae: 0 };
                prevExt.mfe = Math.max(prevExt.mfe, unrealPerShare * trade.qty);
                prevExt.mae = Math.min(prevExt.mae, unrealPerShare * trade.qty);
                extremes.set(trade.id, prevExt);

                // Move stop-loss to breakeven once Target 1 is hit
                if (trade.target1 && !trade.t1Reached) {
                    const hitT1 = trade.action === 'SELL' ? ltp <= trade.target1 : ltp >= trade.target1;
                    if (hitT1) {
                        store.updateOpenTrade(trade.id, {
                            t1Reached: true,
                            stopLoss: trade.entryPrice
                        });
                        trade.t1Reached = true;
                        trade.stopLoss = trade.entryPrice;
                    }
                }

                let exitReason = null;
                const local = new Date(Date.now() + 330 * 60_000);
                const minsIst = local.getUTCHours() * 60 + local.getUTCMinutes();
                if (trade.product === 'INTRADAY' && minsIst >= 918) { // 15:18 IST square-off for intraday short equity trades
                    exitReason = 'Intraday Square-Off (15:18 IST)';
                }
                if (!exitReason && trade.stopLoss) {
                    const hitSl = trade.action === 'SELL' ? ltp >= trade.stopLoss : ltp <= trade.stopLoss;
                    if (hitSl) exitReason = trade.t1Reached ? 'Breakeven Trail after T1' : 'Hit Stop Loss';
                }
                if (!exitReason && trade.target2) {
                    const hitT2 = trade.action === 'SELL' ? ltp <= trade.target2 : ltp >= trade.target2;
                    if (hitT2) exitReason = 'Hit Target 2';
                }

                if (exitReason) {
                    const exitFill = realisticEquityExitFill(trade.action, q, ltp);
                    if (!(exitFill > 0)) continue;
                    const { trade: closed } = store.closeEquityTrade(trade.id, exitFill, {
                        exitReason,
                        mfe: prevExt.mfe,
                        mae: prevExt.mae
                    });
                    extremes.delete(trade.id);
                    notify(`🏁 *EQUITY TRADE CLOSED*\n━━━━━━━━━━━━━━━━━━━━━\n📌 *${closed.symbol}* (${closed.qty} qty)\n💰 Exit: ₹${closed.exitPrice} (${exitReason})\n📈 Net P&L: ₹${closed.netPnl}`);
                }
            }
        } finally {
            polling = false;
        }
    }

    function start(getTokenFn) {
        tokenFn = getTokenFn || (() => null);
        if (timer) return;
        timer = setInterval(() => { void pollCycle(); }, 5000);
        timer.unref();
    }

    return {
        start,
        stop() { clearInterval(timer); timer = null; },
        pollCycle,
        getLiveLtps,
        refreshQuotesForTickers,
        liveQuotes
    };
}

export const equityAutoTrader = createEquityAutoTrader();
