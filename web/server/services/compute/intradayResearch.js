import YahooFinance from 'yahoo-finance2';
import { indiaDay } from '../market/equityResearchMarket.js';

const yahoo = new YahooFinance();
const cache = new Map();
const barMs = 5*60000;

export async function fetchIntraday5mCandles(item) {
    const key = item.key;
    const saved = cache.get(key);
    if (saved?.until > Date.now()) return saved.series;
    let series,source;
    try {
        const url='https://api.upstox.com/v3/historical-candle/intraday/'+encodeURIComponent(item.key)+'/minutes/5';
        const r=await fetch(url,{signal:AbortSignal.timeout(6500)});
        if (!r.ok) throw new Error('Intraday candles unavailable');
        const data=await r.json();
        series=(data.data?.candles ?? []).map(([date,open,high,low,close,volume])=>({date,open,high,low,close,volume}));
        if (!series.length) throw new Error('No intraday candles');
        source='Upstox';
    } catch {
        const res=await yahoo.chart(item.ticker,{period1:new Date(Date.now()-5*86400000),interval:'5m'},
            {validateResult:false,fetchOptions:{signal:AbortSignal.timeout(7000)}});
        if(res.meta?.symbol!==item.ticker) throw new Error('Candle instrument mismatch');
        series=res.quotes;
        source='Yahoo Finance';
    }
    if(cache.size>=300) cache.delete(cache.keys().next().value);
    const result={series,source};
    cache.set(key,{series:result,until:Date.now()+45000});
    return result;
}

const validBar = b => [b.open,b.high,b.low,b.close].every(p=>Number.isFinite(p) && p>0) &&
    b.high>=Math.max(b.close,b.open) && b.low<=Math.min(b.close,b.open);

export function sessionPatterns(quote, series, daily, volumeFromBars=false) {
    if (!quote) return null;
    const asOf = Date.parse(quote.asOf);
    const day = indiaDay(asOf);
    const openTime = Date.parse(day+'T09:15:00+05:30');
    const closeTime = Date.parse(day+'T15:30:00+05:30');
    const cutoff = Math.min(asOf, closeTime);
    const byTime = new Map();
    for (const b of series) {
        const time = new Date(b.date).getTime();
        if (time>=openTime && time+barMs<=cutoff && (time-openTime)%barMs===0 &&
            validBar(b)) byTime.set(time,b);
    }
    const sorted=[...byTime.entries()].sort(([a],[b])=>a-b);
    const first = [0,1,2].map(i=>byTime.get(openTime+i*barMs));
    const opening = first.every(Boolean) ? {high:Math.max(...first.map(b=>b.high)),low:Math.min(...first.map(b=>b.low))} : null;
    const expected = Math.max(0,Math.floor((cutoff-openTime)/barMs));
    const complete = sorted.length>0 && sorted.length===expected;
    const bars=sorted.map(([,b])=>b);
    const volume = bars.reduce((sum,b)=>sum+b.volume,0);
    const validVolume=complete && bars.every(b=>Number.isFinite(b.volume)&&b.volume>=0);
    const sessionVolume=volumeFromBars ? (validVolume ? volume : null) : quote.volume;
    const vwap = validVolume && volume>0 ?
        bars.reduce((sum,b)=>sum+b.volume*(b.high+b.low+b.close)/3,0)/volume : null;
    const prior = daily.filter(b=>b.date<day).slice(-20);
    const levels = prior.length===20 && asOf-Date.parse(prior.at(-1).date)<7*86400000 ?
        {high:Math.max(...prior.map(b=>b.high)),low:Math.min(...prior.map(b=>b.low))} : null;
    const position = ref => !ref ? null : quote.last>ref.high ? 'Above resistance' : quote.last<ref.low ? 'Below support' : 'Inside range';
    const avgVolume=levels && prior.every(b=>b.volume>=0 && Number.isFinite(b.volume)) ?
        prior.reduce((sum,b)=>sum+b.volume,0)/20 : 0;
    return {session:day,opening,openingSignal:position(opening),levels,dailySignal:position(levels),vwap,
        volumeVsFullDay:avgVolume>0 && Number.isFinite(sessionVolume) ? sessionVolume/avgVolume : null,
        bars:bars.length,expected,barsThrough:bars.length ? new Date(sorted.at(-1)[0]+barMs).toISOString():null};
}

export function latestSession(quote, series, source, daily, now=Date.now()) {
    const eligible=series.filter(b=>{
        const t=new Date(b.date).getTime();
        if (!Number.isFinite(t) || t+barMs>now || !validBar(b)) return false;
        const start=Date.parse(indiaDay(t)+'T09:15:00+05:30');
        return t>=start && t+barMs<=start+75*barMs && (t-start)%barMs===0;
    }).sort((a,b)=>new Date(a.date)-new Date(b.date));
    const last=eligible.at(-1);
    const end=last && new Date(last.date).getTime()+barMs;
    const useCandle=Boolean(last && (!quote || end>Date.parse(quote.asOf)));
    const reference=useCandle ? {asOf:new Date(end).toISOString(),last:last.close} : quote;
    if (!reference) return null;
    const study=sessionPatterns(reference,eligible,daily,useCandle);
    return {...study,source,referenceAsOf:reference.asOf,referencePrice:reference.last,
        referenceKind:useCandle ? 'Five-minute close' : 'Last trade',lastBarClose:last && indiaDay(last.date)===study.session ? last.close:null};
}

export async function intradayResearch(item,daily) {
    const [bars,history]=await Promise.all([fetchIntraday5mCandles(item).catch(()=>({series:[],source:null})),daily]);
    return latestSession(item.quote,bars.series,bars.source,history);
}
