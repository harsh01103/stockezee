import test from "node:test";
import assert from "node:assert/strict";
import { estimateTax, financialYear, normalizeTrade, parseLimits, parseTax, summarize, taxRateFor, DEFAULT_TAX, STRATEGY_LEDGERS } from "../services/modelLedger.js";

const overnight = STRATEGY_LEDGERS[0];
const spread = {
    id: "ON-2026-11-16-NIFTY", day: "2026-11-16", underlying: "NIFTY", expiry: "2026-11-17", status: "CLOSED",
    legs: [{ strike: 25000, type: "CE", sign: 1, entry_price: 226.25 }, { strike: 25300, type: "CE", sign: -1, entry_price: 76.0 }],
    lots: 1, qty: 65, entry_price: 150.25, exit_price: 172.4, max_loss: 9955.17, net_pnl: 1225.08,
    opened_at: "2026-11-16 15:24:30", closed_at: "2026-11-17 09:20:10", exit_basis: "quote", return_on_premium_pct: 12.54,
};

test("a spread is described by its legs", () => {
    const row = normalizeTrade(spread, overnight);
    assert.equal(row.description, "Buy 25000 CE / Sell 25300 CE");
    assert.equal(row.strategy, "Overnight call spread");
    assert.equal(row.netPnl, 1225.08);
    assert.equal(row.maxLoss, 9955.17);
});

test("a skipped trade keeps its reason and has no result", () => {
    const row = normalizeTrade({ id: "ON-2026-11-18-NIFTY-SKIP", day: "2026-11-18", status: "SKIPPED", reason: "month's loss has reached the limit" }, overnight);
    assert.equal(row.status, "SKIPPED");
    assert.equal(row.reason, "month's loss has reached the limit");
    assert.equal(row.netPnl, null);
});

test("a condor shows its credit as the entry price", () => {
    const row = normalizeTrade({ id: "EC-1", status: "OPEN", credit: 9.6, legs: [{ strike: 24150, type: "CE", sign: -1 }, { strike: 24250, type: "CE", sign: 1 }] }, STRATEGY_LEDGERS[1]);
    assert.equal(row.entryPrice, 9.6);
    assert.equal(row.description, "Sell 24150 CE / Buy 24250 CE");
});

test("limits are read from the yaml text", () => {
    const limits = parseLimits("enabled: true\ncapital: 500000                 # rupees\nmax_loss_per_trade_pct: 2.5     # x\nmax_loss_per_month_pct: 3       # y\n");
    assert.deepEqual(limits, { capital: 500000, maxLossPerTradePct: 2.5, maxLossPerMonthPct: 3, enabled: true });
    assert.equal(parseLimits("capital: 500000"), null);
});

test("summary counts closed trades only and tracks the month's room", () => {
    const rows = [
        normalizeTrade(spread, overnight),
        normalizeTrade({ ...spread, id: "b", net_pnl: -2711.05, closed_at: "2026-11-18 09:20:00" }, overnight),
        normalizeTrade({ ...spread, id: "c", net_pnl: 5000, closed_at: "2026-10-20 09:20:00" }, overnight),
        normalizeTrade({ ...spread, id: "d", status: "OPEN", net_pnl: undefined, closed_at: undefined }, overnight),
        normalizeTrade({ id: "e", status: "SKIPPED", day: "2026-11-19", reason: "no room" }, overnight),
    ];
    const s = summarize(rows, { capital: 500000, maxLossPerMonthPct: 3 }, "2026-11");
    assert.equal(s.closedTrades, 3);
    assert.equal(s.openTrades, 1);
    assert.equal(s.skippedTrades, 1);
    assert.equal(s.wins, 2);
    assert.equal(Math.round(s.totalPnl), 3514);
    assert.equal(Math.round(s.monthPnl), -1486);     // October's trade is not this month's
    assert.equal(s.monthLimit, 15000);
    assert.equal(Math.round(s.monthRoomLeft), 13514); // 15,000 less the 1,486 lost so far this month
});


test("an index-trend period is valued with its open mark, after costs", () => {
    const index = STRATEGY_LEDGERS.find((s) => s.key === "index");
    const closed = normalizeTrade({ id: "IT-1", day: "2026-11-13", status: "CLOSED", holding: "INDEX", description: "NIFTY 50 ETF",
        entry_level: 25139.25, exit_level: 24000, amount: 500000, net_pnl: -23050.5, closed_at: "2026-12-01 15:25:00" }, index);
    const open = normalizeTrade({ id: "IT-2", day: "2026-12-01", status: "OPEN", holding: "LIQUID", description: "Liquid ETF",
        amount: 476949.5, mark_pnl: 1200.25 }, index);
    assert.equal(closed.description, "NIFTY 50 ETF");
    assert.equal(closed.entryLevel, 25139.25);
    const s = summarize([closed, open], null, "2026-12", 500000);
    assert.equal(Math.round(s.accountValue), 478150);                 // 5,00,000 - 23,050.50 + 1,200.25
    assert.equal(Math.round(s.returnPct * 100) / 100, -4.37);
    assert.equal(s.monthLimit, null);
});


test("financial years run April to March", () => {
    assert.equal(financialYear("2026-03-31 15:00:00"), "FY2025-26");
    assert.equal(financialYear("2026-04-01 09:20:00"), "FY2026-27");
});

test("tax is charged on each year's net gain at the rate for the kind of trade", () => {
    const fo = STRATEGY_LEDGERS[0];
    const index = STRATEGY_LEDGERS.find((s) => s.key === "index");
    const rows = [
        normalizeTrade({ id: "a", status: "CLOSED", net_pnl: 10000, closed_at: "2026-05-01 09:20:00" }, fo),
        normalizeTrade({ id: "b", status: "CLOSED", net_pnl: -4000, closed_at: "2026-06-01 09:20:00" }, fo),     // same year: offsets
        normalizeTrade({ id: "c", status: "CLOSED", net_pnl: -9000, closed_at: "2027-05-01 09:20:00" }, fo),     // next year: a loss, no tax
        normalizeTrade({ id: "d", status: "CLOSED", holding: "INDEX", day: "2026-05-01", net_pnl: 20000, closed_at: "2026-08-01 15:25:00" }, index),
        normalizeTrade({ id: "e", status: "CLOSED", holding: "LIQUID", day: "2026-08-01", net_pnl: 3000, closed_at: "2026-10-01 15:25:00" }, index),
    ];
    assert.equal(taxRateFor(rows[3], DEFAULT_TAX), 20.8);
    assert.equal(taxRateFor(rows[4], DEFAULT_TAX), 31.2);
    // F&O: 6,000 x 31.2% = 1,872; equity ETF: 20,000 x 20.8% = 4,160; liquid: 3,000 x 31.2% = 936
    assert.equal(Math.round(estimateTax(rows, DEFAULT_TAX)), 1872 + 4160 + 936);
    const s = summarize(rows.slice(0, 2), null, "2026-06", 500000, DEFAULT_TAX);
    assert.equal(Math.round(s.estTax), 1872);
    assert.equal(Math.round(s.netAfterTax), 4128);
});

test("tax rates are read from the yaml text", () => {
    assert.deepEqual(parseTax("fo_business_pct: 20.8   # x\nliquid_fund_pct: 10.4\n"), { ...DEFAULT_TAX, foBusinessPct: 20.8, liquidFundPct: 10.4 });
});
