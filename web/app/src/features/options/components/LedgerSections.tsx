import { useEffect, useState } from "react";
import type { LedgerState, ModelLedgerState, OptionChainRow } from "../types";
import { optionsApi } from "../services/optionsApi";
import { ModelTradesPanel } from "./ModelTradesPanel";
import { OptionsPositionsPanel } from "./OptionsPositionsPanel";

type Section = "engine" | "overnight" | "index" | "high";
const SECTIONS: Section[] = ["engine", "overnight", "index", "high"];
const SECTION_KEY = "ledger.section";

function savedSection(): Section {
  try {
    const v = window.localStorage.getItem(SECTION_KEY);
    if (v === "model") return "overnight";                     // name used before the third section existed
    return (SECTIONS as string[]).includes(v ?? "") ? (v as Section) : "engine";
  } catch {
    return "engine";
  }
}

const pct = (v: number | null) => (v === null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);
const tone = (v: number | null) => (v === null ? "text-white/40" : v > 0 ? "text-emerald-400" : v < 0 ? "text-red-400" : "text-white/60");

/** The ledger tab: one section per model, so the models can be compared. Every figure is after charges. */
export function LedgerSections({
  ledgerState,
  rows,
  onClose,
  canTrade = true,
}: {
  ledgerState: LedgerState | null;
  rows: OptionChainRow[];
  onClose: (id: string, exit: number) => void;
  canTrade?: boolean;
}) {
  const [section, setSection] = useState<Section>(savedSection);
  const [models, setModels] = useState<ModelLedgerState | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      optionsApi.getModelLedger()
        .then((data) => { if (active) setModels(data); })
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const choose = (next: Section) => {
    setSection(next);
    try { window.localStorage.setItem(SECTION_KEY, next); } catch { /* storage unavailable: the choice just isn't remembered */ }
  };

  const group = (key: string) => models?.models.find((m) => m.key === key) ?? null;
  const engine = group("engine");
  const overnight = group("overnight");
  const index = group("index");
  const high = group("high");
  const engineClosed = ledgerState?.trades.filter((t) => t.status === "CLOSED").length ?? 0;

  const tabs: { key: Section; name: string; about: string; ret: number | null; count: string }[] = [
    { key: "engine", name: "Signal engine", about: "Momentum and power hour", ret: engine?.summary.returnAfterTaxPct ?? null, count: ledgerState ? `${engineClosed} closed` : "loading" },
    { key: "overnight", name: "Overnight model", about: "Call spread after up days", ret: overnight?.summary.returnAfterTaxPct ?? null,
      count: overnight ? `${overnight.summary.closedTrades} closed` : "loading" },
    { key: "index", name: "Index trend model", about: "NIFTY ETF or liquid ETF", ret: index?.summary.returnAfterTaxPct ?? null,
      count: index ? (index.holding ? `in ${index.holding === "INDEX" ? "NIFTY ETF" : "liquid ETF"}` : "not started") : "loading" },
    { key: "high", name: "High-reward model", about: "Trend calls + overnight spread", ret: high?.summary.returnAfterTaxPct ?? null,
      count: high ? `${high.summary.closedTrades} closed` : "loading" },
  ];
  const tabClass = (active: boolean) =>
    `flex-1 min-w-0 text-left px-4 py-3 border-b-2 transition-colors ${active ? "border-emerald-400 bg-white/[0.04]" : "border-transparent hover:bg-white/[0.02]"}`;

  return (
    <div className="bg-[#0a0c10]/50 border border-white/10 rounded-xl overflow-hidden backdrop-blur-sm">
      <div className="flex border-b border-white/10 overflow-x-auto" role="tablist" aria-label="Ledger sections">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={section === t.key} onClick={() => choose(t.key)} className={tabClass(section === t.key)}>
            <div className="flex items-baseline justify-between gap-3">
              <span className={`text-sm font-bold truncate ${section === t.key ? "text-white" : "text-white/50"}`}>{t.name}</span>
              <span className={`text-sm font-mono font-bold ${tone(t.ret)}`} title="Return on the model's own capital after charges and estimated income tax">{pct(t.ret)}</span>
            </div>
            <div className="text-xs text-white/40 truncate">{t.about} · {t.count}</div>
          </button>
        ))}
      </div>

      {section === "engine" ? (
        ledgerState ? (
          <>
            {engine && (
              <div className="flex flex-wrap gap-x-6 gap-y-1 px-4 sm:px-6 lg:px-8 py-2 text-xs text-white/50 border-b border-white/5">
                <span>Opening balance ₹1,00,000</span>
                <span>Return after charges <b className={tone(engine.summary.returnPct)}>{pct(engine.summary.returnPct)}</b></span>
                <span>Est. income tax <b className="text-white/70">₹{Math.round(engine.summary.estTax).toLocaleString("en-IN")}</b></span>
                <span>Return after tax <b className={tone(engine.summary.returnAfterTaxPct)}>{pct(engine.summary.returnAfterTaxPct)}</b></span>
              </div>
            )}
            <OptionsPositionsPanel ledgerState={ledgerState} rows={rows} onClose={onClose} embedded canTrade={canTrade} />
          </>
        ) : (
          <div className="py-8 text-center text-sm text-white/40">Loading the signal engine's trades…</div>
        )
      ) : (
        <ModelTradesPanel key={section} state={section === "overnight" ? overnight : section === "index" ? index : high} />
      )}
    </div>
  );
}
