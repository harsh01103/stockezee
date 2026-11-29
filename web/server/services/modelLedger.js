// Read-only view of the paper strategies' ledgers written by the Python engine
// (OPTIONS/reports/*_ledger.json). The original signal engine's trades live in ledgerService.js.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { getLedgerState } from "./ledgerService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OPTIONS_ROOT = process.env.OPTIONS_DIR || path.resolve(__dirname, "../../../OPTIONS");

export const STRATEGY_LEDGERS = [
    { key: "overnight", name: "Overnight call spread", file: "reports/overnight_up_ledger.json", model: "overnight" },
    { key: "condor", name: "Expiry-day condor", file: "reports/expiry_condor_ledger.json", model: "overnight" },
    { key: "gap", name: "Opening-gap follow", file: "reports/gap_follow_ledger.json", model: "overnight" },
    { key: "index", name: "Index trend", file: "reports/index_trend_ledger.json", model: "index" },
    { key: "trendcalls", name: "Trend calls", file: "reports/high_reward_calls_ledger.json", model: "high" },
    { key: "hrovernight", name: "Overnight call spread", file: "reports/high_reward_overnight_ledger.json", model: "high" },
];

/** The dashboard's sections. The options strategies share one account and its loss limits. */
export const MODELS = [
    { key: "overnight", name: "Overnight model", about: "Call spread after up days" },
    { key: "index", name: "Index trend model", about: "NIFTY ETF above its 100-day average, liquid ETF below" },
    { key: "high", name: "High-reward model", about: "Trend calls plus the overnight spread" },
];

/** Signal engine paper account's opening balance (ledgerService.js). */
export const ENGINE_START = 100000;

export const DEFAULT_TAX = { foBusinessPct: 31.2, equityShortTermPct: 20.8, equityLongTermPct: 13.0, liquidFundPct: 31.2 };

/** Indian financial year (April to March) of a "YYYY-MM-DD..." date, e.g. "FY2026-27". */
export function financialYear(when) {
    const y = Number(String(when).slice(0, 4));
    const m = Number(String(when).slice(5, 7));
    if (!y || !m) return null;
    const start = m >= 4 ? y : y - 1;
    return `FY${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** Which tax rate applies to a closed trade. F&O is business income; ETFs follow capital-gains rules. */
export function taxRateFor(trade, tax) {
    if (trade.strategyKey !== "index") return tax.foBusinessPct;
    if (trade.holding === "LIQUID") return tax.liquidFundPct;
    const days = trade.day && trade.closedAt ? (new Date(trade.closedAt.slice(0, 10)) - new Date(trade.day)) / 86400000 : 0;
    return days > 365 ? tax.equityLongTermPct : tax.equityShortTermPct;
}

/**
 * Estimated income tax on closed trades: within each financial year and each rate, gains and losses
 * are netted, and a net gain is taxed. Losses are not carried forward here.
 */
export function estimateTax(trades, tax = DEFAULT_TAX) {
    const buckets = new Map();
    for (const t of trades) {
        if (t.status !== "CLOSED" || t.netPnl === null) continue;
        const fy = financialYear(t.closedAt ?? t.day);
        const rate = taxRateFor(t, tax);
        const key = `${fy}|${rate}`;
        buckets.set(key, (buckets.get(key) ?? 0) + t.netPnl);
    }
    let total = 0;
    for (const [key, net] of buckets) total += Math.max(0, net) * Number(key.split("|")[1]) / 100;
    return total;
}

export function parseTax(text) {
    const pick = (key, fallback) => {
        const m = text.match(new RegExp(`^${key}:\\s*([0-9.]+)`, "m"));
        return m ? Number(m[1]) : fallback;
    };
    return {
        foBusinessPct: pick("fo_business_pct", DEFAULT_TAX.foBusinessPct),
        equityShortTermPct: pick("equity_short_term_pct", DEFAULT_TAX.equityShortTermPct),
        equityLongTermPct: pick("equity_long_term_pct", DEFAULT_TAX.equityLongTermPct),
        liquidFundPct: pick("liquid_fund_pct", DEFAULT_TAX.liquidFundPct),
    };
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function describe(trade) {
    if (trade.description) return trade.description;
    const legs = Array.isArray(trade.legs) && trade.legs.length ? trade.legs : null;
    if (legs) {
        return legs
            .map((leg) => `${leg.sign > 0 ? "Buy" : "Sell"} ${leg.strike} ${leg.type}`)
            .join(" / ");
    }
    if (trade.strike && trade.type) return `Buy ${trade.strike} ${trade.type}`;
    return "";
}

/** One row for the dashboard from one ledger trade, whatever strategy wrote it. */
export function normalizeTrade(trade, strategy) {
    return {
        id: String(trade.id ?? `${strategy.key}-${trade.day}`),
        strategy: strategy.name,
        strategyKey: strategy.key,
        variant: trade.variant ?? null,
        day: trade.day ?? null,
        underlying: trade.underlying ?? null,
        expiry: trade.expiry ?? null,
        status: trade.status ?? "UNKNOWN",
        description: describe(trade),
        lots: num(trade.lots),
        qty: num(trade.qty),
        entryPrice: num(trade.entry_price ?? trade.credit),
        exitPrice: num(trade.exit_price ?? trade.settle_price),
        entryLevel: num(trade.entry_level),
        exitLevel: num(trade.exit_level),
        maxLoss: num(trade.max_loss),
        netPnl: num(trade.net_pnl),
        markPnl: num(trade.mark_pnl),
        amount: num(trade.amount),
        holding: trade.holding ?? null,
        returnOnPremiumPct: num(trade.return_on_premium_pct),
        openedAt: trade.opened_at ?? null,
        closedAt: trade.closed_at ?? null,
        exitReason: trade.exit_reason ?? null,
        exitBasis: trade.exit_basis ?? null,
        reason: trade.reason ?? null,
        dayGainPct: num(trade.day_gain_pct),
    };
}

/** Totals over closed trades, and what is left of the month's loss limit. Results are after charges; tax is estimated on top. */
export function summarize(trades, limits, month, capital = limits?.capital ?? null, tax = DEFAULT_TAX) {
    const closed = trades.filter((t) => t.status === "CLOSED" && t.netPnl !== null);
    const totalPnl = closed.reduce((s, t) => s + t.netPnl, 0);
    const wins = closed.filter((t) => t.netPnl > 0).length;
    const monthPnl = closed
        .filter((t) => String(t.closedAt ?? t.day ?? "").slice(0, 7) === month)
        .reduce((s, t) => s + t.netPnl, 0);
    const monthLimit = limits ? (limits.capital * limits.maxLossPerMonthPct) / 100 : null;
    const openMark = trades.filter((t) => t.status === "OPEN" && t.markPnl !== null).reduce((s, t) => s + t.markPnl, 0);
    const accountValue = capital === null ? null : capital + totalPnl + openMark;
    const estTax = estimateTax(trades, tax);
    return {
        capital,
        accountValue,
        returnPct: capital ? ((accountValue - capital) / capital) * 100 : null,
        estTax,
        netAfterTax: totalPnl + openMark - estTax,
        returnAfterTaxPct: capital ? ((totalPnl + openMark - estTax) / capital) * 100 : null,
        closedTrades: closed.length,
        openTrades: trades.filter((t) => t.status === "OPEN").length,
        skippedTrades: trades.filter((t) => t.status === "SKIPPED").length,
        wins,
        winRate: closed.length ? wins / closed.length : null,
        totalPnl,
        avgPnl: closed.length ? totalPnl / closed.length : null,
        monthPnl,
        monthLimit,
        monthRoomLeft: monthLimit === null ? null : Math.max(0, monthLimit + monthPnl), // as strategies/risk.py: gains add room
    };
}

/** The three numbers the dashboard needs from OPTIONS/config/risk_limits.yaml. */
export function parseLimits(text) {
    const pick = (key) => {
        const m = text.match(new RegExp(`^${key}:\\s*([0-9.]+)`, "m"));
        return m ? Number(m[1]) : null;
    };
    const capital = pick("capital");
    const perTrade = pick("max_loss_per_trade_pct");
    const perMonth = pick("max_loss_per_month_pct");
    if (capital === null || perTrade === null || perMonth === null) return null;
    return { capital, maxLossPerTradePct: perTrade, maxLossPerMonthPct: perMonth, enabled: /^enabled:\s*true/m.test(text) };
}

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
        return null; // not written yet, or being replaced this instant
    }
}

function readNumber(file, key) {
    try {
        const m = fs.readFileSync(file, "utf8").match(new RegExp(`^${key}:\\s*([0-9.]+)`, "m"));
        return m ? Number(m[1]) : null;
    } catch {
        return null;
    }
}

function readCapital(file) {
    try {
        const m = fs.readFileSync(file, "utf8").match(/^capital:\s*([0-9.]+)/m);
        return m ? Number(m[1]) : null;
    } catch {
        return null;
    }
}

/** The signal engine's own trades (web ledger), in the same shape, so tax and returns are worked out the same way. */
function engineGroup(month, tax) {
    let state = null;
    try {
        state = getLedgerState();
    } catch {
        state = null;
    }
    // Engine timestamps may be epoch milliseconds or ISO text; shown in Indian time so financial years split correctly.
    const ist = (v) => {
        const ms = typeof v === "number" ? v : Date.parse(v);
        return Number.isFinite(ms) ? new Date(ms + 5.5 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ") : null;
    };
    const trades = (state?.trades ?? []).map((t) => ({
        id: String(t.id), strategyKey: "engine", status: t.status, day: ist(t.timestamp)?.slice(0, 10) ?? null,
        closedAt: ist(t.exitTimestamp),
        netPnl: num(t.netPnl ?? t.pnl), markPnl: null, holding: null,
    }));
    const summary = summarize(trades, null, month, ENGINE_START, tax);
    return { key: "engine", name: "Signal engine", about: "Momentum and power hour", trades: [], summary, limits: null, startDay: null, holding: null };
}

export function getModelLedger(now = new Date()) {
    let tax = DEFAULT_TAX;
    try {
        tax = parseTax(fs.readFileSync(path.join(OPTIONS_ROOT, "config/tax.yaml"), "utf8"));
    } catch {
        tax = DEFAULT_TAX;
    }
    let limits = null;
    try {
        limits = parseLimits(fs.readFileSync(path.join(OPTIONS_ROOT, "config/risk_limits.yaml"), "utf8"));
    } catch {
        limits = null;
    }
    // Indian time, so the month matches the engine's
    const month = new Date(now.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 7);
    const byModel = Object.fromEntries(MODELS.map((m) => [m.key, []]));
    let indexAccount = null;
    let holdingCalls = null;
    for (const strategy of STRATEGY_LEDGERS) {
        const ledger = readJson(path.join(OPTIONS_ROOT, strategy.file));
        if (strategy.key === "index") indexAccount = ledger?.account ?? null;
        if (strategy.key === "trendcalls") holdingCalls = (ledger?.trades ?? []).some((t) => t.status === "OPEN");
        for (const t of ledger?.trades ?? []) byModel[strategy.model].push(normalizeTrade(t, strategy));
    }
    const models = MODELS.map((m) => {
        const trades = byModel[m.key].sort((a, b) => String(b.openedAt ?? b.day ?? "").localeCompare(String(a.openedAt ?? a.day ?? "")));
        if (m.key === "index") {
            const capital = indexAccount?.capital ?? readCapital(path.join(OPTIONS_ROOT, "config/index_trend.yaml"));
            const summary = summarize(trades, null, month, capital, tax);
            return { ...m, trades, summary, limits: null, startDay: indexAccount?.start_day ?? null, holding: indexAccount?.holding ?? null };
        }
        if (m.key === "high") {
            const capital = readCapital(path.join(OPTIONS_ROOT, "config/high_reward.yaml"));
            const monthStop = readNumber(path.join(OPTIONS_ROOT, "config/high_reward.yaml"), "month_stop_pct");
            const own = capital && monthStop ? { capital, maxLossPerTradePct: readNumber(path.join(OPTIONS_ROOT, "config/high_reward.yaml"), "risk_per_position_pct"), maxLossPerMonthPct: monthStop, enabled: true } : null;
            return { ...m, trades, summary: summarize(trades, own, month, capital, tax), limits: own, startDay: null, holding: holdingCalls ? "CALLS" : null };
        }
        return { ...m, trades, summary: summarize(trades, limits, month, limits?.capital ?? null, tax), limits, startDay: null, holding: null };
    });
    return { models: [engineGroup(month, tax), ...models], tax, month, generatedAt: now.toISOString() };
}
