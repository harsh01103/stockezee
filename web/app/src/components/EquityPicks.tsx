import {useState} from 'react';
import {useResearchFeed} from './EquityMarket';

type Row={ticker:string;symbol:string;name:string;venue:string;isin:string;score:number;price:number;asOf:string;
    source:string;delay:number|null;turnoverCrore:number;evidence:string[]};
type Sides={bullish:Row[];bearish:Row[]};
type Report={day:string;investmentSession:string;completedAt:string;intradayMode:string;listings:number;quotes:number;
    intradayUniverse:number;investmentUniverse:number;withValuation:number;intraday:Sides;investment:Sides};
type Feed={running:boolean;phase:string;error:string|null;result:Report|null;previousSession:boolean;nextCheckAt:string|null};
const stamp=(s:string)=>new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour12:false});
const clock=(s:string)=>new Date(s).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour12:false});
export function EquityPicks({onSelect}:{onSelect:(s:string)=>void}) {
    const [horizon,setHorizon]=useState<'intraday'|'investment'>('intraday');
    const {data,error}=useResearchFeed<Feed>('/api/research/picks',15000);
    const report=data?.result;
    return <section aria-label="Model picks" className="mb-6 rounded-2xl border border-slate-800 bg-slate-950 p-5 text-sm text-slate-300">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-white">Model picks</h2>
            <a href="#/equity-terminal" className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20">
                Open Pre-Market Top 10 &amp; ₹5L Paper Terminal →
            </a>
        </div>
        <div className="my-3 flex gap-2">{(['intraday','investment'] as const).map(h=>
            <button key={h} type="button" aria-pressed={h===horizon} onClick={()=>setHorizon(h)}
                className={'rounded-lg border px-3 py-2 '+(h===horizon?'border-cyan-700 text-cyan-300':'border-slate-700')}>
                {h==='intraday'?'Intraday':'Long-term investment'}</button>)}</div>
        {(error || data?.error) && <p role="alert" className="text-amber-400">{error || data?.error}</p>}
        {(!data || data.running) && <p role="status">{data?.phase || 'Loading ranking run'}…</p>}
        {report && <>
            <p>{horizon==='intraday'?report.day+' · '+report.intradayMode:report.investmentSession+' · 1–3 year research horizon'} · Scan finished {stamp(report.completedAt)} IST</p>
            {data?.previousSession && <p className="text-amber-300">Latest published trading session · {report.day}. Awaiting a newer session.</p>}
            <a className="text-cyan-300 underline" href="/api/research/picks/latest.csv" download>Download latest rankings (CSV)</a>
            <p className="mt-1 text-xs text-slate-400">{report.quotes.toLocaleString()} quotes from {report.listings.toLocaleString()} listings. {horizon==='intraday'
                ?report.intradayUniverse+' liquid issuers checked for momentum and range position.'
                :report.investmentUniverse+' highest-turnover eligible issuers checked for financials. '+report.withValuation+' had a valuation reference and financial metrics.'}
                {' '}Scores show signed factor strength from −100 to +100. Each row opens the underlying share research.</p>
            <div className="mt-4 grid gap-5 xl:grid-cols-2">{(['bullish','bearish'] as const).map(side=>{
                const rows=report[horizon][side],cap=side==='bullish'?20:10;
                return <div key={side}><h3 className={'font-semibold '+(side==='bullish'?'text-emerald-300':'text-rose-300')}>
                    {side==='bullish'?'Bullish':'Bearish'} · {rows.length} of {cap}</h3>
                    {!rows.length && <p className="my-2">No shares qualified on this side.</p>}
                    <ol className="mt-2 max-h-96 overflow-y-auto">{rows.map((r,i)=><li className="border-t border-slate-800 py-2" key={r.isin}>
                        <div className="flex justify-between gap-3"><button className="text-left text-cyan-300" onClick={()=>onSelect(r.ticker)}>{i+1}. {r.name} · {r.symbol} ({r.venue})</button>
                            <strong>{r.score>0?'+':''}{r.score.toFixed(1)}</strong></div>
                        <p className="mt-1 text-xs">{r.evidence.join(' · ')}</p>
                        <p className="text-xs text-slate-400">₹{r.price.toLocaleString('en-IN')} · {clock(r.asOf)} IST · {r.source} · {r.delay==null?'Delay unverified':r.delay+' min reported delay'}</p>
                    </li>)}</ol></div>;
            })}</div>
        </>}
        {!data?.running && data?.nextCheckAt && <p className="mt-2 text-xs text-slate-400">Next automatic check {stamp(data.nextCheckAt)} IST</p>}
    </section>;
}
