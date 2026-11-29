import {useResearchFeed} from './EquityMarket';
type Article={title:string;link:string;date:string;publisher:string};
type News={checkedAt:string;groups:{label:string;reason:string;failed:boolean;query:string|null;items:Article[]}[]};
const stamp=(s:string)=>new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
export function ShareNews({ticker}:{ticker:string}) {
    const {data,error}=useResearchFeed<News>('/api/research/news/'+encodeURIComponent(ticker),1000);
    return <section aria-label="Stock news" className="mt-5 border-t border-slate-800 pt-4">
        <h3 className="text-lg font-semibold">News and market drivers</h3>
        <p className="mb-4 text-xs text-slate-400">Google News web search · Past seven days · Search refreshes every minute{data && ' · Checked '+stamp(data.checkedAt)+' IST'}</p>
        {error && <p role="alert">{error}</p>}{!data && !error && <p role="status">Searching publishers…</p>}
        <div className="grid gap-4 lg:grid-cols-3">{data?.groups.map(g=><section key={g.label} className="rounded-xl border border-slate-800 p-4">
            <h4 className="font-semibold text-cyan-300">{g.label}</h4><p className="my-2 text-xs text-slate-400">{g.reason}</p>
            {g.items.map(a=><article key={a.link+a.title} className="border-t border-slate-800 py-3"><a href={a.link} target="_blank" rel="noreferrer" className="text-sm hover:underline">{a.title}</a><p className="mt-1 text-xs text-slate-400">{a.publisher} · {stamp(a.date)} IST</p></article>)}
            {!g.items.length && <p className="text-sm">{g.failed?'Publisher search temporarily unavailable':g.query?'No recent matches':'Search awaits classification'}</p>}
        </section>)}</div>
    </section>;
}
