import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import Parser from 'rss-parser';
import ti from 'technicalindicators';
import { indiaDay, lookupEquity, marketSnapshot } from '../market/equityResearchMarket.js';
import { equityPickScheduler } from './pickScheduler.js';
import { priceResearch, relativePerformance } from './priceResearch.js';
import { assessTrend } from './trendAssessment.js';
import { TechnicalEngine } from './technicalEngine.js';
import { FeatureEngine } from './featureEngine.js';
import { PatternEngine } from './patternEngine.js';
import { FundamentalEngine } from './fundamentalEngine.js';
import { annualAccounts, valueResearch } from './valueResearch.js';
import { shareNews } from '../news/shareNews.js';
import { calculateEquityCharges } from '../equityLedgerService.js';
import { loadSeries } from '../../routes/researchBrief.js';

const { ADX } = ti;
const TICK = 0.05;
const roundTick = p => Number((Math.round(p / TICK) * TICK).toFixed(2));
const round1 = n => Math.round(n * 10) / 10;
const round2 = n => Math.round(n * 100) / 100;
const clamp = (v, min = 0, max = 100) => Math.max(min, Math.min(max, v));

const DEFAULT_CAPITAL = 500_000;
const RISK_PER_TRADE_PCT = 0.0125; // 1.25% = ₹6,250 institutional max risk per trade
const MAX_CAPITAL_PER_TRADE = 60_000; // 12% of ₹5L max single-stock exposure
const MAX_PER_SECTOR = 2; // Diversification cap: max 2 stocks per sector in Top 10

const PREMARKET_DIR = process.env.PREMARKET_PICKS_DIR
    || fileURLToPath(new URL('../../data/premarket-picks/', import.meta.url));
const DATE_FILE_RE = /^\d{4}-\d{2}-\d{2}\.json$/;

const CORE_LIQUID_WATCHLIST = [
    'RELIANCE.NS', 'TCS.NS', 'INFY.NS', 'HDFCBANK.NS', 'ICICIBANK.NS', 'SBIN.NS',
    'AXISBANK.NS', 'KOTAKBANK.NS', 'LT.NS', 'ITC.NS', 'BHARTIARTL.NS', 'SUNPHARMA.NS',
    'MARUTI.NS', 'M&M.NS', 'HINDALCO.NS', 'TATASTEEL.NS', 'JSWSTEEL.NS', 'NTPC.NS',
    'COALINDIA.NS', 'ONGC.NS', 'IOC.NS', 'GAIL.NS', 'BAJFINANCE.NS', 'BAJAJFINSV.NS',
    'BANKBARODA.NS', 'PNB.NS', 'UNIONBANK.NS', 'CANBK.NS', 'PFC.NS', 'RECLTD.NS',
    'HAL.NS', 'BEL.NS', 'BHEL.NS', 'DLF.NS', 'PRESTIGE.NS', 'ASIANPAINT.NS',
    'INDIGO.NS', 'TITAN.NS', 'TRENT.NS', 'WIPRO.NS', 'HCLTECH.NS', 'TECHM.NS',
    'ADANIPORTS.NS', 'ADANIENT.NS', 'POWERGRID.NS', 'ULTRACEMCO.NS', 'GRASIM.NS',
    'DRREDDY.NS', 'CIPLA.NS', 'DIVISLAB.NS', 'TATAPOWER.NS', 'TMPV.NS', 'BPCL.NS',
    'HINDUNILVR.NS', 'NESTLEIND.NS', 'HEROMOTOCO.NS', 'EICHERMOT.NS', 'TVSMOTOR.NS'
];

const BULLISH_TERMS = /\b(surge|surges|soar|soars|rally|rallies|gain|gains|jump|jumps|beat|beats|profit|growth|expand|expansion|order win|wins|upgrade|bullish|strong|record|high|boost|boosts|cut rates|rate cut|stimulus|outperform|buy|contract|approval)\b/i;
const BEARISH_TERMS = /\b(drop|drops|fall|falls|slump|slumps|plunge|plunges|crash|miss|misses|loss|losses|downgrade|bearish|weak|probe|penalty|fine|tariff|war|spike in crude|inflation risk|hike|selloff|warning|cut guidance|debt concern|recall|ban)\b/i;

// 6-Driver Cross-Industry Spillover Graph: evaluates how news in OTHER industries shifts cost, demand, rates, or FX for each sector.
const CROSS_INDUSTRY_DRIVERS = [
    {
        id: 'CRUDE_OIL',
        label: 'Energy & Crude Oil Spillover',
        query: 'Brent crude oil price OPEC',
        affectsRegex: /oil|gas|energy|refin|petro|paint|aviation|airline|tyre|chemical|logistics|cement|ongc|bpcl|ioc|gail|indigo|asianpaint/i,
        evaluate(context, headline) {
            const up = /\b(rise|rises|surge|jump|spike|higher|above|rally|tight|cut output)\b/i.test(headline);
            const down = /\b(fall|falls|drop|slide|lower|ease|easing|glut|slump)\b/i.test(headline);
            if (!up && !down) return 0;
            const upstream = /oil|gas|energy|refin|exploration|ongc|bpcl|ioc|gail/i.test(context);
            const downstreamCost = /paint|aviation|airline|tyre|chemical|logistics|cement|indigo|asianpaint/i.test(context);
            if (upstream) return up ? 1 : -1;
            if (downstreamCost) return up ? -1 : 1;
            return 0;
        },
        explain: 'Crude oil shocks expand upstream producer margins while squeezing aviation, paints, chemicals, and logistics margins.'
    },
    {
        id: 'RATES_RBI',
        label: 'Banking, Credit & RBI Interest Rate Spillover',
        query: 'RBI repo rate liquidity India banking credit growth',
        affectsRegex: /bank|financ|nbfc|auto|real estate|housing|infra|capital goods|pfc|recltd|dlf|prestige|sbi|hdfc|icici|axis|kotak|pnb|unionbank/i,
        evaluate(_context, headline) {
            const dovish = /\b(rate cut|cut|easing|liquidity boost|credit growth|strong loan|surplus|nim expand)\b/i.test(headline);
            const hawkish = /\b(rate hike|tightening|npa|stress|slowdown|restrict|curb|yield surge|default)\b/i.test(headline);
            if (!dovish && !hawkish) return 0;
            return dovish ? 1 : -1;
        },
        explain: 'RBI monetary policy and banking credit cycles directly drive loan growth, NIMs, real-estate affordability, and auto financing.'
    },
    {
        id: 'FX_US_TECH',
        label: 'USD/INR & US Enterprise Tech/AI Spillover',
        query: 'USD INR rupee OR US tech AI spending IT outsourcing',
        affectsRegex: /software|technology|it |export|tcs|infy|hcltech|wipro|techm|ltim/i,
        evaluate(_context, headline) {
            const pos = /\b(rupee weakens|dollar strengthens|us tech|ai spending|cloud demand|deal win|strong us|rate cut)\b/i.test(headline);
            const neg = /\b(us recession|it spending cut|layoff|tariff|visa fee|slowdown|furlough|guidance cut)\b/i.test(headline);
            if (!pos && !neg) return 0;
            return pos ? 1 : -1;
        },
        explain: 'US enterprise IT/AI budgets and USD/INR currency translation directly impact Indian IT exporters.'
    },
    {
        id: 'METALS_CHINA',
        label: 'Global Metals, Power & Capex/Defence Spillover',
        query: 'China stimulus steel aluminium copper OR India defence power capex',
        affectsRegex: /metal|mining|steel|alumin|copper|power|defence|aerospace|capital goods|engineering|hal|bel|bhel|ntpc|coalindia|nlcindia|tata|hindalco|jsw/i,
        evaluate(_context, headline) {
            const pos = /\b(stimulus|demand|order|capex|rally|rise|surge|infrastructure push|defence budget|power demand)\b/i.test(headline);
            const neg = /\b(glut|dumping|slowdown|slump|tariff|export ban|fall|oversupply)\b/i.test(headline);
            if (!pos && !neg) return 0;
            return pos ? 1 : -1;
        },
        explain: 'China industrial stimulus, base-metal prices, and government defence/power capex spill across metals, utilities, and capital goods.'
    },
    {
        id: 'PHARMA_USFDA',
        label: 'USFDA Regulatory & Healthcare Supply Spillover',
        query: 'USFDA India pharma inspection approval generic drug pricing',
        affectsRegex: /pharma|health|drug|biotech|sunpharma|drreddy|cipla|divislab/i,
        evaluate(_context, headline) {
            const pos = /\b(approval|cleared|eir|launch|strong us sales|shortage|pricing stabilize)\b/i.test(headline);
            const neg = /\b(form 483|warning letter|import alert|oai|observations|recall|price erosion)\b/i.test(headline);
            if (!pos && !neg) return 0;
            return pos ? 1 : -1;
        },
        explain: 'USFDA plant compliance outcomes and US generic drug pricing trends spill across Indian pharmaceutical peers.'
    },
    {
        id: 'CONSUMPTION_RURAL',
        label: 'Domestic Consumption, Auto & Telecom Spillover',
        query: 'India FMCG rural demand auto sales telecom tariff inflation',
        affectsRegex: /consumer|fmcg|retail|auto|telecom|itc|hindunilvr|nestle|titan|trent|maruti|mahindra|bharti|tvsmotor|eichermot/i,
        evaluate(_context, headline) {
            const pos = /\b(demand recovery|rural|monsoon|tariff hike|arpu|festive sales|volume growth|easing inflation)\b/i.test(headline);
            const neg = /\b(food inflation|weak demand|volume decline|discounting|slump|inventory pile)\b/i.test(headline);
            if (!pos && !neg) return 0;
            return pos ? 1 : -1;
        },
        explain: 'CPI inflation, rural demand, festive auto dispatches, and telecom ARPU changes transmit across consumer discretionary and staples.'
    }
];

const rssParser = new Parser();
let crossNewsCache = { expires: 0, byDriver: new Map() };

async function getCrossIndustryMacroNews() {
    if (crossNewsCache.expires > Date.now() && crossNewsCache.byDriver.size > 0) {
        return crossNewsCache.byDriver;
    }
    const byDriver = new Map();
    await Promise.all(CROSS_INDUSTRY_DRIVERS.map(async (driver) => {
        try {
            const url = new URL('https://news.google.com/rss/search');
            url.search = new URLSearchParams({
                q: `${driver.query} when:7d`,
                hl: 'en-IN', gl: 'IN', ceid: 'IN:en'
            }).toString();
            const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
            if (!res.ok) { byDriver.set(driver.id, []); return; }
            const feed = await rssParser.parseString(await res.text());
            const items = (feed.items ?? []).slice(0, 6).map(i => ({
                title: String(i.title || '').replace(/ - [^-]+$/, '').trim(),
                link: i.link || '',
                date: i.isoDate || i.pubDate || new Date().toISOString(),
                publisher: typeof i.source === 'string' ? i.source : i.source?._ || 'Market Wire'
            })).filter(i => i.title);
            byDriver.set(driver.id, items);
        } catch {
            byDriver.set(driver.id, []);
        }
    }));
    crossNewsCache = { expires: Date.now() + 15 * 60_000, byDriver };
    return byDriver;
}

export function scoreHeadlinePolarity(title) {
    const bull = BULLISH_TERMS.test(title) ? 1 : 0;
    const bear = BEARISH_TERMS.test(title) ? 1 : 0;
    return bull - bear;
}

function recencyWeight(dateStr, nowMs = Date.now()) {
    const ts = Date.parse(dateStr || '');
    if (!Number.isFinite(ts)) return 1.0;
    const ageHours = (nowMs - ts) / 3_600_000;
    if (ageHours <= 24) return 1.75; // Fresh overnight / last-24h catalysts weigh more for next open
    if (ageHours <= 72) return 1.2;
    return 0.85;
}

export async function analyzeThreeTierNews(ticker, sector = '', industry = '', name = '') {
    const [shareFeed, macroByDriver] = await Promise.all([
        shareNews(ticker).catch(() => ({ groups: [] })),
        getCrossIndustryMacroNews().catch(() => new Map())
    ]);

    const nowMs = Date.now();
    const groups = shareFeed?.groups ?? [];
    const companyItems = groups[0]?.items ?? [];
    const industryItems = groups[1]?.items ?? [];
    const indirectItems = groups[2]?.items ?? [];

    const contextLabel = `${ticker} ${sector || ''} ${industry || ''} ${name || ''}`.trim();
    const matchedDrivers = CROSS_INDUSTRY_DRIVERS.filter(d => d.affectsRegex.test(contextLabel));
    const spilloverDrivers = matchedDrivers.length ? matchedDrivers : [CROSS_INDUSTRY_DRIVERS[1], CROSS_INDUSTRY_DRIVERS[5]];

    const crossIndustryItems = [];
    let spilloverDelta = 0;
    for (const driver of spilloverDrivers) {
        const driverItems = (macroByDriver.get(driver.id) || []).slice(0, 3);
        for (const item of driverItems) {
            const impact = driver.evaluate(contextLabel, item.title);
            const w = recencyWeight(item.date, nowMs);
            spilloverDelta += impact * w;
            crossIndustryItems.push({
                ...item,
                driver: driver.label,
                impact: impact > 0 ? 'TAILWIND' : impact < 0 ? 'HEADWIND' : 'NEUTRAL',
                rationale: driver.explain
            });
        }
    }
    for (const item of indirectItems.slice(0, 3)) {
        if (!crossIndustryItems.some(c => c.title === item.title)) {
            const pol = scoreHeadlinePolarity(item.title);
            spilloverDelta += pol * recencyWeight(item.date, nowMs);
            crossIndustryItems.push({
                ...item,
                driver: groups[2]?.reason || 'Macro & Cross-Industry Driver',
                impact: pol > 0 ? 'TAILWIND' : pol < 0 ? 'HEADWIND' : 'NEUTRAL',
                rationale: groups[2]?.reason || 'Indirect macro/sector driver'
            });
        }
    }

    const companyDelta = companyItems.reduce((s, i) => s + scoreHeadlinePolarity(i.title) * recencyWeight(i.date, nowMs), 0);
    const industryDelta = industryItems.reduce((s, i) => s + scoreHeadlinePolarity(i.title) * recencyWeight(i.date, nowMs), 0);

    const rawShift = companyDelta * 7 + industryDelta * 4.5 + spilloverDelta * 3.5;
    const newsScore = clamp(50 + rawShift);
    const netNewsImpact = newsScore >= 60 ? 'POSITIVE' : newsScore <= 40 ? 'NEGATIVE' : 'NEUTRAL';

    return {
        newsScore: round1(newsScore),
        netNewsImpact,
        companyDelta: round1(companyDelta),
        industryDelta: round1(industryDelta),
        spilloverDelta: round1(spilloverDelta),
        companyNews: companyItems.slice(0, 4),
        industryNews: industryItems.slice(0, 4),
        crossIndustryNews: crossIndustryItems.slice(0, 6),
        summaryText: `${companyItems.length} company, ${industryItems.length} industry, and ${crossIndustryItems.length} cross-industry headlines (${netNewsImpact.toLowerCase()} net impact).`
    };
}

/**
 * John J. Murphy — Technical Analysis of the Financial Markets
 * Combines Multi-MA Trend Alignment (20/50/200), MACD Momentum, OBV/CMF Accumulation,
 * Volatility Contraction (NR7/InsideBar/VCP/FlatBase/PocketPivot), Closing Range Strength,
 * Relative Strength vs NIFTY 50, and 5-session Historical Directional Confidence.
 */
export function scoreMurphyTechnicals(ticker, bars, benchmarkBars) {
    if (!bars || bars.length < 55) return null;
    const assessment = assessTrend(ticker, bars);
    if (!assessment) return null;

    const last = bars.at(-1);
    const prev = bars.at(-2);
    const closes = bars.map(b => b.close);
    const sma20 = FeatureEngine.computeSMA(closes, 20);
    const sma50 = FeatureEngine.computeSMA(closes, 50);
    const sma200 = FeatureEngine.computeSMA(closes, 200);
    const atr20 = TechnicalEngine.computeATR(bars, 20) || (last.close * 0.02);
    const adxSeries = bars.length >= 29
        ? ADX.calculate({
            high: bars.map(b => b.high),
            low: bars.map(b => b.low),
            close: closes,
            period: 14
        })
        : [];
    const adx14 = adxSeries.length ? (adxSeries.at(-1)?.adx ?? null) : null;
    const rsi14 = FeatureEngine.computeRSI(closes, 14) ?? 50;
    const macd = TechnicalEngine.computeMACD(closes, 12, 26, 9);
    const cmf20 = TechnicalEngine.computeCMF(bars, 20);
    const obvRising = FeatureEngine.isOBVRising(bars, 20);
    const pocketPivot = TechnicalEngine.detectPocketPivot(bars);
    const nr7 = FeatureEngine.detectNR7(bars);
    const insideBar = FeatureEngine.detectInsideBar(bars);
    const vcp = PatternEngine.detectVCP(bars);
    const flatBase = PatternEngine.detectFlatBase(bars);
    const ascTriangle = PatternEngine.detectAscendingTriangle(bars);
    const candleQuality = TechnicalEngine.candleQualityScore(bars.slice(-5));
    const hasRecentGapDown = TechnicalEngine.hasRecentGapDown(bars, 5, 0.03);
    const relVol = FeatureEngine.computeRelativeVolume(bars, 20);
    const rs66 = benchmarkBars?.length ? relativePerformance(bars, benchmarkBars, 66) : null;
    const brief = priceResearch(ticker, bars, benchmarkBars);

    const dayRange = last.high - last.low;
    const closeStrength = dayRange > 0 ? (last.close - last.low) / dayRange : 0.5;
    const dailyReturnPct = prev ? ((last.close / prev.close) - 1) * 100 : 0;

    // Detected Murphy / Institutional Chart Patterns
    const patterns = [];
    if (vcp.isVCP) patterns.push('VCP Contraction');
    if (ascTriangle.isAscendingTriangle) patterns.push('Ascending Triangle');
    if (flatBase.isFlatBase) patterns.push('Flat Base');
    if (nr7) patterns.push('NR7 Breakout Coil');
    if (insideBar.isInsideBar) patterns.push('Inside Bar');
    if (pocketPivot.isPocketPivot) patterns.push('Pocket Pivot');
    if (macd && macd.macd > macd.signal && macd.histogram > 0) patterns.push('MACD Bullish Expansion');

    // Murphy Principles Checklist (8 checks)
    const checklist = [
        { rule: 'Primary Trend (Close > SMA20 > SMA50)', passed: assessment.direction === 'Uptrend' },
        { rule: 'Long-Term Secular Support (Close > SMA200)', passed: sma200 ? last.close > sma200 : (sma50 ? last.close > sma50 : false) },
        { rule: 'Trend Strength ADX(14) >= 20 (Non-Chop)', passed: adx14 != null ? adx14 >= 20 : false },
        { rule: 'MACD Momentum (MACD > Signal & Histogram > 0)', passed: Boolean(macd && macd.macd > macd.signal && macd.histogram > 0) },
        { rule: 'Volume Confirms Trend (OBV Rising or CMF > 0)', passed: obvRising || cmf20 > 0.02 },
        { rule: 'Strong Close Position (>= 60% of day range)', passed: closeStrength >= 0.60 && dailyReturnPct >= -1.5 },
        { rule: 'Outperforming Market (66d RS >= 1.00 vs NIFTY 50)', passed: rs66 != null ? rs66 >= 1.0 : true },
        { rule: 'Pre-Breakout Coil or Healthy RSI (45–74)', passed: (nr7 || insideBar.isInsideBar || vcp.isVCP || flatBase.isFlatBase || pocketPivot.isPocketPivot) || (rsi14 >= 45 && rsi14 <= 74) }
    ];

    const bullishVotes = assessment.metrics.filter(m => m.vote > 0).length;
    const bearishVotes = assessment.metrics.filter(m => m.vote < 0).length;

    let bullScore = 0;
    // 1. Multi-MA Trend Structure (max 28)
    if (assessment.direction === 'Uptrend') bullScore += 24;
    else if (assessment.direction === 'Mixed') bullScore += 8 + bullishVotes * 5;
    else bullScore += 2;
    if (sma200 && last.close > sma200 && sma50 && sma50 > sma200) bullScore += 4;

    // 2. Breakout Proximity & Chart Patterns (max 20)
    const distToRes = (assessment.resistance - last.close) / last.close;
    if (last.close >= assessment.resistance) bullScore += 12;
    else if (distToRes <= 0.03) bullScore += 10;
    else if (sma20 && last.close > sma20) bullScore += 6;
    if (vcp.isVCP || ascTriangle.isAscendingTriangle || flatBase.isFlatBase) bullScore += 5;
    if (nr7 || insideBar.isInsideBar) bullScore += 3;

    // 3. Momentum Oscillators: MACD + RSI (max 14)
    if (macd && macd.macd > macd.signal) bullScore += macd.histogram > 0 ? 8 : 5;
    if (rsi14 >= 48 && rsi14 <= 72) bullScore += 6;
    else if (rsi14 > 72 && rsi14 <= 78) bullScore += 3;
    else if (rsi14 > 78) bullScore -= 5; // Overbought mean-reversion penalty

    // 4. Volume Precedes Price: OBV, CMF, Pocket Pivot, RelVol (max 16)
    if (obvRising) bullScore += 5;
    if (cmf20 > 0.05) bullScore += 4;
    else if (cmf20 > 0) bullScore += 2;
    if (pocketPivot.isPocketPivot) bullScore += 4;
    if (relVol >= 1.2) bullScore += 3;

    // 5. Relative Strength vs Benchmark + 5-Session Hit Rate + Closing Strength (max 22)
    if (rs66 != null) {
        if (rs66 >= 1.06) bullScore += 10;
        else if (rs66 >= 1.0) bullScore += 6;
        else if (rs66 >= 0.95) bullScore += 2;
    } else {
        bullScore += 4;
    }
    const hitRate = assessment.confidence?.rate;
    if (hitRate != null) {
        if (hitRate >= 0.55) bullScore += 6;
        else if (hitRate >= 0.48) bullScore += 4;
    } else {
        bullScore += 2;
    }
    if (closeStrength >= 0.70) bullScore += 6;
    else if (closeStrength >= 0.50) bullScore += 3;

    // Penalties for broken closes / falling knives / overextension + ADX + Sharpe-Momentum
    const atrPct = atr20 / Math.max(1, last.close);
    const lenC = closes.length;
    const ret3m = lenC >= 64 ? (last.close / closes[lenC - 64]) - 1 : 0;
    const ret6m = lenC >= 127 ? (last.close / closes[lenC - 127]) - 1 : ret3m;
    const ret12_1 = lenC >= 252 ? (closes[lenC - 22] / closes[lenC - 252]) - 1 : ret6m;
    const sharpeMom = round2((0.45 * ret6m + 0.35 * ret3m + 0.20 * ret12_1) / Math.max(0.01, atrPct));

    if (dailyReturnPct <= -3.5 || (closeStrength < 0.25 && dailyReturnPct < -2.0)) bullScore -= 18;
    if (hasRecentGapDown) bullScore -= 6;
    if (sma20 && (last.close - sma20) > 2.8 * atr20) bullScore -= 8;
    if (adx14 != null) {
        if (adx14 >= 25) bullScore += 5;
        else if (adx14 >= 20) bullScore += 3;
        else if (adx14 < 14) bullScore -= 4;
    }
    if (sharpeMom >= 6) bullScore += 5;
    else if (sharpeMom >= 3) bullScore += 3;
    else if (sharpeMom < 0) bullScore -= 3;

    let bearScore = 0;
    if (assessment.direction === 'Downtrend') bearScore += 30;
    else if (assessment.direction === 'Mixed') bearScore += 8 + bearishVotes * 5;
    if (sma200 && last.close < sma200) bearScore += 6;
    if (macd && macd.macd < macd.signal && macd.histogram < 0) bearScore += 10;
    if (!obvRising && cmf20 < -0.05) bearScore += 10;
    if (last.close <= assessment.support * 1.02) bearScore += 10;
    if (rs66 != null && rs66 < 0.94) bearScore += 12;
    if (closeStrength <= 0.25 && dailyReturnPct < -1.5) bearScore += 10;
    if (rsi14 >= 28 && rsi14 <= 46) bearScore += 6;
    if (hitRate != null && assessment.direction === 'Downtrend' && hitRate >= 0.50) bearScore += 8;
    if (adx14 != null) {
        if (adx14 >= 22) bearScore += 5;
        else if (adx14 < 14) bearScore -= 4;
    }
    if (dailyReturnPct >= 3.5 && closeStrength >= 0.70) bearScore -= 15;

    return {
        direction: assessment.direction,
        bullScore: clamp(round1(bullScore)),
        bearScore: clamp(round1(bearScore)),
        lastClose: last.close,
        asOf: last.date,
        dailyReturnPct: round1(dailyReturnPct),
        closeStrengthPct: round1(closeStrength * 100),
        candleQuality: round1(candleQuality),
        atr20: round2(atr20),
        adx14: adx14 != null ? round1(adx14) : null,
        sharpeMom,
        rsi14: round1(rsi14),
        macdHistogram: macd ? round2(macd.histogram) : null,
        cmf20: round2(cmf20),
        obvRising,
        relVol: round2(relVol),
        rs66: rs66 != null ? Number(rs66.toFixed(3)) : null,
        sma20: sma20 ? round2(sma20) : null,
        sma50: sma50 ? round2(sma50) : null,
        sma200: sma200 ? round2(sma200) : null,
        support: round2(assessment.support),
        resistance: round2(assessment.resistance),
        last10Low: round2(Math.min(...bars.slice(-10).map(b => b.low))),
        last10High: round2(Math.max(...bars.slice(-10).map(b => b.high))),
        patterns,
        checklist,
        checklistPassed: checklist.filter(c => c.passed).length,
        metrics: assessment.metrics,
        confidence: assessment.confidence,
        observations: brief?.observations ?? [],
        stance: assessment.stance
    };
}

/**
 * Benjamin Graham — The Intelligent Investor (Ch. 14 & Ch. 15)
 * Evaluates Graham's 7 Enterprising/Defensive Quantitative Criteria alongside
 * Earnings Power, Cash Conversion, and Margin of Safety vs sqrt(22.5 * EPS * BVPS).
 */
export function scoreGrahamFundamentals(lastClose, financials, valuation) {
    const metrics = financials?.metrics ?? null;
    const baseScore = Number.isFinite(financials?.score) ? financials.score : 50;
    const ref = valuation?.reference ?? null;
    const marginOfSafety = ref && ref > 0 ? 1 - lastClose / ref : null;
    const periods = valuation?.periods ?? [];
    const allPositiveEps = periods.length === 3 && periods.every(p => Number.isFinite(p.eps) && p.eps > 0);
    const epsGrew3Y = periods.length === 3 && Number.isFinite(periods[0]?.eps) && Number.isFinite(periods[2]?.eps) && periods[0].eps > periods[2].eps;
    const peTimesPb = Number.isFinite(metrics?.peRatio) && Number.isFinite(metrics?.priceToBook)
        ? round1(metrics.peRatio * metrics.priceToBook)
        : null;
    const isFinancial = Boolean(valuation?.financialSector);

    // Graham's Intelligent Investor Quantitative Checklist
    const checklist = [
        { rule: 'Strong Current Liquidity (Current Ratio >= 1.5x or Financial)', passed: isFinancial || (Number.isFinite(metrics?.currentRatio) && metrics.currentRatio >= 1.5) },
        { rule: 'Conservative Leverage (Debt/Equity < 1.0 or Financial)', passed: isFinancial || (Number.isFinite(metrics?.debtToEquity) && metrics.debtToEquity < 1.0) },
        { rule: '3-Year Earnings Stability (All 3 Annual EPS > 0)', passed: allPositiveEps },
        { rule: 'Multi-Year Earnings Growth (Latest EPS > 3Y Prior)', passed: epsGrew3Y || (Number.isFinite(metrics?.epsGrowth) && metrics.epsGrowth > 0.05) },
        { rule: 'Moderate P/E Valuation (0 < P/E <= 25)', passed: Number.isFinite(metrics?.peRatio) && metrics.peRatio > 0 && metrics.peRatio <= 25 },
        { rule: 'Graham P/E × P/B Rule (<= 22.5 ideal, <= 35 defensive)', passed: peTimesPb !== null && peTimesPb > 0 && peTimesPb <= 35 },
        { rule: 'Margin of Safety >= 0% vs Graham Intrinsic Value', passed: marginOfSafety !== null && marginOfSafety >= 0 }
    ];

    let bullScore = baseScore * 0.55;
    // Margin of Safety (max +25)
    if (marginOfSafety !== null) {
        if (marginOfSafety >= 0.30) bullScore += 25;
        else if (marginOfSafety >= 0.15) bullScore += 18;
        else if (marginOfSafety >= 0) bullScore += 11;
        else if (marginOfSafety >= -0.35) bullScore += 3;
        else bullScore -= 12;
    }
    // Graham P/E * P/B <= 22.5 rule & stability
    if (peTimesPb !== null) {
        if (peTimesPb <= 22.5) bullScore += 10;
        else if (peTimesPb <= 35) bullScore += 5;
        else if (peTimesPb > 70) bullScore -= 6;
    }
    if (allPositiveEps) bullScore += 5;
    if (epsGrew3Y) bullScore += 4;
    if (valuation?.cashConversion != null && valuation.cashConversion >= 1.0) bullScore += 5;
    if (valuation?.interestCoverage != null && valuation.interestCoverage >= 4.0) bullScore += 4;

    let bearScore = (100 - baseScore) * 0.55;
    if (marginOfSafety !== null && marginOfSafety < -0.50) bearScore += 22;
    if (peTimesPb !== null && peTimesPb > 70) bearScore += 10;
    if (metrics?.revenueGrowth != null && metrics.revenueGrowth < 0) bearScore += 10;
    if (metrics?.epsGrowth != null && metrics.epsGrowth < 0) bearScore += 10;

    return {
        bullScore: clamp(round1(bullScore)),
        bearScore: clamp(round1(bearScore)),
        fundamentalScore: financials?.score ?? null,
        grahamReference: ref ? round2(ref) : null,
        marginOfSafetyPct: marginOfSafety !== null ? round1(marginOfSafety * 100) : null,
        peTimesPb,
        allPositiveEps,
        epsGrew3Y,
        normalizedEps: valuation?.normalized ? round2(valuation.normalized) : null,
        bookValue: valuation?.bookValue ? round2(valuation.bookValue) : null,
        latestQuarter: valuation?.latestQuarter ?? null,
        sector: valuation?.sector ?? null,
        earningsDates: financials?.earningsDates ?? [],
        interestCoverage: valuation?.interestCoverage ? round2(valuation.interestCoverage) : null,
        cashConversion: valuation?.cashConversion ? round2(valuation.cashConversion) : null,
        roePct: Number.isFinite(metrics?.roe) ? round1(metrics.roe * 100) : null,
        revenueGrowthPct: Number.isFinite(metrics?.revenueGrowth) ? round1(metrics.revenueGrowth * 100) : null,
        epsGrowthPct: Number.isFinite(metrics?.epsGrowth) ? round1(metrics.epsGrowth * 100) : null,
        peRatio: Number.isFinite(metrics?.peRatio) ? round1(metrics.peRatio) : null,
        priceToBook: Number.isFinite(metrics?.priceToBook) ? round2(metrics.priceToBook) : null,
        debtToEquity: Number.isFinite(metrics?.debtToEquity) ? round2(metrics.debtToEquity) : null,
        currentRatio: Number.isFinite(metrics?.currentRatio) ? round2(metrics.currentRatio) : null,
        checklist,
        checklistPassed: checklist.filter(c => c.passed).length,
        reasons: valuation?.reasons ?? []
    };
}

export function buildTradeLevels({
    direction,
    lastClose,
    atr20,
    resistance,
    support,
    last10Low,
    last10High,
    capital = DEFAULT_CAPITAL
}) {
    const safeAtr = Math.max(lastClose * 0.01, Math.min(lastClose * 0.05, atr20 || lastClose * 0.02));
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

async function resolveCandidateTickers() {
    const tickers = new Set();
    // Always prioritize verified blue-chip & liquid NSE F&O leaders first
    for (const sym of CORE_LIQUID_WATCHLIST) {
        tickers.add(sym);
    }
    const current = equityPickScheduler.status().result;
    if (current) {
        const buckets = [
            ...(current.investment?.bullish ?? []),
            ...(current.investment?.bearish ?? []).slice(0, 8),
            ...(current.intraday?.bullish ?? []).filter(r => r.price >= 50 && (r.turnoverCrore ?? 0) >= 25).slice(0, 8),
            ...(current.intraday?.bearish ?? []).filter(r => r.price >= 50 && (r.turnoverCrore ?? 0) >= 25).slice(0, 8)
        ];
        for (const item of buckets) {
            if (tickers.size >= 70) break;
            if (item?.ticker && item.ticker.endsWith('.NS')) tickers.add(item.ticker);
        }
    }
    return [...tickers].slice(0, 70);
}

export async function listPreMarketDates(directory = PREMARKET_DIR) {
    try {
        return (await readdir(directory))
            .filter(name => DATE_FILE_RE.test(name))
            .map(name => name.slice(0, 10))
            .sort()
            .reverse();
    } catch (e) {
        if (e.code === 'ENOENT') return [];
        throw e;
    }
}

export async function readPreMarketReport(day, directory = PREMARKET_DIR) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return null;
    try {
        return JSON.parse(await readFile(join(directory, `${day}.json`), 'utf8'));
    } catch (e) {
        if (e.code === 'ENOENT') return null;
        throw e;
    }
}

export async function writePreMarketReport(report, directory = PREMARKET_DIR) {
    await mkdir(directory, { recursive: true });
    const target = join(directory, `${report.forDate}.json`);
    const tmp = join(directory, `${randomUUID()}.tmp`);
    try {
        await writeFile(tmp, JSON.stringify(report, null, 2), 'utf8');
        await rename(tmp, target);
    } finally {
        await unlink(tmp).catch(e => { if (e.code !== 'ENOENT') throw e; });
    }
    return report;
}

export function assessMarketRegime(benchmarkBars = []) {
    if (!benchmarkBars.length) {
        return { state: 'NEUTRAL', benchmarkClose: null, sma20: null, sma50: null, rsi14: null, summary: 'NIFTY 50 benchmark unavailable; neutral sizing applied.' };
    }
    const closes = benchmarkBars.map(b => b.close);
    const lastClose = round2(closes.at(-1));
    const sma20 = FeatureEngine.computeSMA(closes, 20);
    const sma50 = FeatureEngine.computeSMA(closes, 50);
    const rsi14 = FeatureEngine.computeRSI(closes, 14);
    let state = 'NEUTRAL';
    let summary = 'NIFTY 50 mixed near short/medium averages; prioritize A-grade setups & strict stops.';
    if (sma20 && sma50 && lastClose > sma50 && sma20 > sma50) {
        state = 'BULLISH';
        summary = 'NIFTY 50 above rising 20 & 50 DMA — favorable tailwind for long momentum & breakout setups.';
    } else if (sma20 && sma50 && lastClose < sma50 && sma20 < sma50) {
        state = 'BEARISH';
        summary = 'NIFTY 50 below 20 & 50 DMA — defensive regime; prioritize relative-strength hedges or short breakdowns.';
    }
    return {
        state,
        benchmarkClose: lastClose,
        sma20: sma20 ? round2(sma20) : null,
        sma50: sma50 ? round2(sma50) : null,
        rsi14: rsi14 != null ? round1(rsi14) : null,
        summary
    };
}

export function selectDiversifiedTopN(items = [], cap = 10, maxPerSector = MAX_PER_SECTOR) {
    const selected = [];
    const overflow = [];
    const counts = new Map();
    for (const item of items) {
        const key = String(item.sector || 'NSE Equity').trim().toLowerCase() || 'nse equity';
        const used = counts.get(key) || 0;
        if (selected.length < cap && used < maxPerSector) {
            selected.push(item);
            counts.set(key, used + 1);
        } else {
            overflow.push(item);
        }
    }
    for (const item of overflow) {
        if (selected.length >= cap) break;
        selected.push(item);
    }
    return selected.slice(0, cap);
}

function buildPreMarketCandidate(cand, side, news, forDate, capital, regimeState) {
    const mScore = side === 'SHORT' ? cand.murphy.bearScore : cand.murphy.bullScore;
    const gScore = side === 'SHORT' ? cand.graham.bearScore : cand.graham.bullScore;
    const alignedNewsScore = side === 'SHORT' ? (100 - news.newsScore) : news.newsScore;

    const upcomingEarnings = (cand.graham.earningsDates || []).find(d => {
        const days = (Date.parse(d) - Date.parse(forDate)) / 86_400_000;
        return days >= 0 && days <= 3;
    });
    const eventAdjustment = upcomingEarnings ? -5 : 0;
    const regimeBonus =
        (side === 'LONG' && regimeState === 'BULLISH') || (side === 'SHORT' && regimeState === 'BEARISH') ? 2
        : (side === 'LONG' && regimeState === 'BEARISH') || (side === 'SHORT' && regimeState === 'BULLISH') ? -2
        : 0;

    const compositeScore = clamp(round1(0.40 * mScore + 0.35 * gScore + 0.25 * alignedNewsScore + eventAdjustment + regimeBonus));
    const levels = buildTradeLevels({
        direction: side,
        lastClose: cand.murphy.lastClose,
        atr20: cand.murphy.atr20,
        resistance: cand.murphy.resistance,
        support: cand.murphy.support,
        last10Low: cand.murphy.last10Low,
        last10High: cand.murphy.last10High,
        capital
    });

    const topPattern = cand.murphy.patterns[0];
    const setupLabel = side === 'SHORT'
        ? (cand.graham.bearScore >= 60 ? 'Murphy Breakdown + Graham Overvalued' : 'Murphy Breakdown Momentum')
        : topPattern
            ? `${topPattern} + Graham Value`
            : cand.graham.marginOfSafetyPct != null && cand.graham.marginOfSafetyPct > 10
                ? 'Graham Margin of Safety + Trend'
                : 'Murphy Momentum + Quality';

    return {
        ticker: cand.ticker,
        symbol: cand.symbol,
        name: cand.name,
        venue: cand.venue,
        isin: cand.isin,
        sector: cand.graham.sector || 'NSE Equity',
        side,
        compositeScore,
        murphyScore: mScore,
        grahamScore: gScore,
        newsScore: alignedNewsScore,
        setupType: setupLabel,
        horizon: side === 'SHORT' ? 'Intraday Momentum (Exit 15:18 IST)' : 'Intraday / 1–5 Sessions Swing',
        earningsWarning: upcomingEarnings ? `Upcoming earnings estimated on ${upcomingEarnings}` : null,
        lastClose: cand.murphy.lastClose,
        dataAsOf: cand.murphy.asOf,
        ...levels,
        atr20: cand.murphy.atr20,
        invalidation: side === 'SHORT'
            ? `Close or spike above ₹${levels.stopLoss} invalidates breakdown.`
            : `Drop below ₹${levels.stopLoss} (structural 10d support / 1.5× ATR20) invalidates setup.`,
        murphy: cand.murphy,
        graham: cand.graham,
        news
    };
}

export async function generatePreMarketTop10({
    forDate = indiaDay(Date.now()),
    supabase = null,
    capital = DEFAULT_CAPITAL,
    force = false,
    directory = PREMARKET_DIR
} = {}) {
    if (!force) {
        const existing = await readPreMarketReport(forDate, directory);
        if (existing) return existing;
    }

    const benchmarkSeries = await loadSeries('^NSEI', supabase).catch(() => null);
    const benchmarkBars = (benchmarkSeries?.rows ?? []).filter(b => b.date < forDate);
    const marketRegime = assessMarketRegime(benchmarkBars);
    const tickers = await resolveCandidateTickers();

    const evaluated = [];
    for (let i = 0; i < tickers.length; i += 7) {
        const batch = tickers.slice(i, i + 7);
        const items = await Promise.all(batch.map(async (ticker) => {
            try {
                const [series, listing, financials, annual] = await Promise.all([
                    loadSeries(ticker, supabase).catch(() => null),
                    lookupEquity(ticker).catch(() => null),
                    FundamentalEngine.scoreFundamentals(ticker),
                    annualAccounts(ticker)
                ]);
                const bars = (series?.rows ?? []).filter(b => b.date < forDate);
                if (bars.length < 55) return null;

                const murphy = scoreMurphyTechnicals(ticker, bars, benchmarkBars);
                if (!murphy) return null;

                const valuation = valueResearch(financials, annual);
                const graham = scoreGrahamFundamentals(murphy.lastClose, financials, valuation);

                const cleanPrice = murphy.lastClose >= 50 && Math.abs(murphy.dailyReturnPct) < 8.5 && murphy.relVol <= 10;
                const bullEligible = cleanPrice
                    && murphy.direction !== 'Downtrend'
                    && murphy.bullScore >= 52
                    && !(murphy.dailyReturnPct <= -3.5 && murphy.closeStrengthPct < 35);
                const bearEligible = cleanPrice
                    && murphy.direction !== 'Uptrend'
                    && murphy.bearScore >= 40
                    && murphy.rsi14 <= 56
                    && !(murphy.dailyReturnPct >= 3.5 && murphy.closeStrengthPct > 70);

                return {
                    ticker,
                    symbol: listing?.symbol || ticker.replace(/\.(NS|BO)$/, ''),
                    name: listing?.name || ticker.replace(/\.(NS|BO)$/, ''),
                    venue: listing?.venue || (ticker.endsWith('.BO') ? 'BSE' : 'NSE'),
                    isin: listing?.isin || null,
                    bullEligible,
                    bearEligible,
                    bullPre: bullEligible ? round1(0.55 * murphy.bullScore + 0.45 * graham.bullScore) : -1,
                    bearPre: bearEligible ? round1(0.55 * murphy.bearScore + 0.45 * graham.bearScore) : -1,
                    murphy,
                    graham
                };
            } catch {
                return null;
            }
        }));
        evaluated.push(...items.filter(Boolean));
    }

    const bullFinalists = evaluated
        .filter(c => c.bullEligible)
        .sort((a, b) => b.bullPre - a.bullPre)
        .slice(0, 15);
    const bearFinalists = evaluated
        .filter(c => c.bearEligible)
        .sort((a, b) => b.bearPre - a.bearPre)
        .slice(0, 15);

    const newsByTicker = new Map();
    const uniqueFinalists = new Map();
    for (const cand of [...bullFinalists, ...bearFinalists]) {
        if (!uniqueFinalists.has(cand.ticker)) uniqueFinalists.set(cand.ticker, cand);
    }
    const finalistList = [...uniqueFinalists.values()];
    for (let i = 0; i < finalistList.length; i += 4) {
        const batch = finalistList.slice(i, i + 4);
        await Promise.all(batch.map(async (cand) => {
            const news = await analyzeThreeTierNews(cand.ticker, cand.graham.sector, '', cand.name);
            newsByTicker.set(cand.ticker, news);
        }));
    }

    const sortComposite = (a, b) => b.compositeScore - a.compositeScore || b.grahamScore - a.grahamScore || b.murphyScore - a.murphyScore;

    const enrichedBull = bullFinalists
        .map(cand => buildPreMarketCandidate(cand, 'LONG', newsByTicker.get(cand.ticker), forDate, capital, marketRegime.state))
        .sort(sortComposite);
    const enrichedBear = bearFinalists
        .map(cand => buildPreMarketCandidate(cand, 'SHORT', newsByTicker.get(cand.ticker), forDate, capital, marketRegime.state))
        .sort(sortComposite);

    const bullish = selectDiversifiedTopN(enrichedBull, 10, MAX_PER_SECTOR).map((item, idx) => ({ rank: idx + 1, ...item }));
    const bearish = selectDiversifiedTopN(enrichedBear, 10, MAX_PER_SECTOR).map((item, idx) => ({ rank: idx + 1, ...item }));

    // Overall Top 10 picks: prioritize setups aligned with market regime, deduped by ticker, sector-diversified
    const seenOverall = new Set();
    const mergedOverall = [];
    const primaryList = marketRegime.state === 'BEARISH' ? [...bearish, ...bullish] : [...bullish, ...bearish];
    for (const item of primaryList.sort(sortComposite)) {
        if (seenOverall.has(item.ticker)) continue;
        seenOverall.add(item.ticker);
        mergedOverall.push(item);
    }
    const picks = selectDiversifiedTopN(mergedOverall, 10, MAX_PER_SECTOR).map((item, idx) => ({ ...item, rank: idx + 1 }));

    const report = {
        forDate,
        generatedAt: new Date().toISOString(),
        lockedBeforeOpen: true,
        capitalBasis: capital,
        marketRegime,
        methodology: [
            'Murphy (Technical Analysis of the Financial Markets): 20/50/200 SMA alignment, ADX(14) trend filter, MACD(12,26,9), OBV/CMF accumulation, Pocket Pivots, NR7/InsideBar/VCP/FlatBase coils, closing range strength, ATR20 stops, 66d RS vs NIFTY 50, and 5-session Wilson CI.',
            'Graham (The Intelligent Investor): 3-year all-positive EPS stability, EPS growth, Current Ratio >= 1.5x, Debt/Equity < 1.0, P/E <= 25, P/E * P/B <= 35, Graham Intrinsic Value sqrt(22.5 * EPS * BVPS), Margin of Safety, and Cash Conversion.',
            '3-Tier & Cross-Industry News (24h Recency Weighted): Direct company news, sector/industry news, and 6-driver cross-industry spillovers (Crude Oil, RBI/Credit, USD/INR & US Tech, China Metals/Capex, USFDA Pharma, Domestic Consumption/Auto).',
            'Portfolio & Risk Engineering: ^NSEI regime tilt, sector concentration cap (max 2 stocks per sector), and 1.25% fixed-fractional risk sizing capped at ₹60,000 per position on ₹5,00,000 capital.'
        ],
        candidatesEvaluated: evaluated.length,
        bullish,
        bearish,
        picks
    };

    return writePreMarketReport(report, directory);
}

const dynamicEnrichCache = new Map();

export async function enrichDynamicPick(pickRow, { supabase = null, capital = DEFAULT_CAPITAL, includeNews = false } = {}) {
    const cacheKey = `${pickRow.ticker}:${Math.round(pickRow.price * 100)}:${includeNews ? '1' : '0'}`;
    const cached = dynamicEnrichCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.data;

    const direction = pickRow.score < 0 ? 'SHORT' : 'LONG';
    const [series, financials, annual, snap, news] = await Promise.all([
        loadSeries(pickRow.ticker, supabase).catch(() => null),
        FundamentalEngine.scoreFundamentals(pickRow.ticker).catch(() => null),
        annualAccounts(pickRow.ticker).catch(() => []),
        marketSnapshot(pickRow.ticker).catch(() => null),
        includeNews ? analyzeThreeTierNews(pickRow.ticker, '', '', pickRow.name) : Promise.resolve(null)
    ]);

    const bars = series?.rows ?? [];
    const livePrice = snap?.quote?.last || pickRow.price;
    const murphy = bars.length >= 55 ? scoreMurphyTechnicals(pickRow.ticker, bars, []) : null;
    const valuation = financials ? valueResearch(financials, annual) : null;
    const graham = financials ? scoreGrahamFundamentals(livePrice, financials, valuation) : null;

    const atr20 = murphy?.atr20 || round2(livePrice * 0.022);
    const levels = buildTradeLevels({
        direction,
        lastClose: livePrice,
        atr20,
        resistance: murphy?.resistance || livePrice * 1.02,
        support: murphy?.support || livePrice * 0.98,
        last10Low: murphy?.last10Low || livePrice * 0.96,
        last10High: murphy?.last10High || livePrice * 1.04,
        capital
    });

    const data = {
        ...pickRow,
        livePrice,
        quoteStatus: snap?.quote?.status || 'Dynamic Snapshot',
        atr20,
        ...levels,
        invalidation: direction === 'SHORT'
            ? `Close or move above ₹${levels.stopLoss} invalidates short momentum.`
            : `Drop below ₹${levels.stopLoss} invalidates intraday/swing momentum.`,
        murphy,
        graham,
        news
    };

    if (dynamicEnrichCache.size >= 150) dynamicEnrichCache.delete(dynamicEnrichCache.keys().next().value);
    dynamicEnrichCache.set(cacheKey, { data, expires: Date.now() + 55_000 });
    return data;
}

export async function getDynamicLiveTop10({ supabase = null, capital = DEFAULT_CAPITAL, token } = {}) {
    void equityPickScheduler.tick(token);
    const feed = equityPickScheduler.status();
    const report = feed.result;
    if (!report) {
        return {
            running: feed.running,
            phase: feed.phase,
            day: null,
            completedAt: null,
            intradayMode: null,
            refreshIntervalSec: 60,
            bullish: [],
            bearish: [],
            error: feed.error
        };
    }

    const isTradableIntra = (r) => {
        if (!r || !(r.price >= 50) || (r.turnoverCrore != null && r.turnoverCrore < 15)) return false;
        const ev = (r.evidence || []).join(' ');
        const mChange = ev.match(/Previous close\s+([+-]?\d+(?:\.\d+)?)%/i);
        const mLoc = ev.match(/Range position\s+([+-]?\d+(?:\.\d+)?)%/i);
        const chg = mChange ? Math.abs(Number(mChange[1])) : 0;
        const loc = mLoc ? Number(mLoc[1]) : 50;
        // Skip locked upper/lower circuit moves (>=4.8% pinned at session high or low)
        if (chg >= 4.8 && (loc >= 98 || loc <= 2)) return false;
        return true;
    };

    const rawBull = (report.intraday?.bullish ?? []).filter(isTradableIntra);
    const seenBull = new Set(rawBull.map(r => r.ticker));
    const bullFill = rawBull.length < 10
        ? (report.investment?.bullish ?? []).filter(r => r.price >= 50 && !seenBull.has(r.ticker))
        : [];
    const bullCandidates = [...rawBull, ...bullFill].slice(0, 10);

    const rawBearIntra = (report.intraday?.bearish ?? []).filter(isTradableIntra);
    const seenBear = new Set(rawBearIntra.map(r => r.ticker));
    const bearFill = rawBearIntra.length < 10
        ? (report.investment?.bearish ?? []).filter(r => r.price >= 50 && !seenBear.has(r.ticker))
        : [];
    const bearCandidates = [...rawBearIntra, ...bearFill].slice(0, 10);

    async function enrichBatch(rows) {
        const out = [];
        for (let i = 0; i < rows.length; i += 5) {
            const batch = rows.slice(i, i + 5);
            const enriched = await Promise.all(
                batch.map(row => enrichDynamicPick(row, { supabase, capital, includeNews: false }).catch(() => null))
            );
            out.push(...enriched.filter(Boolean));
        }
        return out.map((item, idx) => ({ rank: idx + 1, ...item }));
    }

    const [bullish, bearish] = await Promise.all([
        enrichBatch(bullCandidates),
        enrichBatch(bearCandidates)
    ]);

    return {
        running: feed.running,
        phase: feed.phase,
        day: report.day,
        completedAt: report.completedAt,
        intradayMode: report.intradayMode,
        refreshIntervalSec: 60,
        bullish,
        bearish,
        error: feed.error
    };
}

export function createPreMarketScheduler({
    directory = PREMARKET_DIR,
    clock = Date.now,
    generator = generatePreMarketTop10,
    onPublished = null
} = {}) {
    let pending = null;
    let lastReport = null;
    let lastError = null;
    let timer = null;

    async function tick(options = {}) {
        if (pending) return pending;
        pending = (async () => {
            try {
                const now = clock();
                const day = indiaDay(now);
                const existing = await readPreMarketReport(day, directory);
                if (existing) {
                    lastReport = existing;
                    lastError = null;
                    return existing;
                }
                const local = new Date(now + 330 * 60_000);
                const isWeekend = [0, 6].includes(local.getUTCDay());
                if (isWeekend && !options.force) {
                    const dates = await listPreMarketDates(directory);
                    if (dates.length) {
                        lastReport = await readPreMarketReport(dates[0], directory);
                        return lastReport;
                    }
                }
                const report = await generator({ forDate: day, directory, ...options });
                lastReport = report;
                lastError = null;
                if (onPublished) await onPublished(report);
                return report;
            } catch (e) {
                lastError = e.message;
                throw e;
            } finally {
                pending = null;
            }
        })();
        return pending;
    }

    function start(optionsProvider = () => ({})) {
        if (timer) return;
        void tick(optionsProvider()).catch(() => {});
        timer = setInterval(() => {
            const now = clock();
            const local = new Date(now + 330 * 60_000);
            const mins = local.getUTCHours() * 60 + local.getUTCMinutes();
            if (mins >= 495 && mins <= 555) {
                void tick(optionsProvider()).catch(() => {});
            }
        }, 60_000);
        timer.unref();
    }

    return {
        tick,
        start,
        stop() { clearInterval(timer); timer = null; },
        status() { return { running: Boolean(pending), error: lastError, report: lastReport }; }
    };
}

export const preMarketScheduler = createPreMarketScheduler();
