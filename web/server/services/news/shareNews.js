import Parser from 'rss-parser';
import YahooFinance from 'yahoo-finance2';
import {lookupEquity} from '../market/equityResearchMarket.js';

const parser=new Parser({customFields:{item:['source']}});
const yahoo=new YahooFinance();
const profiles=new Map(), feeds=new Map();
function cached(map,key,ttl,load) {
    const entry=map.get(key);
    if(entry?.until>Date.now()) return entry.promise;
    if(map.size>=300) map.delete(map.keys().next().value);
    const promise=load().catch(err=>{map.delete(key);throw err;});
    map.set(key,{until:Date.now()+ttl,promise});
    return promise;
}
const exposures=[
    [/bank|financ|insurance/i,'India RBI interest rates','Funding costs and credit demand'],
    [/oil|gas|energy|airline|aviation|paint/i,'Brent crude oil prices','Energy input costs or producer revenue'],
    [/software|technology|IT services/i,'US technology spending OR USD INR','Export demand and currency translation'],
    [/pharma|health|drug/i,'US FDA India pharmaceutical inspections','Regulatory access to export markets'],
    [/metal|mining|steel/i,'China industrial demand metal prices','Commodity demand and selling prices'],
    [/auto|consumer|retail/i,'India consumption inflation rural demand','Household purchasing power'],
    [/real estate|construction/i,'India housing credit interest rates','Financing costs and affordability']
];
const exposureTerms=[
    /\b(RBI|repo|interest rates?|credit growth|monetary policy)\b/i,
    /\b(brent|crude|oil prices?|OPEC)\b/i,
    /\b(rupee|USD.?INR|IT spending|tech spending|technology spending|outsourcing)\b/i,
    /\b(FDA|USFDA|drug inspection|pharma exports?)\b/i,
    /\b(steel|copper|aluminium|iron ore|metal prices?)\b/i,
    /\b(consumption|inflation|rural demand|consumer spending)\b/i,
    /\b(housing credit|home loans?|mortgage|interest rates?)\b/i
];
const words=s=>(s.toLowerCase().match(/[a-z0-9]+/g) || []);
export function selectHeadlines(items,match,seen) {
    const selected=[];
    for(const item of items) {
        const title=item.title.replace(/ - [^-]+$/,'').trim();
        const key=title.toLowerCase();
        if(!match(title) || seen.has(key)) continue;
        seen.add(key);selected.push(item);
        if(selected.length===5) break;
    }
    return selected;
}
async function search(query) {
    const url=new URL('https://news.google.com/rss/search');
    url.search=new URLSearchParams({q:query+' when:7d',hl:'en-IN',gl:'IN',ceid:'IN:en'}).toString();
    const response=await fetch(url,{signal:AbortSignal.timeout(8000)});
    if(!response.ok) throw new Error('Search unavailable');
    const rss=await parser.parseString(await response.text());
    const seen=new Set();
    return rss.items.flatMap(i=>{
        const stamp=Date.parse(i.isoDate || i.pubDate),title=i.title?.trim();
        if(!title || !/^https:\/\//i.test(i.link) || !Number.isFinite(stamp) || stamp>Date.now() || Date.now()-stamp>7*86400000 || seen.has(title)) return [];
        seen.add(title);
        return [{title,link:i.link,date:new Date(stamp).toISOString(),publisher:typeof i.source==='string'?i.source:i.source?._ || title.split(' - ').at(-1)}];
    }).sort((a,b)=>b.date.localeCompare(a.date));
}
export function shareNews(raw) {
    return cached(feeds,raw,60000,async()=>{
        const stock=await lookupEquity(raw);
        if(!stock) throw new Error('Unknown listing');
        const index=stock.ticker==='^NSEI';
        const profile=index?null:await cached(profiles,stock.ticker,6*3600000,()=>yahoo.quoteSummary(stock.ticker,
            {modules:['assetProfile','price']},{validateResult:false,fetchOptions:{signal:AbortSignal.timeout(6000)}})).catch(()=>null);
        const name=(profile?.price?.longName || stock.name || stock.symbol).replace(/\s+(limited|ltd)\.?$/i,'');
        const industry=profile?.assetProfile?.industry || profile?.assetProfile?.sector;
        const exposure=exposures.find(([re])=>re.test(industry || ''));
        const groups=[
            {label:index?'Index':'Company',query:index?'Nifty 50 India':`"${name}" OR "${stock.symbol} shares" India`,reason:name},
            {label:'Industry',query:industry?industry+' India stocks':index?'Indian equity sectors':null,reason:industry || (index?'Indian equity sectors':'Industry classification unavailable')},
            {label:'Indirect exposure',query:exposure?.[1] || 'India interest rates rupee inflation',reason:exposure?.[2] || 'Broad market exposure to rates, inflation and the rupee'}
        ];
        const results=await Promise.all(groups.map(async g=>{
            try {return {...g,items:g.query?await search(g.query):[],failed:false};}
            catch {return {...g,items:[],failed:true};}
        }));
        const seen=new Set(),industryWords=words(industry || 'sector stocks').filter(w=>!['services','general','other','and','specialty'].includes(w));
        const matches=[
            t=>t.toLowerCase().includes(name.toLowerCase()) || words(t).includes(stock.symbol.toLowerCase()) || (index && /nifty/i.test(t)),
            t=>industryWords.some(w=>words(t).includes(w)) || (/technology|software/i.test(industry || '') && /\bIT (sector|stocks|services)|\btech stocks/i.test(t)),
            t=>(exposureTerms[exposures.indexOf(exposure)] || /rupee|interest rate|inflation/i).test(t)
        ];
        return {ticker:stock.ticker,checkedAt:new Date().toISOString(),groups:results.map((g,i)=>({...g,items:selectHeadlines(g.items,matches[i],seen)}))};
    });
}
