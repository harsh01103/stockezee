import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { istNow } from './ledgerService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const EQUITY_INITIAL_CAPITAL = 500_000; // ₹5,00,000 initial capital
const DATA_DIR = path.join(__dirname, '..', 'data');
const DEFAULT_LEDGER_FILE = path.join(DATA_DIR, 'equity_paper_ledger.json');

const round2 = n => Math.round(n * 100) / 100;

function defaultLedger() {
    return {
        initialCapital: EQUITY_INITIAL_CAPITAL,
        balance: EQUITY_INITIAL_CAPITAL,
        settings: {
            autoTradePreMarket: true,
            maxOpenPositions: 10,
            maxCapitalPerTrade: 75_000,
            dailyMaxLoss: -10_000
        },
        armedDates: [],
        pendingOrders: [],
        trades: []
    };
}

export function calculateEquityCharges(price, qty, action, product = 'DELIVERY') {
    const turnover = price * qty;
    const isBuy = action === 'BUY';
    const brokerage = Math.min(20, turnover * 0.0003); // ₹20 flat cap (0.03% max)
    const exchangeCharge = turnover * 0.0000297; // NSE Equity Cash 0.00297%
    const sebiCharge = turnover * 0.000001; // ₹10 / crore
    const stt = product === 'INTRADAY'
        ? (!isBuy ? turnover * 0.00025 : 0)
        : turnover * 0.001; // 0.1% Delivery STT on buy & sell
    const stampDuty = isBuy ? turnover * (product === 'INTRADAY' ? 0.00003 : 0.00015) : 0;
    const gst = (brokerage + exchangeCharge + sebiCharge) * 0.18;
    const total = round2(brokerage + exchangeCharge + sebiCharge + stt + stampDuty + gst);
    return {
        brokerage: round2(brokerage),
        exchangeCharge: round2(exchangeCharge),
        sebiCharge: round2(sebiCharge),
        stt: round2(stt),
        stampDuty: round2(stampDuty),
        gst: round2(gst),
        total
    };
}

export function createEquityLedgerStore(ledgerFile = process.env.EQUITY_LEDGER_FILE || DEFAULT_LEDGER_FILE) {
    const dir = path.dirname(ledgerFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(ledgerFile)) {
        fs.writeFileSync(ledgerFile, JSON.stringify(defaultLedger(), null, 2), 'utf8');
    }

    function read() {
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                const raw = fs.readFileSync(ledgerFile, 'utf8');
                if (!raw.trim()) throw new Error('Empty ledger file');
                const parsed = JSON.parse(raw);
                return { ...defaultLedger(), ...parsed, settings: { ...defaultLedger().settings, ...(parsed.settings || {}) } };
            } catch (e) {
                if (attempt === 2) return defaultLedger();
                const end = Date.now() + 40;
                while (Date.now() < end) {}
            }
        }
        return defaultLedger();
    }

    function write(ledger) {
        const tmp = `${ledgerFile}.tmp.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
        fs.writeFileSync(tmp, JSON.stringify(ledger, null, 2), 'utf8');
        fs.renameSync(tmp, ledgerFile);
    }

    function getState(liveLtps = {}) {
        const ledger = read();
        const closed = ledger.trades.filter(t => t.status === 'CLOSED');
        const open = ledger.trades.filter(t => t.status === 'OPEN');

        let realizedPnl = 0;
        let wins = 0;
        let grossWins = 0;
        let grossLosses = 0;
        for (const t of closed) {
            const net = Number(t.netPnl) || 0;
            realizedPnl += net;
            if (net > 0) { wins++; grossWins += net; }
            else if (net < 0) grossLosses += Math.abs(net);
        }

        let investedCapital = 0;
        let openMarketValue = 0;
        let unrealizedPnl = 0;

        const trades = ledger.trades
            .map(t => {
                if (t.status !== 'OPEN') return t;
                const ltp = Number(liveLtps[t.ticker] ?? liveLtps[t.symbol] ?? t.currentLtp ?? t.entryPrice);
                const directionMult = t.action === 'SELL' ? -1 : 1;
                const uPnl = round2((ltp - t.entryPrice) * t.qty * directionMult - (t.entryCharges?.total || 0));
                const blocked = Number(t.capitalBlocked) || round2(t.entryPrice * t.qty);
                investedCapital += blocked;
                openMarketValue += blocked + uPnl;
                unrealizedPnl += uPnl;
                return { ...t, currentLtp: ltp, unrealizedPnl: uPnl };
            })
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

        const totalEquity = round2(ledger.balance + openMarketValue);
        const totalReturnPct = round2(((totalEquity - ledger.initialCapital) / ledger.initialCapital) * 100);
        const winRate = closed.length ? round2((wins / closed.length) * 100) : 0;
        const profitFactor = grossLosses > 0 ? round2(grossWins / grossLosses) : (grossWins > 0 ? 99 : 0);

        return {
            initialCapital: ledger.initialCapital,
            balance: round2(ledger.balance),
            investedCapital: round2(investedCapital),
            totalEquity,
            totalReturnPct,
            realizedPnl: round2(realizedPnl),
            unrealizedPnl: round2(unrealizedPnl),
            winRate,
            profitFactor,
            openCount: open.length,
            closedCount: closed.length,
            settings: ledger.settings,
            armedDates: ledger.armedDates || [],
            pendingOrders: ledger.pendingOrders || [],
            trades
        };
    }

    function openEquityTrade(order) {
        const ledger = read();
        const qty = Math.max(1, Math.floor(Number(order.qty) || 1));
        const entryPrice = Number(order.entryPrice);
        if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
            throw new Error('Invalid entry price');
        }
        const action = order.action === 'SELL' ? 'SELL' : 'BUY';
        const product = order.product === 'INTRADAY' || action === 'SELL' ? 'INTRADAY' : 'DELIVERY';
        const charges = calculateEquityCharges(entryPrice, qty, action, product);
        const notional = round2(entryPrice * qty);
        const marginFactor = action === 'SELL' ? 0.25 : 1.0;
        const capitalBlocked = round2(notional * marginFactor);
        const requiredCash = round2(capitalBlocked + charges.total);

        if (ledger.balance < requiredCash) {
            throw new Error(`Insufficient cash balance (need ₹${requiredCash.toFixed(0)}, available ₹${ledger.balance.toFixed(0)})`);
        }

        const trade = {
            id: `EQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            timestamp: istNow(),
            symbol: String(order.symbol).toUpperCase(),
            ticker: String(order.ticker || `${order.symbol}.NS`).toUpperCase(),
            name: order.name || order.symbol,
            action,
            direction: action === 'SELL' ? 'SHORT' : 'LONG',
            product,
            qty,
            entryPrice: round2(entryPrice),
            stopLoss: Number(order.stopLoss) || null,
            target1: Number(order.target1) || null,
            target2: Number(order.target2) || null,
            t1Reached: false,
            capitalBlocked,
            entryCharges: charges,
            exitCharges: null,
            status: 'OPEN',
            exitPrice: null,
            exitTimestamp: null,
            exitReason: null,
            grossPnl: null,
            netPnl: null,
            source: order.source || 'MANUAL', // PRE_MARKET | DYNAMIC | MANUAL
            forDate: order.forDate || null,
            notes: order.notes || ''
        };

        ledger.balance = round2(ledger.balance - requiredCash);
        ledger.trades.unshift(trade);
        write(ledger);
        return { trade, state: getState() };
    }

    function closeEquityTrade(tradeId, exitPrice, meta = {}) {
        const ledger = read();
        const trade = ledger.trades.find(t => t.id === tradeId);
        if (!trade) throw new Error('Trade not found');
        if (trade.status !== 'OPEN') throw new Error('Trade is already closed');

        const px = Number(exitPrice);
        if (!Number.isFinite(px) || px <= 0) throw new Error('Invalid exit price');

        const exitAction = trade.action === 'BUY' ? 'SELL' : 'BUY';
        const exitCharges = calculateEquityCharges(px, trade.qty, exitAction, trade.product);
        const directionMult = trade.action === 'SELL' ? -1 : 1;
        const grossPnl = round2((px - trade.entryPrice) * trade.qty * directionMult);
        const netPnl = round2(grossPnl - (trade.entryCharges?.total || 0) - exitCharges.total);

        // Cash released: original blocked capital + grossPnl - exitCharges (entryCharges were already deducted at open)
        const cashCredit = round2(trade.capitalBlocked + grossPnl - exitCharges.total);
        ledger.balance = round2(ledger.balance + cashCredit);

        trade.status = 'CLOSED';
        trade.exitPrice = round2(px);
        trade.exitTimestamp = istNow();
        trade.exitReason = meta.exitReason || 'Manual Close';
        trade.exitCharges = exitCharges;
        trade.grossPnl = grossPnl;
        trade.netPnl = netPnl;
        if (meta.mfe !== undefined) trade.mfe = round2(meta.mfe);
        if (meta.mae !== undefined) trade.mae = round2(meta.mae);

        write(ledger);
        return { trade, state: getState() };
    }

    function updateOpenTrade(tradeId, patch) {
        const ledger = read();
        const trade = ledger.trades.find(t => t.id === tradeId && t.status === 'OPEN');
        if (!trade) return null;
        Object.assign(trade, patch);
        write(ledger);
        return trade;
    }

    function armPendingOrder(order) {
        const ledger = read();
        const ticker = String(order.ticker || `${order.symbol}.NS`).toUpperCase();
        const duplicate = ledger.pendingOrders.some(p => p.ticker === ticker && p.forDate === order.forDate)
            || ledger.trades.some(t => t.status === 'OPEN' && t.ticker === ticker);
        if (duplicate) return { added: false, state: getState() };

        const pending = {
            id: `PEND-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            createdAt: istNow(),
            ticker,
            symbol: String(order.symbol).toUpperCase(),
            name: order.name || order.symbol,
            action: order.action === 'SELL' ? 'SELL' : 'BUY',
            direction: order.action === 'SELL' ? 'SHORT' : 'LONG',
            product: order.source === 'DYNAMIC_LIVE' || order.action === 'SELL' ? 'INTRADAY' : 'DELIVERY',
              ...(order.source === 'DYNAMIC_LIVE' && { signalAsOf: order.signalAsOf }),
            qty: Math.max(1, Math.floor(Number(order.qty) || 1)),
            entryTrigger: Number(order.entryTrigger),
            entryMax: Number(order.entryMax || order.entryTrigger * 1.01),
            stopLoss: Number(order.stopLoss),
            target1: Number(order.target1),
            target2: Number(order.target2),
            source: order.source || 'PRE_MARKET',
            forDate: order.forDate || null
        };
        ledger.pendingOrders.push(pending);
        write(ledger);
        return { added: true, pending, state: getState() };
    }

    function removePendingOrder(pendingId) {
        const ledger = read();
        const before = ledger.pendingOrders.length;
        ledger.pendingOrders = ledger.pendingOrders.filter(p => p.id !== pendingId);
        if (ledger.pendingOrders.length !== before) write(ledger);
        return getState();
    }

    function markDateArmed(forDate) {
        const ledger = read();
        if (!ledger.armedDates.includes(forDate)) {
            ledger.armedDates.push(forDate);
            write(ledger);
        }
    }

    function updateSettings(patch) {
        const ledger = read();
        ledger.settings = { ...ledger.settings, ...patch };
        write(ledger);
        return getState();
    }

    function clearPending() {
        const ledger = read();
        ledger.pendingOrders = [];
        write(ledger);
        return getState();
    }

    function resetAccount() {
        const fresh = defaultLedger();
        write(fresh);
        return getState();
    }

    return {
        getState,
        openEquityTrade,
        closeEquityTrade,
        updateOpenTrade,
        armPendingOrder,
        removePendingOrder,
        markDateArmed,
        updateSettings,
        clearPending,
        resetAccount
    };
}

export const equityLedgerStore = createEquityLedgerStore();
