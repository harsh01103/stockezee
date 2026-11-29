// Daily research-only entry point. It can run with the trading application closed.
import {setTimeout as sleep} from 'node:timers/promises';
import {equityPickScheduler} from '../services/compute/pickScheduler.js';

async function apiStatus() {
    try {
        const res=await fetch('http://127.0.0.1:4000/api/research/picks',{signal:AbortSignal.timeout(4000)});
        if (res.ok) {
            const data=await res.json();
            if ('checkedAt' in data) return data;
        }
    } catch { /* Use the standalone research service if the web API is offline. */ }
    return null;
}

async function refresh() {
    const deadline=Date.now()+20*60000;
    let status=await apiStatus();
    while (status?.running && Date.now()<deadline) {
        await sleep(10000);
        status=await apiStatus();
    }
    if (!status) {
        // Quote collection uses unref'ed pacing timers in the server. Keep the standalone job alive.
        const keepAlive=setInterval(()=>{},60000);
        try {await equityPickScheduler.tick(()=>process.env.UPSTOX_ACCESS_TOKEN);}
        finally {clearInterval(keepAlive);}
        status=equityPickScheduler.status();
    }
    if (status.error || status.running || !status.result) throw new Error(status.error || 'No completed ranking run available');
    console.log('Equity research session',status.result.day,'published',status.result.completedAt);
}
refresh().catch(e=>{console.error(e.message);process.exitCode=1;});
