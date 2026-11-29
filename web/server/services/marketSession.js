import fs from "node:fs";

export function scheduledMarketOpen(now = Date.now()) {
  try {
    const {start, end} = JSON.parse(fs.readFileSync("/run/stock-options-market-open", "utf8"));
    return start <= now / 1000 && now / 1000 < end;
  } catch {
    return false;
  }
}
