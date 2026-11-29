import test from 'node:test';
import assert from 'node:assert/strict';
import {matchListings} from '../services/market/equityResearchMarket.js';
import {intradayPick,investmentPick,liquidIssuers,rankSides} from '../services/compute/equityPicks.js';

const day='2026-11-26';
const stock={ticker:'TEST.NS',symbol:'TEST',name:'Test Ltd',venue:'NSE',isin:'INE000A01000',code:'500001',
    turnover:1e9,quote:{source:'feed',last:110,open:105,low:104,high:111,prior:104,volume:1e7,asOf:day+'T09:59:00Z'}};
test('search prioritizes exact codes and names over substrings and keeps both venues',()=>{
    const other={...stock,symbol:'ATEST',ticker:'ATEST.NS',name:'Another TEST Company',code:'500222'};
    const dual={...stock,venue:'BSE',ticker:'TEST.BO'};
    assert.deepEqual(matchListings([other,dual,stock],' test ').map(x=>x.ticker),['TEST.NS','TEST.BO','ATEST.NS']);
    assert.equal(matchListings([stock,other],'500222')[0],other);
    assert.deepEqual(matchListings([stock],' '),[]);
});
test('recency and turnover apply before venue deduplication',()=>{
    const stocks=[stock,{...stock,venue:'BSE',quote:{...stock.quote,volume:11e6}},
        {...stock,isin:'other',quote:{...stock.quote,status:'Last known quote'}},
        {...stock,isin:'other2',quote:{...stock.quote,asOf:day+'T04:00:00Z'}}];
    assert.deepEqual(liquidIssuers(stocks,day,Date.parse(day+'T09:35Z')).map(s=>s.venue),['BSE']);
    assert.deepEqual(liquidIssuers(stocks,'2026-11-27',0),[]);
});
test('intraday calls need aligned direction, sane prices and a tradable quoted spread',()=>{
    assert.ok(intradayPick(stock,0).score>0);
    const run=changes=>intradayPick({...stock,quote:{...stock.quote,...changes}},0);
    assert.ok(run({last:100,low:99,high:107}).score<0);
    for(const q of [{high:103},{open:111},{bid:101,ask:111},{low:111},{prior:null}]) assert.equal(run(q),null);
});
test('investment ranking requires dated fundamentals and directional agreement',()=>{
    const v={reference:155,currency:'INR',latestQuarter:'2026-09-30'};
    const m={roe:.24,revenueGrowth:.21,epsGrowth:.25};
    const score=(metrics,valuation)=>investmentPick(stock,{metrics},valuation,Date.parse(day));
    assert.ok(score(m,v).score>0);
    assert.ok(score({roe:0,revenueGrowth:-.3},{...v,reference:50}).score<0);
    for(const value of [{...v,currency:'USD'},{...v,latestQuarter:'2024-03-31'},{...v,reference:null}]) assert.equal(score(m,value),null);
    assert.equal(score({...m,roe:null},v),null);
});
test('each side is sorted independently and keeps its cap and shortfalls',()=>{
    const sample=Array.from({length:60},(_,i)=>({score:i-30,ticker:String(i),turnoverCrore:1}));
    const {bullish,bearish}=rankSides(sample);
    assert.equal(bullish.length,20);assert.equal(bearish.length,10);
    assert.equal(bullish[0].score,29);assert.equal(bearish[0].score,-30);
    assert.deepEqual(rankSides([sample[0]]).bullish,[]);
});
