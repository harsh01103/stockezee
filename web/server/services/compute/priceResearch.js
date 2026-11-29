import { FeatureEngine } from './featureEngine.js';
import { TechnicalEngine } from './technicalEngine.js';
import { assessTrend } from './trendAssessment.js';

// Daily candles timestamped at the open can contain a partial session.
export function completedBars(rows, now = new Date()) {
    const local = new Date(now.getTime() + 330 * 60000).toISOString();
    const byDay = new Map();
    for (const row of rows) {
        if (!row.date) continue;
        const date = new Date(row.date);
        if (!Number.isFinite(date.getTime())) continue;
        const day = date.toISOString().slice(0, 10);
        if (day > local.slice(0, 10) || (day === local.slice(0, 10) && local.slice(11, 16) < '15:40')) continue;
        if (![row.open, row.high, row.low, row.close].every(v => Number.isFinite(v) && v > 0)) continue;
        if (row.high < Math.max(row.open, row.close) || row.low > Math.min(row.open, row.close)) continue;
        byDay.set(day, { ...row, date: day });
    }
    return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// Join a shorter current series to a longer series only across a verified close on the same venue.
export function extendDailyHistory(current,history) {
    if (!current.length || history.length<=current.length) return null;
    const anchor=history.at(-1);
    const overlap=current.find(b=>b.date===anchor.date);
    const newer=current.filter(b=>b.date>anchor.date);
    if (!overlap || !newer.length || Math.abs(overlap.close/anchor.close-1)>0.005) return null;
    return [...history,...newer];
}

export function relativePerformance(bars, benchmark, sessions = 66) {
    const prices = new Map(benchmark.map(b => [b.date, b.close]));
    const common = bars.filter(b => prices.get(b.date) > 0);
    const first = common.at(-1 - sessions);
    const last = common.at(-1);
    if (!first || last.date !== bars.at(-1)?.date) return null;
    return (last.close / first.close) / (prices.get(last.date) / prices.get(first.date));
}

const price = value => value.toLocaleString('en-IN', {maximumFractionDigits: 2});
const pct = value => (100 * value).toFixed(1) + '%';

export function priceResearch(symbol, bars, benchmark = []) {
    if (bars.length < 21) return null;
    const last = bars.at(-1);
    const closes = bars.map(row => row.close);
    const average = FeatureEngine.computeSMA(closes, 20);
    const monthReturn = last.close / closes.at(-21) - 1;
    const atr = TechnicalEngine.computeATR(bars, 20);
    const previousHigh = Math.max(...bars.slice(-21, -1).map(row => row.high));
    const observations = [
        { label: 'Trend', text: `The close of ₹${price(last.close)} was ${pct(Math.abs(last.close / average - 1))} ${last.close >= average ? 'above' : 'below'} its 20-session average of ₹${price(average)}. The price return over 20 sessions was ${pct(monthReturn)}.` },
        { label: 'Breakout check', text: `The prior 20-session high was ₹${price(previousHigh)}. The latest close ${last.close > previousHigh ? 'cleared that level' : 'did not clear that level'}.` },
        { label: 'Risk', text: `The 20-session average true range was ₹${price(atr)}, or ${pct(atr / last.close)} of the close. This measures typical daily movement including overnight gaps.` }
    ];
    const relative = relativePerformance(bars, benchmark);
    if (symbol !== '^NSEI') observations.push({label:'Relative strength', text: relative === null
        ? 'A matching 66-session NIFTY 50 comparison was unavailable.'
        : `Over 66 matched sessions, the stock’s growth factor was ${relative.toFixed(3)}× the NIFTY 50 growth factor. ${relative > 1 ? 'The stock outpaced the index.' : relative < 1 ? 'The stock lagged the index.' : 'Their price returns matched.'}`});
    if (symbol !== '^NSEI') {
        const volumes = bars.slice(-21).map(b => b.volume);
        if (volumes.every(v => Number.isFinite(v) && v >= 0) && volumes.slice(0,-1).some(v => v > 0)) {
            observations.push({label:'Participation', text:`Latest volume was ${FeatureEngine.computeRelativeVolume(bars, 20).toFixed(2)}× the preceding 20-session average.`});
        }
    }
    return { symbol, asOf:last.date, sessions:bars.length, observations, assessment:assessTrend(symbol,bars) };
}
