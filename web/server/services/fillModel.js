// Paper fill model: what a real order would get, instead of the last traded price.
// Buys pay the ask, sells receive the bid, and both give up a little slippage.

export const FILL_MODEL_VERSION = "bid_ask_v1";
export const SLIPPAGE_PCT = 0.001; // 0.1% of price
export const TICK_SIZE = 0.05;
export const NO_QUOTE_HAIRCUT_PCT = 0.01; // exits only, used when the book side is empty

const FLOAT_TOLERANCE = 1e-9;
const toTickPrice = (ticks) => Number((ticks * TICK_SIZE).toFixed(2));
const roundToTick = (price) => toTickPrice(Math.round(price / TICK_SIZE));
// Buys round up and sells round down, so rounding never improves the fill.
const roundUpToTick = (price) => toTickPrice(Math.ceil(price / TICK_SIZE - FLOAT_TOLERANCE));
const roundDownToTick = (price) => toTickPrice(Math.floor(price / TICK_SIZE + FLOAT_TOLERANCE));
const slippage = (price) => Math.max(TICK_SIZE, price * SLIPPAGE_PCT);

export function legQuote(chainRow, side) {
  if (!chainRow) return { ltp: 0, bid: 0, ask: 0 };
  return side === "CE"
    ? { ltp: chainRow.callLtp, bid: chainRow.callBid, ask: chainRow.callAsk }
    : { ltp: chainRow.putLtp, bid: chainRow.putBid, ask: chainRow.putAsk };
}

function buyPrice(quote) {
  return quote.ask > 0 ? roundUpToTick(quote.ask + slippage(quote.ask)) : null;
}

function sellPrice(quote) {
  return quote.bid > 0 ? Math.max(TICK_SIZE, roundDownToTick(quote.bid - slippage(quote.bid))) : null;
}

function buyPriceForExit(quote) {
  return buyPrice(quote) ?? (quote.ltp > 0 ? roundUpToTick(quote.ltp * (1 + NO_QUOTE_HAIRCUT_PCT)) : null);
}

function sellPriceForExit(quote) {
  return sellPrice(quote) ?? (quote.ltp > 0 ? roundDownToTick(quote.ltp * (1 - NO_QUOTE_HAIRCUT_PCT)) : null);
}

// Returns null when the book cannot support an entry, so no trade is opened.
export function entryFill(action, quote, hedgeQuote = null) {
  if (action !== "SELL") return buyPrice(quote);
  const short = sellPrice(quote);
  if (short === null || !hedgeQuote) return short;
  const long = buyPrice(hedgeQuote);
  return long === null ? null : roundToTick(short - long);
}

// Exits must still produce a price when one side of the book is empty, so they fall back to a marked-down LTP.
export function exitFill(action, quote, hedgeQuote = null) {
  if (action !== "SELL") return sellPriceForExit(quote);
  const short = buyPriceForExit(quote);
  if (short === null || !hedgeQuote) return short;
  const long = sellPriceForExit(hedgeQuote);
  return long === null ? null : roundToTick(short - long);
}

export function isAutoTrade(trade) {
  return trade.entryOrderType === "AUTO" || Boolean(trade.notes && trade.notes.includes("[AUTO-TRADE]"));
}

// Auto-trades are intraday, so one still open from an earlier date means the system was down.
export function isCarriedOver(trade, istToday) {
  return isAutoTrade(trade) && String(trade.timestamp).slice(0, 10) < istToday;
}
