import { getLedgerState } from "./ledgerService.js";
import { getModelLedger, STRATEGY_LEDGERS } from "./modelLedger.js";

// Keep signal-engine numbering consistent with /close. Python owns the other ledgers.
export function tradeReport(command, engine = getLedgerState(), models = getModelLedger().models) {
  const groups = new Map([["Signal engine", []]]);
  let openIndex = 0;
  for (const t of engine.trades) {
    const name = t.metadata?.strategyName || "Signal engine";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push({
      status: t.status, instrument: t.contractSymbol, entry: t.entryPrice, pnl: t.netPnl ?? t.pnl,
      closed: t.exitTimestamp, closeIndex: t.status === "OPEN" ? ++openIndex : null
    });
  }
  for (const strategy of STRATEGY_LEDGERS) {
    const model = models.find(m => m.key === strategy.model);
    const label = `${model?.name ?? strategy.model} / ${strategy.name}`;
    groups.set(label, (model?.trades ?? []).filter(t => t.strategyKey === strategy.key).map(t => ({
      status: t.status, instrument: [t.underlying, t.description || t.holding].filter(Boolean).join(" ") || t.id,
      entry: t.entryPrice ?? t.entryLevel, pnl: t.netPnl, closed: t.closedAt ?? t.day
    })));
  }
  return [...groups].map(([name, rows]) => {
    const open = rows.filter(t => t.status === "OPEN");
    const closed = rows.filter(t => t.status === "CLOSED");
    if (command === "/status") return `${name}: ${open.length} open, ${closed.length} closed, realized ₹${closed.reduce((sum,t) => sum + Number(t.pnl || 0), 0).toFixed(2)}`;
    if (command === "/recent") {
      const time = v => typeof v === "number" ? v : Date.parse(v ?? "") || 0;
      const last = closed.sort((a,b) => time(b.closed) - time(a.closed)).slice(0,5);
      return [name, ...last.map(t => `${t.closed ?? ""}  ${t.instrument}  P&L ₹${t.pnl ?? "—"}`), ...(!last.length ? ["No closed trades"] : [])].join("\n");
    }
    return [name, ...open.map(t => `${t.instrument}  Entry ₹${t.entry ?? "—"}${t.closeIndex ? "  /close " + t.closeIndex : "  (strategy-managed)"}`), ...(!open.length ? ["No open positions"] : [])].join("\n");
  });
}

export async function sendReport(sections, send) {
  const lines = sections.join("\n\n").split("\n");
  let page = "";
  for (const line of lines) {
    if (page.length + line.length > 3900) { await send(page); page = ""; }
    page += line.slice(0, 3900) + "\n";
  }
  if (page) await send(page);
}
