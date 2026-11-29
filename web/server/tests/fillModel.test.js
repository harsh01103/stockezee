import test from "node:test";
import assert from "node:assert/strict";
import { entryFill, exitFill, isCarriedOver, legQuote } from "../services/fillModel.js";
import { computeDailyRisk } from "../services/ledgerService.js";

const quote = (ltp, bid, ask) => ({ ltp, bid, ask });

test("a buy pays the ask plus slippage", () => {
  assert.equal(entryFill("BUY", quote(100, 99.5, 100.5)), 100.65);
});

test("an entry needs a live book", () => {
  assert.equal(entryFill("BUY", quote(100, 99.5, 0)), null);
});

test("closing a buy receives the bid less slippage", () => {
  assert.equal(exitFill("BUY", quote(90, 89, 91)), 88.9);
});

test("an exit with an empty book marks down the last price", () => {
  assert.equal(exitFill("BUY", quote(100, 0, 0)), 99);
  assert.equal(exitFill("BUY", quote(0, 0, 0)), null);
});

test("a credit spread sells the short leg and buys the hedge", () => {
  assert.equal(entryFill("SELL", quote(100, 99, 101), quote(40, 39, 41)), 57.85);
  assert.equal(exitFill("SELL", quote(100, 99, 101), quote(40, 39, 41)), 62.2);
});

test("legQuote reads the requested side", () => {
  const row = { callLtp: 1, callBid: 2, callAsk: 3, putLtp: 4, putBid: 5, putAsk: 6 };
  assert.deepEqual(legQuote(row, "PE"), { ltp: 4, bid: 5, ask: 6 });
});

test("only auto-trades from an earlier day count as carried over", () => {
  const today = "2026-11-10";
  assert.equal(isCarriedOver({ entryOrderType: "AUTO", timestamp: "2026-11-09T15:14:00+05:30" }, today), true);
  assert.equal(isCarriedOver({ entryOrderType: "AUTO", timestamp: "2026-11-10T10:00:00+05:30" }, today), false);
  assert.equal(isCarriedOver({ entryOrderType: "MANUAL", timestamp: "2026-11-09T15:14:00+05:30" }, today), false);
});

test("daily risk includes open losses and today's closed trades only", () => {
  const trades = [
    { status: "CLOSED", exitTimestamp: "2026-11-10T10:00:00+05:30", netPnl: -500 },
    { status: "CLOSED", exitTimestamp: "2026-11-09T10:00:00+05:30", netPnl: -9000 },
    { id: "a", status: "OPEN", action: "BUY", entryPrice: 100, qty: 100, entryCharges: { total: 30 } },
    { id: "b", status: "OPEN", action: "BUY", entryPrice: 100, qty: 100 },
  ];
  const risk = computeDailyRisk(trades, { a: 80 }, "2026-11-10", -2500);
  assert.equal(risk.realized, -500);
  assert.equal(risk.unrealized, -2030);
  assert.equal(risk.breached, true);
  assert.equal(risk.unmarkedOpenTrades, 1);
});
