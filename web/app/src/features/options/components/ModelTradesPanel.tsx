import { useState } from "react";
import type { ModelGroup, ModelTrade } from "../types";

const rupees = (v: number, signed = false) =>
  `${signed && v > 0 ? "+" : ""}${v < 0 ? "-" : ""}₹${Math.abs(v).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const tone = (v: number) => (v > 0 ? "text-emerald-400" : v < 0 ? "text-red-400" : "text-white/60");

const LABEL = "text-caption font-semibold text-white/40 uppercase tracking-widest";

function statusChip(status: string) {
  const look: Record<string, string> = {
    OPEN: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    CLOSED: "bg-white/5 text-white/60 border-white/10",
    SKIPPED: "bg-amber-500/10 text-amber-400 border-amber-500/20",
  };
  const text = status === "NEEDS_EXIT_PRICE" || status === "NEEDS_SETTLE_PRICE" ? "NO EXIT PRICE" : status;
  return (
    <div className={`px-2 py-1 rounded text-xs font-bold border whitespace-nowrap ${look[status] ?? "bg-red-500/10 text-red-400 border-red-500/20"}`}>
      {text}
    </div>
  );
}

function Stat({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className={LABEL}>{label}</div>
      <div className="text-sm font-mono font-bold text-white">{children}</div>
    </div>
  );
}

function Row({ trade }: { trade: ModelTrade }) {
  if (trade.strategyKey === "index") return <IndexRow trade={trade} />;
  const closed = trade.status === "CLOSED" && trade.netPnl !== null;
  const when = trade.closedAt ?? trade.openedAt ?? trade.day ?? "";
  return (
    <div className="py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors">
      <div className="flex items-center gap-4 min-w-0">
        {statusChip(trade.status)}
        <div className="min-w-0">
          <div className="text-sm font-bold text-white">
            {trade.description || trade.strategy}
            {trade.underlying && trade.description ? <span className="text-white/40 font-normal"> · {trade.underlying}{trade.expiry ? ` ${trade.expiry}` : ""}</span> : null}
          </div>
          <div className="text-xs text-white/50">
            {trade.strategy}{trade.variant && trade.variant !== "default" ? ` (${trade.variant})` : ""} · {when}
            {trade.status === "SKIPPED" && trade.reason ? ` · ${trade.reason}` : ""}
            {trade.exitBasis && trade.exitBasis !== "quote" ? ` · closed at ${trade.exitBasis}` : ""}
          </div>
        </div>
      </div>

      {trade.status !== "SKIPPED" && (
        <div className="flex flex-wrap items-center gap-4 sm:gap-6 justify-end">
          {trade.lots !== null && (
            <div className="text-right hidden sm:block">
              <div className={LABEL}>Lots</div>
              <div className="text-sm font-mono text-white">{trade.lots}</div>
            </div>
          )}
          <div className="text-right">
            <div className={LABEL}>{closed ? "Entry / Exit" : "Entry"}</div>
            <div className="text-sm font-mono text-white/70">
              {trade.entryPrice !== null ? `₹${trade.entryPrice.toFixed(2)}` : "—"}
              {closed && trade.exitPrice !== null ? ` / ₹${trade.exitPrice.toFixed(2)}` : ""}
            </div>
          </div>
          {trade.maxLoss !== null && (
            <div className="text-right hidden sm:block">
              <div className={LABEL}>Most it can lose</div>
              <div className="text-sm font-mono text-red-400/70">{rupees(-trade.maxLoss)}</div>
            </div>
          )}
          <div className="text-right w-24">
            <div className={LABEL}>Net P&L</div>
            <div className={`text-sm font-bold font-mono ${closed ? tone(trade.netPnl!) : "text-white/40"}`}>
              {closed ? rupees(trade.netPnl!, true) : "—"}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function IndexRow({ trade }: { trade: ModelTrade }) {
  const closed = trade.status === "CLOSED" && trade.netPnl !== null;
  const result = closed ? trade.netPnl : trade.markPnl;
  const inIndex = trade.holding === "INDEX";
  return (
    <div className="py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors">
      <div className="flex items-center gap-4 min-w-0">
        {statusChip(trade.status)}
        <div className="min-w-0">
          <div className="text-sm font-bold text-white">{trade.description}</div>
          <div className="text-xs text-white/50">
            {trade.day}{trade.closedAt ? ` to ${trade.closedAt.slice(0, 10)}` : " to now"}
            {inIndex ? " · NIFTY above its 100-day average" : " · NIFTY below its 100-day average"}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-4 sm:gap-6 justify-end">
        {trade.amount !== null && (
          <div className="text-right hidden sm:block">
            <div className={LABEL}>Amount</div>
            <div className="text-sm font-mono text-white/70">{rupees(trade.amount)}</div>
          </div>
        )}
        <div className="text-right">
          <div className={LABEL}>NIFTY in / out</div>
          <div className="text-sm font-mono text-white/70">
            {trade.entryLevel !== null ? trade.entryLevel.toFixed(0) : "—"}{trade.exitLevel !== null ? ` / ${trade.exitLevel.toFixed(0)}` : ""}
          </div>
        </div>
        <div className="text-right w-28">
          <div className={LABEL}>{closed ? "Net P&L" : "Net P&L so far"}</div>
          <div className={`text-sm font-bold font-mono ${result !== null ? tone(result) : "text-white/40"}`}>
            {result !== null ? rupees(result, true) : "—"}
          </div>
        </div>
      </div>
    </div>
  );
}

const pct = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;

/** Paper trades of one Python model (overnight options or index trend). Read-only; results are after charges. */
export function ModelTradesPanel({ state }: { state: ModelGroup | null }) {
  const [tab, setTab] = useState<"OPEN" | "CLOSED" | "SKIPPED">("CLOSED");

  if (!state) {
    return <div className="py-8 text-center text-sm text-white/40">Loading the model's trades…</div>;
  }

  const { summary, limits } = state;
  const isIndex = state.key === "index";
  const isHigh = state.key === "high";
  const open = state.trades.filter((t) => t.status === "OPEN");
  const skipped = state.trades.filter((t) => t.status === "SKIPPED");
  const done = state.trades.filter((t) => t.status !== "OPEN" && t.status !== "SKIPPED");
  const shown = tab === "OPEN" ? open : tab === "SKIPPED" ? skipped : done;
  const tabClass = (active: boolean) =>
    `text-sm font-bold uppercase tracking-widest px-3 py-1 rounded transition-colors ${active ? "bg-white/10 text-white" : "text-white/40 hover:text-white"}`;
  const empty = {
    OPEN: isIndex ? "Not started yet. The first decision is taken at 15:25 on a trading day." :
      isHigh ? "No open position. Calls are bought at 15:20 while NIFTY is above its 100-day average; the overnight spread opens at 15:24 after an up day." : "No open position. A trade opens at 15:24 on a day the index is above its open.",
    CLOSED: "No closed trades yet.",
    SKIPPED: "No skipped trades.",
  }[tab];

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between py-3 border-b border-white/5 gap-4">
        <div className="flex items-center gap-4 px-4">
          <button onClick={() => setTab("OPEN")} className={tabClass(tab === "OPEN")}>{isIndex ? "Holding" : "Active"} ({open.length})</button>
          <button onClick={() => setTab("CLOSED")} className={tabClass(tab === "CLOSED")}>Ledger ({done.length})</button>
          {!isIndex && <button onClick={() => setTab("SKIPPED")} className={tabClass(tab === "SKIPPED")}>Skipped ({skipped.length})</button>}
        </div>

        <div className="flex flex-wrap items-center gap-6 text-right px-4">
          {summary.accountValue !== null && <Stat label="Account value">{rupees(summary.accountValue)}</Stat>}
          {summary.returnPct !== null && (
            <Stat label="Return after charges">
              <span className={tone(summary.returnPct)}>{pct(summary.returnPct)}</span>
            </Stat>
          )}
          <Stat label="Est. income tax">
            <span className={summary.estTax > 0 ? "text-red-400/80" : "text-white/40"}>{summary.estTax > 0 ? rupees(-summary.estTax) : "₹0"}</span>
          </Stat>
          {summary.returnAfterTaxPct !== null && (
            <Stat label="Return after tax">
              <span className={tone(summary.returnAfterTaxPct)}>{pct(summary.returnAfterTaxPct)}</span>
            </Stat>
          )}
          <Stat label={isIndex ? "Booked P&L" : "Total P&L"}>
            <span className={tone(summary.totalPnl)}>{rupees(summary.totalPnl, true)}</span>
          </Stat>
          {isIndex && state.holding && <Stat label="Holding now">{state.holding === "INDEX" ? "NIFTY 50 ETF" : "Liquid ETF"}</Stat>}
          {isHigh && <Stat label="Trend calls">{state.holding === "CALLS" ? "Held" : <span className="text-white/40">None</span>}</Stat>}
          {!isIndex && (
            <Stat label="Avg / Trade">
              {summary.avgPnl === null ? <span className="text-white/40">—</span> : <span className={tone(summary.avgPnl)}>{rupees(summary.avgPnl, true)}</span>}
            </Stat>
          )}
          <Stat label={isIndex ? "Periods won" : "Won"}>
            {summary.closedTrades ? `${summary.wins} of ${summary.closedTrades}` : <span className="text-white/40">—</span>}
          </Stat>
          {!isIndex && (
            <Stat label="This month" className="hidden sm:block">
              <span className={tone(summary.monthPnl)}>{rupees(summary.monthPnl, true)}</span>
            </Stat>
          )}
          {summary.monthRoomLeft !== null && summary.monthLimit !== null && (
            <Stat label="Month's loss room left" className="hidden md:block">
              <span className={summary.monthRoomLeft < summary.monthLimit / 3 ? "text-amber-400" : "text-white"}>
                {rupees(Math.min(summary.monthRoomLeft, summary.monthLimit))} <span className="text-white/40 font-normal">of {rupees(summary.monthLimit)}</span>
              </span>
            </Stat>
          )}
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 py-2 text-xs text-white/40 border-b border-white/5">
        Paper trades only, written by the engine. No orders are sent to a broker. Each trade's result is after brokerage, STT, stamp duty, exchange fees, GST and spreads; the after-tax return also deducts estimated income tax (OPTIONS/config/tax.yaml).
        {isIndex && summary.capital ? ` Own account of ₹${summary.capital.toLocaleString("en-IN")}${state.startDay ? `, started ${state.startDay}` : ""}; no leverage.` : ""}
        {limits && !isHigh ? ` Sized for ₹${limits.capital.toLocaleString("en-IN")}: at most ${limits.maxLossPerTradePct}% a trade and ${limits.maxLossPerMonthPct}% a month.` : ""}
        {limits && isHigh ? ` Own account of ₹${limits.capital.toLocaleString("en-IN")}: calls cost at most ${limits.maxLossPerTradePct}% of it, which is the most they can lose; no new positions once a month has lost ${limits.maxLossPerMonthPct}%.` : ""}
      </div>

      <div className="max-h-[60vh] overflow-y-auto custom-scrollbar px-4 sm:px-6 lg:px-8">
        <div className="divide-y divide-white/5">
          {shown.length === 0 ? (
            <div className="py-8 text-center text-sm text-white/40">{empty}</div>
          ) : (
            shown.map((t) => <Row key={t.id} trade={t} />)
          )}
        </div>
      </div>
    </div>
  );
}
