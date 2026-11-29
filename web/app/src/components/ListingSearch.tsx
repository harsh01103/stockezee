import { useEffect, useId, useState } from 'react';
import axios from 'axios';

type Match={ticker:string;name:string;venue:string;key:string;symbol:string};
type Props={value:string;onChange:(s:string)=>void;onSelect:(s:string)=>void;label:string;className:string;venue?:string};

export function ListingSearch({value,onChange,onSelect,label,className,venue}:Props) {
    const id=useId();
    const [open,setOpen]=useState(false);
    const [active,setActive]=useState(-1);
    const [response,setResponse]=useState<{key:string;items:Match[];error?:boolean}>();
    const query=value.trim();
    const key=JSON.stringify([query,venue]);
    const matches=response?.key===key ? response.items : [];
    useEffect(()=>{
        if (!open || !query || query.startsWith('^')) return;
        const abort=new AbortController();
        const timer=setTimeout(async()=>{
            try {
                const {data}=await axios.get<Match[]>('/api/research/suggest',{params:{q:query,venue},signal:abort.signal,timeout:20000});
                if (!abort.signal.aborted) setResponse({key,items:data});
            } catch {if (!abort.signal.aborted) setResponse({key,items:[],error:true});}
        },150);
        return ()=>{clearTimeout(timer);abort.abort();};
    },[open,query,key,venue]);
    const show=open && !!query && !query.startsWith('^');
    const choose=(s:Match)=>{setOpen(false);setActive(-1);onChange(s.ticker);onSelect(s.ticker);};
    return <div className="relative">
        <input className={className} value={value} aria-label={label} role="combobox" autoComplete="off"
            aria-autocomplete="list" aria-expanded={show} aria-controls={show?id:undefined}
            aria-activedescendant={show && matches[active] ? id+'-'+active : undefined}
            placeholder="Company, ticker, ISIN or code" maxLength={80}
            onFocus={()=>setOpen(true)} onBlur={()=>setOpen(false)}
            onChange={e=>{onChange(e.target.value);setActive(-1);setOpen(true);}}
            onKeyDown={e=>{
                if (e.key==='Escape') {setOpen(false);setActive(-1);return;}
                if (matches.length && (e.key==='ArrowDown' || e.key==='ArrowUp')) {
                    e.preventDefault();setOpen(true);
                    setActive(i=>e.key==='ArrowDown'?(i+1)%matches.length:(i<=0?matches.length-1:i-1));
                } else if (show && e.key==='Enter' && matches.length) {e.preventDefault();choose(matches[active] ?? matches[0]);}
            }}/>
        {show && <div className="absolute left-0 top-full z-30 mt-1 max-h-72 w-80 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 shadow-xl">
            <ul id={id} role="listbox" aria-label="Matching shares">{matches.map((s,i)=>
                <li key={s.key} role="option" id={id+'-'+i} aria-selected={i===active}
                    onMouseDown={e=>e.preventDefault()} onClick={()=>choose(s)}
                    className={'cursor-pointer px-3 py-2 text-sm hover:bg-slate-800 '+(i===active?'bg-slate-800':'')}>
                    <strong className="text-cyan-300">{s.symbol}</strong> <span className="text-xs text-slate-400">{s.venue}</span>
                    <span className="block text-slate-200">{s.name}</span>
                </li>)}</ul>
            {!matches.length && <p role="status" className="p-2 text-sm text-slate-400">{response?.key!==key?'Searching…':response.error?'Suggestions unavailable':'No matching shares'}</p>}
        </div>}
    </div>;
}
