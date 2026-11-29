import { fullMarket, indiaDay } from '../market/equityResearchMarket.js';
import { FundamentalEngine } from './fundamentalEngine.js';
import { annualAccounts, valueResearch } from './valueResearch.js';

const crore=10_000_000;
const limit=200;
const fundamentals=new Map();
const clamp=x=>Math.max(-1,Math.min(1,x));
const pct=x=>(100*x).toFixed(1)+'%';
const sessionTime=(day,time)=>Date.parse(day+'T'+time+':00+05:30');

export function liquidIssuers(listings,day,cutoff) {
    const byIsin=new Map();
    for (const stock of listings) {
        const q=stock.quote;
        if (!q || q.status==='Last known quote' || !stock.isin || q.last<10 || !(q.volume>0) || indiaDay(q.asOf)!==day) continue;
        const trade=Date.parse(q.asOf);
        if (trade<cutoff || trade<sessionTime(day,'09:15') || trade>sessionTime(day,'16:00')) continue;
        const turnover=q.last*q.volume;
        if (turnover<5*crore || !Number.isFinite(turnover)) continue;
        const old=byIsin.get(stock.isin);
        if (!old || turnover>old.turnover || (turnover===old.turnover && stock.ticker<old.ticker))
            byIsin.set(stock.isin,{...stock,turnover});
    }
    return [...byIsin.values()].sort((a,b)=>b.turnover-a.turnover || a.ticker.localeCompare(b.ticker));
}

function pick(stock,score,evidence) {
    const {ticker,symbol,name,venue,quote,isin,turnover}=stock;
    return {ticker,symbol,name,venue,isin,score:Math.round(score*10)/10,price:quote.last,asOf:quote.asOf,
        source:quote.source,delay:quote.delay,turnoverCrore:turnover/crore,evidence};
}

export function intradayPick(stock,median) {
    const {last,open,prior,high,low,bid,ask}=stock.quote;
    if (![last,open,prior,high,low].every(x=>Number.isFinite(x)&&x>0) ||
        !(high>low) || Math.max(last,open)>high || Math.min(last,open)<low) return null;
    if (bid>0 && ask>0 && (ask<bid || (ask-bid)/last>0.01)) return null;
    const change=last/prior-1, move=last/open-1;
    // Institutional safety: block circuit-locked illiquid spikes/crashes & penny stocks
    const turnover = Number.isFinite(stock.turnover) ? stock.turnover : (last * (stock.quote.volume || 0));
    if (last < 40 || (turnover > 0 && turnover < 15 * crore)) return null;
    if (last >= high * 0.998 && change >= 0.048) return null; // Upper circuit locked
    if (last <= low * 1.002 && change <= -0.048) return null; // Lower circuit locked
    const location=(last-low)/(high-low);
    const score=35*(2*location-1)+30*clamp((last-open)/(high-low))+20*clamp(change/.04)+15*clamp((change-median)/.04);
    if (Math.abs(score)<25 || Math.sign(score)!==Math.sign(move) || Math.sign(score)!==Math.sign(change)) return null;
    return pick(stock,score,['From open '+pct(move),'Previous close '+pct(change),'Range position '+pct(location),
        'Versus liquid-universe median '+pct(change-median)+' pts']);
}

export function investmentPick(stock,financials,valuation,now=Date.now()) {
    const m=financials?.metrics, v=valuation;
    const date=Date.parse(v?.latestQuarter);
    if (!m || v.currency!=='INR' || !Number.isFinite(date) || date>now || now-date>365*86400000 ||
        !(v.reference>0) || ![m.roe,m.revenueGrowth].every(Number.isFinite)) return null;
    const margin=1-stock.quote.last/v.reference;
    const factors=[[40,clamp(margin/.6)],[30,clamp((m.roe-.12)/.15)],[20,clamp((m.revenueGrowth-.06)/.20)]];
    const notes=['Margin of safety '+pct(margin),'ROE '+pct(m.roe),'Revenue growth '+pct(m.revenueGrowth)];
    if (Number.isFinite(m.epsGrowth)) {
        factors.push([10,clamp((m.epsGrowth-.06)/.25)]);
        notes.push('Earnings growth '+pct(m.epsGrowth));
    }
    const score=100*factors.reduce((sum,[weight,value])=>sum+weight*value,0)/factors.reduce((sum,[weight])=>sum+weight,0);
    if (Math.abs(score)<15 || factors.filter(([,value])=>Math.sign(value)===Math.sign(score)).length<2) return null;
    notes.push('Quarter '+v.latestQuarter);
    return pick(stock,score,notes);
}

export function rankSides(rows) {
    const ordered=rows.filter(Boolean).sort((a,b)=>b.score-a.score || b.turnoverCrore-a.turnoverCrore || a.ticker.localeCompare(b.ticker));
    return {bullish:ordered.filter(x=>x.score>0).slice(0,20),
        bearish:ordered.filter(x=>x.score<0).sort((a,b)=>a.score-b.score || b.turnoverCrore-a.turnoverCrore || a.ticker.localeCompare(b.ticker)).slice(0,10)};
}

async function accounts(stock) {
    const saved=fundamentals.get(stock.ticker);
    if (saved?.expires>Date.now()) return saved;
    const [financials,annual]=await Promise.all([FundamentalEngine.scoreFundamentals(stock.ticker),annualAccounts(stock.ticker)]);
    const valuation=valueResearch(financials,annual);
    const entry={financials,valuation,expires:Date.now()+(valuation.reference ? 6*3600000 : 300000)};
    if (fundamentals.size>=1200) fundamentals.delete(fundamentals.keys().next().value);
    fundamentals.set(stock.ticker,entry);
    return entry;
}

export async function runEquityPicks(token,progress=()=>{}) {
    progress('Reading both exchange directories and quotes');
    const all=await fullMarket(token);
    const quotes=all.filter(s=>s.quote && s.quote.status!=='Last known quote');
    if (!['NSE','BSE'].every(venue=>quotes.some(s=>s.venue===venue))) throw new Error('Awaiting usable quotes from both exchanges');
    const now=Date.now(), today=indiaDay(now);
    const session=indiaDay(quotes.reduce((last,s)=>s.quote.asOf>last?s.quote.asOf:last,''));
    if (now-Date.parse(session)>7*86400000) throw new Error('Feeds have no recent session');
    const regularClose=sessionTime(session,'15:30');
    const cutoff=Math.min(now,regularClose)-25*60000;
    const intra=liquidIssuers(all,session,cutoff);
    const changes=intra.map(s=>s.quote.change).filter(Number.isFinite).sort((a,b)=>a-b);
    const mid=Math.floor(changes.length/2);
    const median=changes.length ? (changes[mid]+changes[Math.floor((changes.length-1)/2)])/200 : 0;
    const investment=liquidIssuers(all,session,sessionTime(session,'09:15')).slice(0,limit);
    const stocks=[],intraday=rankSides(intra.map(s=>intradayPick(s,median)));
    let analyzed=0;
    for (let i=0;i<investment.length;i+=4) {
        progress('Checking financial statements '+i+' / '+investment.length);
        const batch=await Promise.all(investment.slice(i,i+4).map(async s=>{
            const a=await accounts(s);
            if (a.valuation.reference && a.financials?.metrics) analyzed++;
            return investmentPick(s,a.financials,a.valuation,now);
        }));
        stocks.push(...batch);
    }
    if (indiaDay(Date.now())!==today) throw new Error('Session changed during the scan');
    if (investment.length && !analyzed) throw new Error('Waiting for company financial data');
    return {day:session,investmentSession:session,completedAt:new Date().toISOString(),
        intradayMode:now>=regularClose?'Closing review':now<sessionTime(today,'09:15')?'Before regular session':'Session observations',
        listings:all.length,quotes:quotes.length,intradayUniverse:intra.length,investmentUniverse:investment.length,
        withValuation:analyzed,intraday,investment:rankSides(stocks)};
}
