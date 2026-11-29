import { tradeReport, sendReport } from "./telegramTrades.js";
import axios from "axios";
import { parseTelegramSignal } from "./signalParser.js";
import { queueSignal, getPendingSignals, clearPendingSignals, getActiveTradeLtps } from "./autoTrader.js";
import { getLedgerState, closeTrade } from "./ledgerService.js";
import { scheduledMarketOpen } from "./marketSession.js";
import { equityLedgerStore } from "./equityLedgerService.js";
import { equityAutoTrader } from "./equityAutoTrader.js";
import { preMarketScheduler, readPreMarketReport, listPreMarketDates } from "./compute/preMarketPicks.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OPTIONS_ROOT = process.env.OPTIONS_DIR || path.resolve(__dirname, "../../../OPTIONS");

let isPolling = false;
let lastUpdateId = 0;
let knownChatId = null;
let heartbeatInterval = null;

export function isMarketActionAllowed(now = Date.now()) {
  return !process.env.MARKET_WORKERS_MANAGED || scheduledMarketOpen(now);
}

function isActionMessage(text) {
  const cmd = text.split(/\s+/)[0];
  if (["/flatten", "/clear", "/pause", "/resume", "/maxloss", "/block", "/lockprofit", "/force_cas", "/trail", "/flip", "/close"].includes(cmd)) {
    return true;
  }
  return text === "/kill confirm" || text.includes("TRADE SIGNAL") || text.includes("LIMIT ORDER");
}

export function startTelegramPoller() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  knownChatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !/^[1-9]\d*$/.test(knownChatId ?? "")) {
    console.warn("[TelegramPoller] Missing bot token or private owner chat ID, skipping Telegram polling.");
    return;
  }
  
  // Make sure we only start once
  if (isPolling) return;
  isPolling = true;

  console.log(`[TelegramPoller] Starting Telegram listener for bot token...`);
  
  // Register bot commands menu
  axios.post(`https://api.telegram.org/bot${token}/setMyCommands`, {
    commands: [
      { command: 'help', description: 'Show all bot commands' },
      { command: 'status', description: 'Show system summary and P&L' },
      { command: 'equity', description: 'Show ₹5L equity paper portfolio' },
      { command: 'premarket', description: 'Show today pre-market Top 10 picks' },
      { command: 'active', description: 'Show open positions' },
      { command: 'queued', description: 'Show queued/pending signals' },
      { command: 'recent', description: 'Show 5 most recent trades' },
      { command: 'close', description: 'Close a specific trade by number' },
      { command: 'flatten', description: 'Close all open trades instantly' },
      { command: 'clear', description: 'Clear all queued signals' },
      { command: 'ping', description: 'Check if bot is alive' },
      { command: 'killview', description: 'Review paper positions and close commands' },
      { command: 'kill', description: 'Review the paper engine emergency stop' },
      { command: 'pause', description: 'Halt new entries (trailing stops run)' },
      { command: 'resume', description: 'Resume taking new entries' },
      { command: 'engine', description: 'View live macro regime & telemetry' },
      { command: 'ideas', description: 'View latest engine ideas & rejection reasons' },
      { command: 'maxloss', description: 'Update daily max loss (e.g., /maxloss -1000)' },
      { command: 'lockprofit', description: 'Lock in current profit minus buffer' },
      { command: 'block', description: 'Block a symbol (e.g., /block NIFTY)' },
      { command: 'trail', description: 'Tighten stop on trade (e.g., /trail 1 tight)' },
      { command: 'flip', description: 'Reverse an active trade instantly' },
      { command: 'force_cas', description: 'Force Closing Auction Session now' }
    ]
  }).catch(err => console.error("[TelegramPoller] Failed to set bot menu:", err.message));

  pollTelegram(token);
  startHeartbeatMonitor(token);
}

async function pollTelegram(token) {
  let hadError = false;
  try {
    const url = `https://api.telegram.org/bot${token}/getUpdates?offset=${lastUpdateId + 1}&timeout=30`;
    const response = await axios.get(url, { timeout: 35000 });
    
    if (response.data && response.data.ok) {
      const updates = response.data.result;
      
      for (const update of updates) {
        lastUpdateId = Math.max(lastUpdateId, update.update_id);
        
        const message = update.message;
        if (message?.chat?.type !== "private" || String(message.chat.id) !== knownChatId || String(message.from?.id) !== knownChatId) continue;
        if (Date.now() / 1000 - message.date > 120) continue;
        if (message && message.text) {
          const text = message.text.trim();

          if (isActionMessage(text) && !isMarketActionAllowed()) {
            try {
              await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
                chat_id: message.chat.id,
                text: "⏸️ *Market Closed*\n\nTrade and engine actions are disabled outside NSE market hours and on NSE holidays. Read-only commands like /status, /active, /recent, /ideas, and /ping remain available 24/7.",
                parse_mode: "Markdown"
              });
            } catch (e) {}
            continue;
          }

          // ── HELP COMMAND ──
          if (text === "/start" || text === "/help") {
             const helpText = `👋 *Stock Auto-Trader Bot*\n\n*General:*\n/status - Show summary and P&L\n/active - Show open positions\n/queued - Pending signals\n/recent - 5 most recent trades\n/ping - Health check\n\n*Trade Control:*\n/close <num> - Close specific trade\n/flip <num> - Reverse trade\n/trail <num> tight - Tighten stop\n/flatten - Close ALL active & clear queue\n/clear - Clear queued\n\n*Algo Control:*\n/pause & /resume - Halt/Resume entries\n/engine - Live telemetry\n/ideas - Engine thoughts & rejections\n/maxloss <amount> - Set daily max loss\n/lockprofit - Lock current profit as floor\n/block <symbol> - Prevent symbol trading\n/force_cas - Force Closing Auction check\n\n*Emergency:*\n/killview - Review positions and emergency controls`;
             try {
                await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: helpText, parse_mode: 'Markdown' });
             } catch(e) {}
          }
          
          else if (text === "/equity") {
            const eq = equityLedgerStore.getState(equityAutoTrader.getLiveLtps());
            const openRows = eq.trades.filter(t => t.status === "OPEN").slice(0, 10)
              .map(t => `${t.symbol} ${t.action} ${t.qty} @ ₹${t.entryPrice} | LTP ₹${t.currentLtp} | U-P&L ₹${t.unrealizedPnl}`);
            const msg = [
              `💼 *Equity Paper Portfolio (₹5,00,000 Model)*`,
              `Total Equity: ₹${eq.totalEquity.toLocaleString("en-IN")} (${eq.totalReturnPct >= 0 ? "+" : ""}${eq.totalReturnPct}%)`,
              `Cash: ₹${eq.balance.toLocaleString("en-IN")} | Invested: ₹${eq.investedCapital.toLocaleString("en-IN")}`,
              `Realized: ₹${eq.realizedPnl} | Unrealized: ₹${eq.unrealizedPnl}`,
              `Open: ${eq.openCount} | Closed: ${eq.closedCount} | Armed: ${eq.pendingOrders.length}`,
              ...(openRows.length ? ["", "*Open Positions:*", ...openRows] : [])
            ].join("\n");
            await sendReport([msg], body => axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: knownChatId, text: body }));
          }

          else if (text === "/premarket") {
            let report = preMarketScheduler.status().report;
            if (!report) {
              const dates = await listPreMarketDates();
              if (dates.length) report = await readPreMarketReport(dates[0]);
            }
            if (!report || !report.picks?.length) {
              try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: "⏳ Pre-Market Top 10 report has not been generated yet." }); } catch (e) {}
            } else {
              const lines = report.picks.map(p => `${p.rank}. ${p.symbol} (${p.action}) · Score ${p.compositeScore} | Entry ₹${p.entryTrigger} | SL ₹${p.stopLoss} | T1 ₹${p.target1} | Qty ${p.suggestedQty}`);
              const body = `🌅 *Pre-Market Top 10 (${report.forDate})*\n` + lines.join("\n");
              await sendReport([body], chunk => axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: knownChatId, text: chunk }));
            }
          }

          else if (["/status", "/summary", "/active", "/positions", "/recent", "/killview", "/kill", "/panic"].includes(text)) {
            const cmd = text === "/summary" ? "/status" : text;
            const sections = tradeReport(cmd);
            if (cmd === "/status") sections.unshift("Paper trading status · queued signals: " + getPendingSignals().length);
            if (["/killview", "/kill", "/panic"].includes(cmd)) {
              sections.unshift("Emergency view · paper trading. /close N closes a numbered signal-engine position. /kill confirm halts the runner and attempts to close signal-engine positions. Strategy-managed holdings stay in their ledgers.");
            }
            await sendReport(sections, body => axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {chat_id: knownChatId, text: body}));
          }

          // ── FLATTEN COMMAND ──
          else if (text === "/flatten") {
             const ledger = getLedgerState();
             const openTrades = ledger.trades.filter(t => t.status === "OPEN");
             const ltps = getActiveTradeLtps();
             let count = 0;
             for (const trade of openTrades) {
                 const exitPrc = ltps[trade.id] || trade.entryPrice;
                 closeTrade(trade.id, exitPrc, { exitReason: "Manual Flatten" });
                 count++;
             }
             const cleared = clearPendingSignals();
             const resText = `🧹 *Flatten Complete*\n\nClosed ${count} active positions.\nCleared ${cleared} queued signals.`;
             try {
                await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: resText, parse_mode: 'Markdown' });
             } catch(e) {}
          }

          // ── CLEAR COMMAND ──
          else if (text === "/clear") {
             const cleared = clearPendingSignals();
             const resText = `🗑️ *Queue Cleared*\n\nCleared ${cleared} queued signals.`;
             try {
                await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: resText, parse_mode: 'Markdown' });
             } catch(e) {}
          }

          // ── QUEUED COMMAND ──
          else if (text === "/queued") {
             const pending = getPendingSignals();
             let resText = `⏳ *Queued Signals (${pending.length})*\n\n`;
             if (pending.length === 0) {
                 resText += "No queued signals at the moment.";
             } else {
                 pending.forEach((s, i) => {
                     resText += `${i+1}. *${s.contractSymbol}*\n   Max Entry: ₹${s.maxEntry} | Target: ₹${s.target1} | SL: ₹${s.stopLoss}\n\n`;
                 });
             }
             try {
                await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: resText, parse_mode: 'Markdown' });
             } catch(e) {}
          }

          // ── PING COMMAND ──
          else if (text === "/ping") {
             let runnerStatus = "🔴 Down";
             let recorderStatus = "🔴 Down";
             let reason = "";
             let runnerOk = false;
             let recorderOk = false;
             const now = Date.now() / 1000;

             const defaultOptionsDir = path.resolve(__dirname, "../../../OPTIONS");
             const runnerHbPath = path.join(process.env.OPTIONS_DIR || defaultOptionsDir, "reports", "heartbeat.txt");
             const recHbPath = path.join(process.env.OPTIONS_DIR || defaultOptionsDir, "runtime", "heartbeat.json");

             // Check Runner
             try {
                if (fs.existsSync(runnerHbPath)) {
                   const runnerTs = parseFloat(fs.readFileSync(runnerHbPath, "utf-8"));
                   if (now - runnerTs < 15) {
                      runnerStatus = "🟢 Up";
                      runnerOk = true;
                   } else {
                      runnerStatus = "🟡 Stale";
                      reason += "Runner heartbeat is older than 15s (it might be stuck/dead).\n";
                   }
                } else {
                   reason += "Runner heartbeat file missing (runner.py is not running).\n";
                }
             } catch(e) { reason += "Error reading Runner heartbeat.\n"; }

             // Check Recorder
             try {
                if (fs.existsSync(recHbPath)) {
                   const recHb = JSON.parse(fs.readFileSync(recHbPath, "utf-8"));
                   if (now - recHb.last_tick < 15) {
                      recorderStatus = "🟢 Up";
                      recorderOk = true;
                   } else {
                      recorderStatus = "🟡 Stale";
                      reason += "Recorder heartbeat is older than 15s (it might be disconnected).\n";
                   }
                } else {
                   reason += "Recorder heartbeat file missing (recorder.py is not running).\n";
                }
             } catch(e) { reason += "Error reading Recorder heartbeat.\n"; }

             let resText = `🏓 *Pong!*\n\n*Runner (Python Engine):* ${runnerStatus}\n*Recorder (Market Data):* ${recorderStatus}\n`;
             if (!runnerOk || !recorderOk) {
                 resText += `\n⚠️ *Issues Detected:*\n${reason}`;
             } else {
                 resText += `\n✅ Both systems are running perfectly!`;
             }

             try {
                await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: resText, parse_mode: 'Markdown' });
             } catch(e) {}
          }

          // ── ALGO CONTROL COMMANDS ──
          else if (text === "/pause") {
             const pausePath = path.join(OPTIONS_ROOT, "config/pause.flag");
             fs.writeFileSync(pausePath, "true");
             try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: "⏸️ *Engine Paused*\n\nNew trades will NOT be taken. Trailing stops remain active.", parse_mode: 'Markdown' }); } catch(e) {}
          }
          else if (text === "/resume") {
             const pausePath = path.join(OPTIONS_ROOT, "config/pause.flag");
             if (fs.existsSync(pausePath)) fs.unlinkSync(pausePath);
             try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: "▶️ *Engine Resumed*\n\nSignal generation is active.", parse_mode: 'Markdown' }); } catch(e) {}
          }
          else if (text === "/engine") {
             const telePath = path.join(OPTIONS_ROOT, "config/telemetry.json");
             if (fs.existsSync(telePath)) {
                try {
                    const tele = JSON.parse(fs.readFileSync(telePath, "utf-8"));
                    let resText = `🧠 *Engine Snapshot (${tele.timestamp})*\n\n`;
                    resText += `*NIFTY*: ${tele.NIFTY.regime} (OI: ${tele.NIFTY.oi_net}%)\n`;
                    resText += `*BANKNIFTY*: ${tele.BANKNIFTY.regime} (OI: ${tele.BANKNIFTY.oi_net}%)\n\n`;
                    resText += `*Active Engines*: ${tele.active_engines}\n\n`;
                    resText += `*Nifty ATM*: ${tele.NIFTY.atm_strike} (CE: ₹${tele.NIFTY.ce_prem} / PE: ₹${tele.NIFTY.pe_prem})\n`;
                    resText += `*Bank ATM*: ${tele.BANKNIFTY.atm_strike} (CE: ₹${tele.BANKNIFTY.ce_prem} / PE: ₹${tele.BANKNIFTY.pe_prem})`;
                    await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: resText, parse_mode: 'Markdown' });
                } catch(e) {
                    await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: "❌ Error reading telemetry." });
                }
             } else {
                try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: "❌ Telemetry file not found. Is runner.py running?" }); } catch(e) {}
             }
          }
          else if (text === "/ideas") {
             const ideasPath = path.join(OPTIONS_ROOT, "reports/all_generated_ideas.jsonl");
             if (fs.existsSync(ideasPath)) {
                try {
                   const lines = fs.readFileSync(ideasPath, "utf-8").trim().split("\n");
                   const recent = lines.slice(-5).reverse(); // Last 5 ideas, newest first
                   let resText = `🧠 *Engine Idea Stream (Last 5)*\n\n`;
                   
                   for (const line of recent) {
                       if (!line) continue;
                       const idea = JSON.parse(line);
                       const status = idea.is_executable ? "✅ *APPROVED*" : "❌ *REJECTED*";
                       resText += `${status}\n`;
                       resText += `*${idea.underlying}* ${idea.strike} ${idea.option_type}\n`;
                       resText += `Time: ${idea.timestamp}\n`;
                       resText += `Confidence: ${(idea.confidence * 100).toFixed(1)}%\n`;
                       if (!idea.is_executable) {
                           resText += `Reason: \`${idea.rejection_reason}\`\n`;
                       }
                       resText += `\n`;
                   }
                   
                   await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: resText, parse_mode: 'Markdown' });
                } catch(e) {
                   try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: "❌ Failed to read ideas stream." }); } catch(err) {}
                }
             } else {
                try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: "❌ Idea stream not found. Engine hasn't generated any ideas yet." }); } catch(e) {}
             }
          }
          else if (text.startsWith("/maxloss")) {
             const amt = parseInt(text.split(" ")[1], 10);
             if (!isNaN(amt)) {
                 const lossPath = path.join(OPTIONS_ROOT, "config/maxloss.json");
                 fs.writeFileSync(lossPath, JSON.stringify({ amount: amt }));
                 try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: `📉 *Max Loss Updated*\n\nDaily limit is now set to ₹${amt}`, parse_mode: 'Markdown' }); } catch(e) {}
             }
          }
          else if (text.startsWith("/block")) {
             const sym = text.split(" ")[1]?.toUpperCase();
             if (sym) {
                 const blkPath = path.join(OPTIONS_ROOT, "config/block.json");
                 let blocked = [];
                 if (fs.existsSync(blkPath)) blocked = JSON.parse(fs.readFileSync(blkPath, "utf-8"));
                 if (!blocked.includes(sym)) blocked.push(sym);
                 fs.writeFileSync(blkPath, JSON.stringify(blocked));
                 try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: `🛑 *Symbol Blocked*\n\n${sym} added to blocklist.`, parse_mode: 'Markdown' }); } catch(e) {}
             }
          }
          else if (text === "/lockprofit") {
             const ledger = getLedgerState();
             const pnl = ledger.totalPnl || 0;
             const amt = Math.floor(pnl - 500); // 500 Rs buffer
             const lossPath = path.join(OPTIONS_ROOT, "config/maxloss.json");
             fs.writeFileSync(lossPath, JSON.stringify({ amount: amt }));
             try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: `🔒 *Profit Locked*\n\nCurrent PnL: ₹${pnl.toFixed(2)}\nMax Loss floor set to: ₹${amt}\n\nIf PnL drops below this, system will halt.`, parse_mode: 'Markdown' }); } catch(e) {}
          }
          else if (text === "/force_cas") {
             const casPath = path.join(OPTIONS_ROOT, "config/force_cas.flag");
             fs.writeFileSync(casPath, "true");
             try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: "⚡ *CAS Engine Forced*\n\nClosing Auction Session will run on next cycle.", parse_mode: 'Markdown' }); } catch(e) {}
          }
          else if (text.startsWith("/trail")) {
             const args = text.split(" ");
             const idx = parseInt(args[1], 10);
             if (!isNaN(idx)) {
                 const ledger = getLedgerState();
                 const openTrades = ledger.trades.filter(t => t.status === "OPEN");
                 if (idx > 0 && idx <= openTrades.length) {
                     const trade = openTrades[idx - 1];
                     const trailPath = path.join(OPTIONS_ROOT, "config/trail_overrides.json");
                     let overrides = {};
                     if (fs.existsSync(trailPath)) overrides = JSON.parse(fs.readFileSync(trailPath, "utf-8"));
                     overrides[trade.id] = "tight";
                     fs.writeFileSync(trailPath, JSON.stringify(overrides));
                     try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: `🎯 *Trailing Tightened*\n\nTrade #${idx} (${trade.contractSymbol}) will have its stop pulled to breakeven/trail dynamically.`, parse_mode: 'Markdown' }); } catch(e) {}
                 } else {
                     try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: `❌ Trade #${idx} not found.` }); } catch(e) {}
                 }
             }
          }
          else if (text.startsWith("/flip")) {
             const args = text.split(" ");
             const idx = parseInt(args[1], 10);
             if (!isNaN(idx)) {
                 const ledger = getLedgerState();
                 const openTrades = ledger.trades.filter(t => t.status === "OPEN");
                 if (idx > 0 && idx <= openTrades.length) {
                     const trade = openTrades[idx - 1];
                     const ltps = getActiveTradeLtps();
                     const exitPrc = ltps[trade.id] || trade.entryPrice;
                     closeTrade(trade.id, exitPrc, { exitReason: "Manual Flip" });
                     
                     // Send opposing signal
                     const oppType = trade.optionType === "CE" ? "PE" : "CE";
                     const oppSignal = {
                         underlying: trade.underlying,
                         expiry: trade.expiry,
                         strike: trade.strike,
                         option_type: oppType,
                         action: trade.action || "BUY",
                         entry_price: exitPrc,
                         target1: exitPrc * 1.5,
                         stop_loss: exitPrc * 0.5,
                         confidence_score: 0.99,
                         _engine: "Manual Flip"
                     };
                     queueSignal(oppSignal);
                     try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: `📈 *Flipping Trade #${idx}*\n\nClosed ${trade.contractSymbol}.\nQueued ${trade.underlying} ${trade.strike} ${oppType}.`, parse_mode: 'Markdown' }); } catch(e) {}
                 } else {
                     try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: `❌ Trade #${idx} not found.` }); } catch(e) {}
                 }
             }
          }

          // ── CLOSE COMMAND ──
          else if (text.startsWith("/close")) {
             const args = text.split(" ");
             const index = parseInt(args[1], 10);
             if (isNaN(index) || index <= 0) {
                 try {
                     await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: "❌ Invalid format. Use `/close <number>` (e.g. `/close 1`)", parse_mode: 'Markdown' });
                 } catch(e) {}
             } else {
                 const ledger = getLedgerState();
                 const openTrades = ledger.trades.filter(t => t.status === "OPEN");
                 if (index > openTrades.length) {
                     try {
                         await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: `❌ Trade #${index} not found. You only have ${openTrades.length} active trades.`, parse_mode: 'Markdown' });
                     } catch(e) {}
                 } else {
                     const trade = openTrades[index - 1];
                     const ltps = getActiveTradeLtps();
                     const exitPrc = ltps[trade.id] || trade.entryPrice;
                     try {
                         closeTrade(trade.id, exitPrc, { exitReason: "Manual Close (Telegram)" });
                         const resText = `✅ *Closed Trade #${index}*\n\nClosed *${trade.contractSymbol}* at roughly ₹${exitPrc}.`;
                         await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: resText, parse_mode: 'Markdown' });
                     } catch (err) {
                         await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: message.chat.id, text: `❌ Error closing trade: ${err.message}` });
                     }
                 }
             }
          }

          // ── GLOBAL KILL SWITCH ──
          else if (text === "/kill confirm") {
             fs.writeFileSync(path.join(OPTIONS_ROOT, "reports/panic.flag"), "true");
             clearPendingSignals();
             const prices = getActiveTradeLtps();
             const results = ["Runner panic flag set. Signal queue cleared."];
             for (const trade of getLedgerState().trades.filter(t => t.status === "OPEN")) {
               try {
                 if (!(prices[trade.id] > 0)) throw new Error("No current exit quote");
                 closeTrade(trade.id, prices[trade.id], {exitReason: "KILL SWITCH"});
                 results.push(trade.contractSymbol + ": closed");
               } catch (error) { results.push(trade.contractSymbol + ": still open (" + error.message + ")"); }
             }
             await sendReport(results, body => axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {chat_id: knownChatId, text: body}));
          }

          // Check if it looks like a trade signal
          if (text.includes("TRADE SIGNAL") || text.includes("LIMIT ORDER")) {
            console.log(`[TelegramPoller] Received Trade Signal from Chat ${message.chat.id}`);
            const parsed = parseTelegramSignal(text);
            
            if (parsed) {
              queueSignal(parsed);
            } else {
              console.warn(`[TelegramPoller] Failed to parse message from Chat ${message.chat.id}`);
            }
          }
        }
      }
    }
  } catch (error) {
    hadError = true;
    console.error("[TelegramPoller] Error pulling updates:", error.message);
  }

  // Re-poll immediately on success (long-polling handles the 30s wait); back off only on error.
  if (isPolling) {
    setTimeout(() => pollTelegram(token), hadError ? 3000 : 0);
  }
}

// ── AUTOMATIC HEARTBEAT MONITOR ──
function startHeartbeatMonitor(token) {
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  
  let runnerAlerted = false;
  let recorderAlerted = false;

  heartbeatInterval = setInterval(async () => {
     if (!knownChatId || (process.env.MARKET_WORKERS_MANAGED && !fs.existsSync("/run/stock-options-market-open"))) return; // Cannot alert if we don't know who to message

     const defaultOptionsDir = path.resolve(__dirname, "../../../OPTIONS");
     const runnerPath = path.join(process.env.OPTIONS_DIR || defaultOptionsDir, "reports", "heartbeat.txt");
     const recorderPath = path.join(process.env.OPTIONS_DIR || defaultOptionsDir, "runtime", "heartbeat.json");
     
     const now = Date.now();
     const MAX_AGE_MS = 120_000; // 2 minutes

     // Check Runner
     if (fs.existsSync(runnerPath)) {
        const mtime = fs.statSync(runnerPath).mtimeMs;
        if (now - mtime > MAX_AGE_MS) {
           if (!runnerAlerted) {
              runnerAlerted = true;
              try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: knownChatId, text: "🚨 *ALERT: RUNNER DOWN*\n\n`runner.py` hasn't updated its heartbeat in over 2 minutes!", parse_mode: 'Markdown' }); } catch(e) {}
           }
        } else {
           if (runnerAlerted) {
              runnerAlerted = false;
              try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: knownChatId, text: "✅ *RECOVERY: RUNNER*\n\n`runner.py` is back online.", parse_mode: 'Markdown' }); } catch(e) {}
           }
        }
     } else if (!runnerAlerted) {
        runnerAlerted = true;
        try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: knownChatId, text: "🚨 *ALERT: RUNNER DOWN*\n\n`runner.py` heartbeat file is missing!", parse_mode: 'Markdown' }); } catch(e) {}
     }

     // Check Recorder
     if (fs.existsSync(recorderPath)) {
        try {
           const recorderData = JSON.parse(fs.readFileSync(recorderPath, "utf-8"));
           if (recorderData.last_heartbeat) {
              const recorderMtime = new Date(recorderData.last_heartbeat).getTime();
              if (now - recorderMtime > MAX_AGE_MS) {
                 if (!recorderAlerted) {
                    recorderAlerted = true;
                    try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: knownChatId, text: "🚨 *ALERT: RECORDER DOWN*\n\n`recorder.py` hasn't sent a heartbeat in over 2 minutes!", parse_mode: 'Markdown' }); } catch(e) {}
                 }
              } else {
                 if (recorderAlerted) {
                    recorderAlerted = false;
                    try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: knownChatId, text: "✅ *RECOVERY: RECORDER*\n\n`recorder.py` is back online.", parse_mode: 'Markdown' }); } catch(e) {}
                 }
              }
           }
        } catch(e) {}
     } else if (!recorderAlerted) {
        recorderAlerted = true;
        try { await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: knownChatId, text: "🚨 *ALERT: RECORDER DOWN*\n\n`recorder.py` heartbeat file is missing!", parse_mode: 'Markdown' }); } catch(e) {}
     }

  }, 60_000); // Check every 60 seconds
}
