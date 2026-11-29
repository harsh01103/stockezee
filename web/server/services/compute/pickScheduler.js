import {mkdir,readdir,readFile,rename,unlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {indiaDay} from '../market/equityResearchMarket.js';
import {runEquityPicks} from './equityPicks.js';

const minute=60000;
const at=(day,time)=>Date.parse(day+'T'+time+':00+05:30');
const folder=process.env.EQUITY_PICKS_DIR || fileURLToPath(new URL('../../data/equity-picks/',import.meta.url));
const snapshotName=/^\d{4}-\d{2}-\d{2}_\d{13}\.json$/;

// Decide from the run's start as well as its finish so a slow 16:09 scan cannot consume the closing refresh.
export function nextPickCheck(now,started,session) {
    const day=indiaDay(now),open=at(day,'09:15'),close=at(day,'16:10');
    if (now<open) return open;
    if (now>=close) return started>=close ? open+86400000 : now;
    return Math.min(close,now+(session===day?1:30)*minute);
}

export function pickArchive(directory=folder) {
    async function names() {
        try {return (await readdir(directory)).filter(n=>snapshotName.test(n)).sort().reverse();}
        catch(e) {if (e.code==='ENOENT') return [];throw e;}
    }
    return {
        async latest() {
            for (const name of await names()) {
                try {
                    const result=JSON.parse(await readFile(join(directory,name),'utf8'));
                    if (result?.day===name.slice(0,10) && result.intraday?.bullish && result.investment?.bearish) return result;
                } catch(e) {if (e.code!=='ENOENT' && !(e instanceof SyntaxError)) throw e;}
            }
            return null;
        },
        async publish(result) {
            await mkdir(directory,{recursive:true});
            const name=result.day+'_'+Date.parse(result.startedAt)+'.json';
            if (!snapshotName.test(name)) throw new Error('Invalid ranking session or start time');
            const tmp=join(directory,randomUUID()+'.tmp');
            try {
                await writeFile(tmp,JSON.stringify(result),'utf8');
                await rename(tmp,join(directory,name));
            } finally {await unlink(tmp).catch(e=>{if(e.code!=='ENOENT') throw e;});}
            // Readers see only complete snapshots. An older overlapping run cannot remove a newer one.
            for (const old of await names()) {
                if (old.startsWith(result.day+'_') && old<name)
                    await unlink(join(directory,old)).catch(e=>{if(e.code!=='ENOENT') throw e;});
            }
        }
    };
}

export function createPickScheduler({archive=pickArchive(),scan=runEquityPicks,clock=Date.now}={}) {
    let current=null,checked=0,due=0,pending=null,phase='',error=null,timer;
    const status=()=>({running:!!pending,phase,error,result:current,
        previousSession:!!current && current.day!==indiaDay(clock()),
        checkedAt:checked ? new Date(checked).toISOString() : null,
        nextCheckAt:due ? new Date(due).toISOString() : null});

    function tick(getToken=()=>undefined) {
        if (pending) return pending;
        if (clock()<due) return Promise.resolve();
        pending=(async()=>{
            try {
                phase='Reading the latest saved rankings';
                const saved=await archive.latest();
                if (saved) current=saved;
                const started=clock(),savedStart=Date.parse(current?.startedAt);
                const day=indiaDay(started);
                // On a process restart, reuse a recently finished run or today's completed closing run.
                if (!checked && current && current.day===day && Number.isFinite(savedStart)) {
                    const resume=nextPickCheck(Date.parse(current.completedAt),savedStart,current.day);
                    if (resume>started) {due=resume;checked=Date.parse(current.completedAt);return;}
                }
                if (current && started<at(day,'09:15') && current.intradayMode==='Closing review') {
                    due=at(day,'09:15');return;
                }
                const result=await scan(getToken(),text=>{phase=text;});
                result.startedAt=new Date(started).toISOString();
                // On a non-trading day retain the actual published close and its original calculation time.
                if (!current || result.day>current.day || (result.day===current.day &&
                    (result.day===day || current.intradayMode!=='Closing review'))) {
                    await archive.publish(result);
                }
                current=await archive.latest();
                checked=clock();
                due=nextPickCheck(checked,started,result.day);
                error=null;
            } catch(e) {
                error=e.message;
                due=clock()+minute;
            } finally {phase='';pending=null;}
        })();
        return pending;
    }
    function start(getToken) {
        if (timer) return;
        void tick(getToken);
        timer=setInterval(()=>void tick(getToken),15000);
        timer.unref();
    }
    return {tick,start,status,stop(){clearInterval(timer);timer=undefined;}};
}

export const equityPickScheduler=createPickScheduler();

export function rankingCsv(report) {
    const lines=[['session','completed_at','horizon','side','rank','company','ticker','venue','ISIN','score','price_INR','trade_time','source','delay_min','model_evidence']];
    for (const horizon of ['intraday','investment']) for (const side of ['bullish','bearish']) {
        report[horizon][side].forEach((r,i)=>lines.push([report.day,report.completedAt,horizon,side,i+1,r.name,r.ticker,r.venue,r.isin,r.score,r.price,r.asOf,r.source,r.delay,r.evidence.join(' · ')]));
    }
    const quote=v=>{
        const safe=typeof v==='string' && /^[=+@\-\t\r]/.test(v) ? "'"+v : String(v??'');
        return '"'+safe.replaceAll('"','""')+'"';
    };
    return '\uFEFF'+lines.map(line=>line.map(quote).join(',')).join('\r\n')+'\r\n';
}
