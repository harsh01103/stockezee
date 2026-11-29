import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPickScheduler,nextPickCheck,pickArchive,rankingCsv} from '../services/compute/pickScheduler.js';

const at=(day,time)=>Date.parse(day+'T'+time+':00+05:30');
const first='2026-11-26',second='2026-11-27';
const report=(day,now)=>({day,investmentSession:day,intradayMode:'Closing review',completedAt:new Date(now).toISOString(),
    intraday:{bullish:[],bearish:[]},investment:{bullish:[],bearish:[]}});
async function storage(t) {
    const dir=await mkdtemp(join(tmpdir(),'equity-picks-'));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    return {archive:pickArchive(dir),dir};
}
test('IST scheduling includes an independent closing refresh and the next day’s open',()=>{
    assert.equal(nextPickCheck(at(first,'08:00'),at(first,'08:00'),first),at(first,'09:15'));
    assert.equal(nextPickCheck(at(first,'10:00'),at(first,'09:59'),first),at(first,'10:01'));
    assert.equal(nextPickCheck(at(first,'10:00'),at(first,'09:59'),'2026-11-25'),at(first,'10:30'));
    assert.equal(nextPickCheck(at(first,'16:12'),at(first,'16:09'),first),at(first,'16:12'));
    assert.equal(nextPickCheck(at(first,'16:12'),at(first,'16:10'),first),at(second,'09:15'));
});
test('startup publishes without HTTP, restores the close, retries on an outage, and keeps both trading dates',async t=>{
    const {archive,dir}=await storage(t);
    let now=at(first,'16:12'),day=first,runs=0,fail=false;
    const config={archive,clock:()=>now,scan:async()=>{runs++;if(fail) throw new Error('feed offline');return report(day,now);}};
    const scheduler=createPickScheduler(config);
    scheduler.start(()=>null);
    t.after(()=>scheduler.stop());
    await scheduler.tick();
    assert.equal(scheduler.status().result.day,first);
    const restarted=createPickScheduler(config);
    await restarted.tick();
    assert.equal(runs,1);
    now=at(second,'09:15');fail=true;
    await Promise.all([restarted.tick(),restarted.tick()]);
    assert.equal(runs,2);
    assert.equal(restarted.status().result.day,first);
    assert.equal(restarted.status().previousSession,true);
    assert.equal(restarted.status().error,'feed offline');
    now+=60000;fail=false;
    await restarted.tick();
    assert.equal(restarted.status().result.completedAt,new Date(at(first,'16:12')).toISOString());
    day=second;now=at(second,'10:00');
    await restarted.tick();
    assert.equal(restarted.status().result.day,second);
    assert.equal(restarted.status().error,null);
    assert.equal((await readdir(dir)).length,2);
});
test('late arriving older jobs cannot roll back the published session',async t=>{
    const {archive}=await storage(t);
    const save=async(time)=>{const now=at(first,time);await archive.publish({...report(first,now),startedAt:new Date(now).toISOString()});};
    await save('16:15');await save('15:10');
    assert.equal((await archive.latest()).startedAt,new Date(at(first,'16:15')).toISOString());
});
test('download encodes quoted company names, signed scores and source dates',()=>{
    const r=report(first,at(first,'16:12'));
    r.investment.bearish.push({name:'A, "B"',score:-42,ticker:'ABC.NS',asOf:'2026-11-26T10:00:00Z',evidence:['sample']});
    const csv=rankingCsv(r);
    assert.match(csv,/"A, ""B"""/);assert.match(csv,/"-42"/);assert.match(csv,/"investment","bearish","1"/);
});
