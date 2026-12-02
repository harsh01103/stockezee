import { useEffect, useState } from 'react';
import axios from 'axios';
import { ListingSearch } from './ListingSearch';

const fmt = (v:number|null|undefined, digits=2) => v == null ? '—' : v.toLocaleString('en-IN',{maximumFractionDigits:digits});
const time = (s:string) => new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour12:false})+' IST';
type Quote = {last:number;asOf:string;status:string;source:string;delay:number|null;change:number|null;gap:number|null;
    pattern:string;bid:number|null;ask:number|null;volume:number|null};
type Listing = {symbol:string;ticker:string;venue:string;name:string;key:string;quote:Quote|null};
type Board = {total:number;matches:number;items:Listing[];patternSession:string|null;coverage:{checked:number;returned:number;running:boolean;error?:string}};
type Levels = {high:number;low:number};
type Detail = Listing & {intraday:{bars:number;expected:number;vwap:number|null;opening:Levels|null;levels:Levels|null;
    openingSignal:string|null;dailySignal:string|null;barsThrough:string|null;volumeVsFullDay:number|null;
    referencePrice:number;referenceAsOf:string;referenceKind:string;lastBarClose:number|null;source:string|null}|null};
export type ValueStudy = {reference:number|null;reasons:string[];normalized:number|null;bookValue:number|null;
    currency:string|null;latestQuarter:string|null;sector:string|null;interestCoverage:number|null;cashConversion:number|null;financialSector:boolean;
    periods:{date:string;eps:number|null}[]};

export function useResearchFeed<T>(url:string, interval:number, refreshKey=0) {
    const [state,setState] = useState<{url:string;data:T|null;error:string}>({url:'',data:null,error:''});
    useEffect(()=>{
        const abort=new AbortController();
        let timer:ReturnType<typeof setTimeout>;
        let busy=false;
        async function refresh() {
            if (busy || abort.signal.aborted) return;
            clearTimeout(timer);
            busy=true;
            try {
                if (!document.hidden) {
                    const {data}=await axios.get<T>(url,{signal:abort.signal,timeout:35000});
                    if (!abort.signal.aborted) setState({url,data,error:''});
                }
            } catch (err) {
                if (!abort.signal.aborted) setState(prev=>({url,data:prev.url===url?prev.data:null,
                    error:axios.isAxiosError(err) ? err.response?.data?.error || err.message : 'Refresh failed'}));
            } finally {
                busy=false;
                if (!abort.signal.aborted) timer=setTimeout(refresh,interval);
            }
        }
        void refresh();
        document.addEventListener('visibilitychange',refresh);
        return ()=>{abort.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange',refresh);};
    },[url,interval,refreshKey]);
    return state.url===url ? state : {data:null,error:''};
}

const control='rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white';
export function EquityMarket({onSelect, title='Exchange market board', refreshKey=0}:{
    onSelect:(ticker:string)=>void;
    title?:string;
    refreshKey?:number;
}) {
    const [venue,setVenue]=useState('NSE');
    const [input,setInput]=useState('');
    const [search,setSearch]=useState('');
    const [pattern,setPattern]=useState('');
    const [offset,setOffset]=useState(0);
    useEffect(()=>{
        const query=input.trim();
        if (query===search) return;
        const timer=setTimeout(()=>{setSearch(query);setOffset(0);},300);
        return ()=>clearTimeout(timer);
    },[input,search]);
    const params=new URLSearchParams({venue,q:search,pattern,offset:String(offset)});
    const {data,error}=useResearchFeed<Board>('/api/research/market?'+params,30000,refreshKey);
    return <section aria-label={title} className="mb-6 rounded-2xl border border-slate-800 bg-slate-950 p-5">
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        <div className="my-3 flex flex-wrap gap-2">
            <select aria-label="Exchange" className={control} value={venue} onChange={e=>{setVenue(e.target.value);setOffset(0);}}><option>NSE</option><option>BSE</option></select>
            <ListingSearch label="Find an exchange listing" className={control} value={input} venue={venue} onChange={setInput} onSelect={onSelect}/>
            <select aria-label="Session pattern" className={control} value={pattern} onChange={e=>{setPattern(e.target.value);setOffset(0);}}>
                <option value="">All session patterns</option>{['Upper range','Lower range','Inside range'].map(p=><option key={p}>{p}</option>)}</select>
        </div>
        {error && <p role="alert" className="text-amber-400">{error}{data && ' · Showing the last response.'}</p>}
        {!data && !error && <p role="status">Loading {venue} listings and quotes…</p>}
        {data && <>
            <p className="mb-2 text-xs text-slate-400">{fmt(data.total,0)} ordinary-share listings · Sweep checked {fmt(data.coverage.checked,0)} · Returned quotes for {fmt(data.coverage.returned,0)} · {data.coverage.running?'Scanning':'Sweep finished'}. Refreshes every 30 seconds.</p>
            {pattern && <p className="mb-2 text-xs text-slate-400">Filtered by trade quotes from {data.patternSession ?? 'the latest session as quotes arrive'}.</p>}
            <div className="max-h-80 overflow-auto"><table className="w-full text-left text-sm text-slate-300">
                <thead className="sticky top-0 bg-slate-950 text-xs text-slate-400"><tr>{['Listing','Last ₹','Change %','Volume','Session pattern','Feed and trade time'].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
                <tbody>{data.items.map(s=><tr key={s.key} className="border-t border-slate-800">
                    <td className="p-2"><button className="text-left text-cyan-300" onClick={()=>onSelect(s.ticker)}>{s.symbol}<small className="block text-slate-400">{s.name}</small></button></td>
                    <td className="p-2 tabular-nums text-white">{fmt(s.quote?.last)}</td><td className="p-2 tabular-nums">{fmt(s.quote?.change)}</td><td className="p-2 tabular-nums">{fmt(s.quote?.volume,0)}</td><td>{s.quote?.pattern ?? 'Unavailable'}</td>
                    <td className="text-xs">{s.quote ? <>{error ? 'Last known quote' : s.quote.status} · {s.quote.source}{s.quote.delay!=null && s.quote.delay>0 && ' · '+s.quote.delay+' min delay'}<br/>{time(s.quote.asOf)}</> : 'No timestamped quote'}</td>
                </tr>)}</tbody></table></div>
            {!data.items.length && <p className="py-2 text-sm">No matching listings with these filters in the current results.</p>}
            <div className="mt-2 flex items-center gap-3 text-xs"><button disabled={!offset} className={control+' disabled:opacity-40'} onClick={()=>setOffset(Math.max(0,offset-20))}>Previous</button>
                <span>{data.matches ? offset+1:0}–{Math.min(offset+20,data.matches)} of {fmt(data.matches)}</span>
                <button disabled={offset+20>=data.matches} className={control+' disabled:opacity-40'} onClick={()=>setOffset(offset+20)}>Next</button></div>
        </>}
    </section>;
}

export function CurrentAnalysis({ticker,valuation,compact=false}:{ticker:string;valuation?:ValueStudy|null;compact?:boolean}) {
    const {data,error}=useResearchFeed<Detail>('/api/research/snapshot/'+encodeURIComponent(ticker),1000);
    const q=data?.quote, p=data?.intraday;
    if(compact) return <div className="flex flex-wrap items-baseline gap-x-4 rounded-xl border-l-2 border-cyan-500 bg-slate-900/70 px-4 py-3">
        <strong>{data?.symbol ?? ticker}</strong><span className="text-2xl font-semibold tabular-nums">{q?'₹'+fmt(q.last):'—'}</span>
        <span className="text-sm">{q?.change!=null?fmt(q.change)+'%':''}</span><span className="text-xs text-slate-400">{error || (q?q.status+' · '+q.source+' · '+time(q.asOf)+(q.delay?' · '+q.delay+' min delay':''):data?'No timestamped trade':'Reading quote…')}</span></div>;
    const ref=valuation?.reference;
    return <section aria-label="Current market analysis" className="my-4 space-y-3 rounded-xl border border-cyan-900 p-4 text-sm text-slate-300">
        <h3 className="font-semibold text-cyan-300">Latest session · {data?.symbol ?? ticker}</h3>
        {error && <p role="alert" className="text-amber-400">{error}{data && ' · Last response retained.'}</p>}
        {!q ? <p>{data?'No timestamped quote for this listing.':!error?'Fetching the exchange quote…':''}</p> : <>
            <p><strong className="text-xl text-white">₹{fmt(q.last)}</strong> · {q.status} · {q.source}{q.delay!=null ? ' · '+q.delay+' min reported delay':' · Delay unverified'}</p>
            <p>Trade time {time(q.asOf)} · Change {fmt(q.change)}% · Opening gap {fmt(q.gap)}% · Volume {fmt(q.volume,0)} · Bid / ask ₹{fmt(q.bid)} / ₹{fmt(q.ask)}</p>
            <p>{q.pattern}. An upper-range reading requires a price above the open and in the top fifth of the session range. A lower-range reading uses the bottom fifth and a price below the open.</p>
        </>}
            {p && <div className="space-y-1">
                <p><strong>Session pattern basis</strong> · {p.referenceKind} ₹{fmt(p.referencePrice)} at {time(p.referenceAsOf)}</p>
                {p.lastBarClose!=null && p.barsThrough && <p>Latest completed five-minute close ₹{fmt(p.lastBarClose)} at {time(p.barsThrough)} · {p.source}</p>}
                <p>Opening 15-minute range · {p.opening ? '₹'+fmt(p.opening.low)+'–₹'+fmt(p.opening.high)+' · '+p.openingSignal : 'Insufficient opening bars'}</p>
                <p>Prior 20-session range · {p.levels ? '₹'+fmt(p.levels.low)+'–₹'+fmt(p.levels.high)+' · '+p.dailySignal : 'Insufficient recent daily history'}</p>
                <p>Volume-weighted price estimate · {p.vwap ? '₹'+fmt(p.vwap)+' · reference price '+(p.referencePrice>=p.vwap?'at or above':'below')+' VWAP' : 'Unavailable'} · {p.bars}/{p.expected} completed five-minute bars</p>
                {p.volumeVsFullDay!=null && <p>Volume so far is {fmt(p.volumeVsFullDay)}× average full-day volume over the previous 20 sessions.</p>}
            </div>}
        {valuation && <div className="space-y-2 border-t border-slate-800 pt-3">
            <h4 className="font-semibold text-white">Earnings power and margin of safety</h4>
            <p>{valuation.sector ?? 'Sector unverified'} · Latest reported quarter {valuation.latestQuarter ?? 'unavailable'} · Financial currency {valuation.currency ?? 'unverified'}</p>
            <p>Diluted EPS by fiscal year-end · {valuation.periods.map(y=>y.date+' '+fmt(y.eps)).join(' / ') || 'Unavailable'}</p>
            <p>Three-year average EPS {fmt(valuation.normalized)} · Book value per share {fmt(valuation.bookValue)} · {valuation.financialSector?'Interest coverage omitted for financial companies':'Operating income / interest expense '+fmt(valuation.interestCoverage)+'×'}</p>
            {valuation.cashConversion!=null && <p>Operating cash flow was {fmt(valuation.cashConversion)}× net income for the year ended {valuation.periods[0]?.date}. A ratio below one means reported profit exceeded operating cash generated that year.</p>}
            {ref ? <p>Graham-style screening value <strong>₹{fmt(ref)}</strong>{q && ' · Margin of safety at the displayed price '+fmt(100*(1-q.last/ref))+'%'}. A negative margin places price above this reference.</p> : <p>Valuation unavailable · {valuation.reasons.join('. ')}.</p>}
            <details><summary className="cursor-pointer text-cyan-300">Valuation assumptions</summary>
                <p className="mt-1">The reference is the square root of 15 × 1.5 × three-year average diluted EPS × book value per share. The multiples are screening assumptions. Asset-light businesses and lenders need additional industry-specific valuation work. Margins, debt and recent filings appear below.</p></details>
        </div>}
    </section>;
}
