import { useState } from 'react';
import { TrendAssessment, type Assessment } from './TrendAssessment';
import { CurrentAnalysis, EquityMarket, useResearchFeed, type ValueStudy } from './EquityMarket';
import { ListingSearch } from './ListingSearch';
import { EquityPicks } from './EquityPicks';
import { ResearchModelsPanel } from './ResearchModelsPanel';
import {ShareNews} from './ShareNews';

interface Brief {
    symbol: string;
    asOf: string | null;
    sessions: number;
    source: string;
    sourceUrl: string | null;
    stale: boolean;
    benchmarkSource?: string;
    filingsStatus: string | null;
    documents: {title:string; url:string; source:string; date:string; excerpt?:string}[];
    financials: Record<string, number | null> | null;
    observations: {label: string; text: string}[];
    assessment: Assessment | null;
    valuation: ValueStudy | null;
    earningsDates: string[];
}

export function ResearchBrief() {
    const [input, setInput] = useState('^NSEI');
    const [query,setQuery]=useState('^NSEI');
    const [view,setView]=useState('Pre-Market Top 10');
    const [panel,setPanel]=useState('Trade setup');
    const {data:brief,error}=useResearchFeed<Brief>('/api/research/brief/'+encodeURIComponent(query),300000);
    const select=(ticker:string)=>{setInput(ticker);setQuery(ticker);setView('Stock research');setPanel('Trade setup');};
    const buttons=(names:string[],active:string,choose:(s:string)=>void)=><div className="my-4 flex flex-wrap gap-2">{names.map(n=><button key={n} aria-pressed={active===n} onClick={()=>choose(n)} className={'rounded-lg border px-4 py-2 text-sm font-semibold '+(active===n?'border-cyan-600 bg-cyan-950 text-cyan-200':'border-slate-800 text-slate-400 hover:text-white')}>{n}</button>)}</div>;
    return <>{buttons(['Pre-Market Top 10','Dynamic Live (30m)','Stock research','Model picks','Exchange board'],view,setView)}
    {view==='Pre-Market Top 10'?<ResearchModelsPanel mode="premarket" onSelectBrief={select}/>:
    view==='Dynamic Live (30m)'?<ResearchModelsPanel mode="dynamic" onSelectBrief={select}/>:
    view==='Exchange board'?<EquityMarket onSelect={select}/>:view==='Model picks'?<EquityPicks onSelect={select}/>:
    <section aria-labelledby="price-research-title" className="mb-6 rounded-2xl border border-slate-800 bg-[#0a0a0a] p-5">
        <h2 id="price-research-title" className="text-lg font-bold text-white">Price research</h2>
        <form className="my-3 flex flex-wrap items-end gap-2" onSubmit={e => {
            e.preventDefault();
            if (input.trim()) setQuery(input.trim().toUpperCase());
        }}>
            <div className="text-xs text-slate-400">Company name, NSE or BSE ticker, or ^NSEI
                <ListingSearch className="mt-1 block rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                    label="NSE ticker, BSE ticker or company name" value={input} onChange={setInput} onSelect={select}/>
            </div>
            <button className="rounded-lg bg-cyan-900 px-4 py-2 text-sm text-white" type="submit">Analyze</button>
        </form>
        {buttons(['Trade setup','Session & valuation','News & filings'],panel,setPanel)}
        <CurrentAnalysis ticker={query} compact={panel!=='Session & valuation'} valuation={brief?.valuation}/>
        {panel==='News & filings' && <ShareNews ticker={query}/>}
        {error && <p role="alert" className="text-amber-400">{error}</p>}
        {!brief
            ? !error && <p role="status" className="text-sm text-slate-400">Reading daily prices for {query}…</p>
            : <>
                <h3 className="font-semibold text-white">{brief.symbol === '^NSEI' ? 'NIFTY 50' : brief.symbol}</h3>
                <p className="my-1 text-xs text-slate-400">Daily history through {brief.asOf ?? 'unknown'} · {brief.sessions} completed sessions · {brief.sourceUrl
                    ? <a href={brief.sourceUrl} target="_blank" rel="noreferrer" className="underline">{brief.source}</a> : brief.source}
                    {brief.benchmarkSource && brief.benchmarkSource !== brief.source && ` · Benchmark from ${brief.benchmarkSource}`}</p>
                {brief.stale && brief.asOf && <p className="text-sm text-amber-400">The latest available daily close is more than five days old.</p>}
                {panel==='Trade setup' && (brief.assessment ? <TrendAssessment key={brief.symbol} assessment={brief.assessment} isIndex={brief.symbol==='^NSEI'} earningsDates={brief.earningsDates}/> :
                    <p>Fewer than 21 usable daily sessions. Daily trend analysis is unavailable.</p>)}
                {panel==='Trade setup' && <dl className="mt-4 grid gap-4 sm:grid-cols-2">{brief.observations.map(item =>
                    <div key={item.label}><dt className="text-xs font-semibold text-cyan-300">{item.label}</dt>
                        <dd className="mt-1 text-sm text-slate-300">{item.text}</dd></div>)}</dl>}
                {brief.filingsStatus && panel!=='Trade setup' && <div className="mt-5 space-y-3 border-t border-slate-800 pt-4 text-sm text-slate-300">
                    {panel==='Session & valuation'?<>
                    <h4 className="font-semibold text-white">Company financials</h4>
                    {brief.financials ? <p>{Object.entries({roe:'Return on equity', profitMargin:'Net margin', revenueGrowth:'Revenue growth',
                        operatingMargin:'Operating margin', epsGrowth:'Earnings growth', currentRatio:'Current ratio', debtToEquity:'Debt to equity', peRatio:'P/E', priceToBook:'Price to book'})
                        .filter(([key]) => typeof brief.financials?.[key] === 'number')
                        .map(([key,label]) => {const value=brief.financials![key]!;
                            return label + ' ' + (['roe','profitMargin','revenueGrowth','operatingMargin','epsGrowth'].includes(key) ? (value*100).toFixed(1)+'%' : value.toFixed(2)+'×');
                        }).join(' · ')} · Yahoo Finance</p> : <p>Financial statement figures are unavailable for this lookup.</p>}
                    </>:<><h4 className="font-semibold text-white">Exchange filings</h4>
                    {brief.documents.length ? brief.documents.map(d => <article key={d.url}><a className="text-cyan-300 underline" target="_blank" rel="noreferrer" href={d.url}>{d.title}</a>
                        <span className="ml-2 text-xs text-slate-400">{d.source} · {d.date}</span>
                        {d.excerpt && <p className="mt-1">{d.excerpt}</p>}</article>) : <p>{brief.filingsStatus === 'checked' ? 'No matching filings appeared in the exchange response.' : 'The exchange filing feed was unavailable.'}</p>}
                </>}</div>}
            </>}
    </section>}</>;
}
