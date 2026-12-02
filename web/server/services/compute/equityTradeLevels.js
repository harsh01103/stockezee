import { calculateEquityCharges } from '../equityLedgerService.js';
const TICK = 0.05;
const roundTick = p => Number((Math.round(p / TICK) * TICK).toFixed(2));
const round2 = n => Math.round(n * 100) / 100;
const DEFAULT_CAPITAL = 500_000;
const RISK_PER_TRADE_PCT = 0.0125; // 1.25% = ₹6,250 institutional max risk per trade
const MAX_CAPITAL_PER_TRADE = 60_000; // 12% of ₹5L max single-stock exposure

export function buildTradeLevels({
    direction,
    lastClose,
    atr20,
    atr = atr20,
    resistance,
    support,
    last10Low,
    last10High,
    capital = DEFAULT_CAPITAL
}) {
    const safeAtr = Math.max(lastClose * 0.01, Math.min(lastClose * 0.05, atr || lastClose * 0.02));
    // Calibrated single-session intraday risk band: 0.8%–2.4% stop so T1/T2 stay reachable intraday
    const intraRisk = Math.min(lastClose * 0.024, Math.max(lastClose * 0.008, 0.85 * safeAtr));
    const executionRules = {
        confirmWindow: 'Confirm 09:15–09:30 ORB + VWAP alignment before order fill',
        maxSlippagePct: 0.1,
        trailRule: 'Book 50% at T1 and move Stop Loss to cost (breakeven)',
        mandatoryExit: 'Exit intraday MIS exposure by 15:18 IST'
    };

    if (direction === 'SHORT') {
        const nearBreak = lastClose > support && (lastClose - support) / lastClose <= 0.018;
        const entryTrigger = roundTick(nearBreak ? support : lastClose * 0.999);
        const rawStop = last10High && last10High > entryTrigger && (last10High - entryTrigger) <= intraRisk * 1.15
            ? last10High
            : entryTrigger + intraRisk;
        const stopLoss = roundTick(Math.min(entryTrigger * 1.026, Math.max(entryTrigger * 1.008, rawStop)));
        const riskPerShare = Math.max(TICK, round2(stopLoss - entryTrigger));
        const entryMax = roundTick(Math.max(TICK, entryTrigger - Math.max(TICK, 0.35 * riskPerShare)));
        const target1 = roundTick(Math.max(TICK, entryTrigger - 1.6 * riskPerShare));
        const target2 = roundTick(Math.max(TICK, entryTrigger - 2.6 * riskPerShare));
        const riskBudget = capital * RISK_PER_TRADE_PCT;
        const suggestedQty = Math.max(1, Math.min(
            Math.floor(riskBudget / riskPerShare),
            Math.floor(Math.min(MAX_CAPITAL_PER_TRADE, capital * 0.12) / entryTrigger)
        ));
        const entryChg = calculateEquityCharges(entryTrigger, suggestedQty, 'SELL', 'INTRADAY').total;
        const t1Chg = calculateEquityCharges(target1, suggestedQty, 'BUY', 'INTRADAY').total;
        const t2Chg = calculateEquityCharges(target2, suggestedQty, 'BUY', 'INTRADAY').total;
        return {
            direction: 'SHORT',
            action: 'SELL',
            product: 'INTRADAY',
            entryTrigger,
            entryMax,
            stopLoss,
            stopPct: round2((riskPerShare / entryTrigger) * 100),
            target1,
            target1Pct: round2(((entryTrigger - target1) / entryTrigger) * 100),
            target2,
            target2Pct: round2(((entryTrigger - target2) / entryTrigger) * 100),
            riskPerShare,
            riskReward: 1.6,
            riskRewardT2: 2.6,
            suggestedQty,
            capitalRequired: round2(suggestedQty * entryTrigger * 0.25),
            notionalValue: round2(suggestedQty * entryTrigger),
            maxRiskRs: round2(suggestedQty * riskPerShare),
            estimatedChargesRs: round2(entryChg + t1Chg),
            netProfitAtT1Rs: round2((entryTrigger - target1) * suggestedQty - entryChg - t1Chg),
            netProfitAtT2Rs: round2((entryTrigger - target2) * suggestedQty - entryChg - t2Chg),
            executionRules
        };
    }

    const nearBreakout = lastClose < resistance && (resistance - lastClose) / lastClose <= 0.018;
    const entryTrigger = roundTick(nearBreakout ? resistance : lastClose * 1.001);
    const rawStop = last10Low && last10Low < entryTrigger && (entryTrigger - last10Low) <= intraRisk * 1.15
        ? last10Low
        : entryTrigger - intraRisk;
    const stopLoss = roundTick(Math.max(entryTrigger * 0.974, Math.min(entryTrigger * 0.992, rawStop)));
    const riskPerShare = Math.max(TICK, round2(entryTrigger - stopLoss));
    const entryMax = roundTick(entryTrigger + Math.max(TICK, 0.35 * riskPerShare));
    const target1 = roundTick(entryTrigger + 1.6 * riskPerShare);
    const target2 = roundTick(entryTrigger + 2.6 * riskPerShare);
    const riskBudget = capital * RISK_PER_TRADE_PCT;
    const suggestedQty = Math.max(1, Math.min(
        Math.floor(riskBudget / riskPerShare),
        Math.floor(Math.min(MAX_CAPITAL_PER_TRADE, capital * 0.12) / entryTrigger)
    ));
    const entryChg = calculateEquityCharges(entryTrigger, suggestedQty, 'BUY', 'INTRADAY').total;
    const t1Chg = calculateEquityCharges(target1, suggestedQty, 'SELL', 'INTRADAY').total;
    const t2Chg = calculateEquityCharges(target2, suggestedQty, 'SELL', 'INTRADAY').total;
    return {
        direction: 'LONG',
        action: 'BUY',
        product: 'INTRADAY',
        entryTrigger,
        entryMax,
        stopLoss,
        stopPct: round2((riskPerShare / entryTrigger) * 100),
        target1,
        target1Pct: round2(((target1 - entryTrigger) / entryTrigger) * 100),
        target2,
        target2Pct: round2(((target2 - entryTrigger) / entryTrigger) * 100),
        riskPerShare,
        riskReward: 1.6,
        riskRewardT2: 2.6,
        suggestedQty,
        capitalRequired: round2(suggestedQty * entryTrigger),
        notionalValue: round2(suggestedQty * entryTrigger),
        maxRiskRs: round2(suggestedQty * riskPerShare),
        estimatedChargesRs: round2(entryChg + t1Chg),
        netProfitAtT1Rs: round2((target1 - entryTrigger) * suggestedQty - entryChg - t1Chg),
        netProfitAtT2Rs: round2((target2 - entryTrigger) * suggestedQty - entryChg - t2Chg),
        executionRules
    };
}
