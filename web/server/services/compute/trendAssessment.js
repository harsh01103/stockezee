import { TechnicalEngine } from './technicalEngine.js';

const horizon = 5;
const firstSignal = 54; // A 50-session average as of five sessions ago.
const minimumExamples = 12;
const liquidityFloor = 100_000_000; // Same daily traded value floor as the equity screener.

function signal(bars, i, sums) {
    const average = (end, n) => (sums[end + 1] - sums[end + 1 - n]) / n;
    const fast = average(i, 20);
    const slow = average(i, 50);
    const past = average(i - horizon, 50);
    // Suppress floating-point noise around equal averages.
    const sign = (a, b) => Math.abs(a - b) <= Math.max(a,b) * 1e-10 ? 0 : Math.sign(a - b);
    const votes = [sign(bars[i].close, fast), sign(fast, slow), sign(slow, past)];
    const direction = votes.every(v => v === 1) ? 'Uptrend' : votes.every(v => v === -1) ? 'Downtrend' : 'Mixed';
    return {direction, votes, fast, slow, past};
}

function historicalConfidence(bars, sums, direction) {
    let matches = 0;
    let hits = 0;
    let baselineHits = 0;
    let baselineCount = 0;
    let nextEligible = firstSignal;
    for (let i = firstSignal; i + horizon < bars.length; i++) {
        // The signal is known at the close. The first observable entry is the next open.
        const change = bars[i + horizon].close - bars[i + 1].open;
        const hit = direction === 'Uptrend' ? change > 0 : change < 0;
        if ((i-firstSignal) % horizon === 0) {
            baselineHits += Number(hit);
            baselineCount++;
        }
        if (i < nextEligible || signal(bars, i, sums).direction !== direction) continue;
        if (hit) hits++;
        matches++;
        nextEligible = i + horizon;
    }
    if (matches < minimumExamples) return {matches, hits, rate:null, interval:null};
    const p = hits / matches;
    const z = 1.96;
    const denominator = 1 + z*z/matches;
    const midpoint = (p + z*z/(2*matches)) / denominator;
    const margin = z * Math.sqrt(p*(1-p)/matches + z*z/(4*matches*matches)) / denominator;
    return {matches, hits, rate:p, interval:[Math.max(0,midpoint-margin), Math.min(1,midpoint+margin)],
        baselineHits, baselineCount};
}

export function assessTrend(symbol, bars) {
    if (bars.length < 21) return null;
    const last = bars.at(-1);
    const previous = bars.slice(-21,-1);
    const resistance = Math.max(...previous.map(b => b.high));
    const support = Math.min(...previous.map(b => b.low));
    const equity = symbol !== '^NSEI';
    const recent = bars.slice(-20);
    const turnover = equity && recent.every(b => Number.isFinite(b.volume) && b.volume >= 0)
        ? recent.reduce((total,b) => total + b.close*b.volume, 0) / recent.length : null;
    const atr = TechnicalEngine.computeATR(bars,20);
    const gap = Math.max(...recent.map((b,i) => Math.abs(b.open / bars[bars.length-21+i].close - 1)));
    const sums = [0];
    for (const b of bars) sums.push(sums.at(-1) + b.close);
    const current = bars.length > firstSignal ? signal(bars,bars.length-1,sums) : null;
    const direction = current?.direction ?? 'Insufficient history';
    const directional = direction === 'Uptrend' || direction === 'Downtrend';
    const confidence = directional ? historicalConfidence(bars,sums,direction) : null;
    const metrics = current ? [
        {label:'Close versus 20-session average',value:last.close,reference:current.fast,vote:current.votes[0]},
        {label:'20- versus 50-session average',value:current.fast,reference:current.slow,vote:current.votes[1]},
        {label:'50-session average versus five sessions ago',value:current.slow,reference:current.past,vote:current.votes[2]}
    ] : [];
    let stance = 'Wait for the trend signals to align.';
    let scenario = null;
    if (!current) stance = 'Wait for 55 completed sessions to assess trend.';
    else if (direction === 'Downtrend') stance = 'Stand aside on long breakouts. Watch support for downside continuation.';
    else if (direction === 'Uptrend') {
        if (equity && (turnover === null || turnover < liquidityFloor)) stance = 'Stand aside on a new long until liquidity clears the screener floor of ₹10 crore per session.';
        else if (last.close > resistance + atr * 0.5) stance = 'Extended above the breakout level. Wait for a retest before considering a long.';
        else if (atr > 0) {
            const entry = Math.max(last.close, resistance);
            const stop = Math.max(Math.min(...bars.slice(-10).map(b => b.low)),entry - 1.5*atr);
            if (entry > stop && stop > 0) {
                stance = last.close > resistance ? 'Breakout observed at the close. Recheck the next available price against the plan.'
                    : 'Watch for a close above the prior 20-session high before considering a long.';
                scenario = {entry,stop,target:entry + 2*(entry-stop),riskPerUnit:entry-stop};
            }
        }
    }
    return {asOf:last.date, direction, metrics, confidence, horizon, minimumExamples, support, resistance,
        turnover, largestGap:gap, stance, scenario, historyStart:bars[0].date};
}
