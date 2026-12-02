import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {listings,marketSnapshots,normalizeQuote,quoteStatus} from '../services/market/equityResearchMarket.js';
import {sessionPatterns,latestSession} from '../services/compute/intradayResearch.js';
import {valueResearch} from '../services/compute/valueResearch.js';

const day='2026-11-26';
const at = clock => Date.parse(day+'T'+clock+':00+05:30');
test('overlapping watchlists share in-flight broker quotes and map prices by instrument', async t => {
    const stocks = [['TCS','INE467B01029'], ['RELIANCE','INE002A01018']].map(([symbol, isin]) => ({
        segment:'NSE_EQ', trading_symbol:symbol, isin, instrument_key:'NSE_EQ|' + isin
    }));
    const requests = [];
    t.mock.method(globalThis, 'fetch', async url => {
        if (String(url).startsWith('https://assets.upstox.com/')) return new Response(gzipSync(JSON.stringify(stocks)));
        requests.push(new URL(url).searchParams.get('instrument_key'));
        const data = Object.fromEntries(stocks.map((s, i) => [s.trading_symbol, {
            instrument_token:s.instrument_key, last_price:100 + i, net_change:1, last_trade_time:Date.now()
        }]));
        return Response.json({data});
    });
    const [both, one] = await Promise.all([
        marketSnapshots(['RELIANCE.NS','TCS.NS'], 'test-token'),
        marketSnapshots(['TCS.NS'], 'test-token'),
    ]);
    assert.deepEqual(both.map(s => s.quote.last), [101,100]);
    assert.equal(one[0].quote.last,100);
    assert.deepEqual(requests, [stocks.slice().reverse().map(s => s.instrument_key).join(',')]);
});
test('catalogue retains numeric-leading tickers and selects ordinary shares on the requested venue',()=>{
    const share={segment:'BSE_EQ',trading_symbol:'3MINDIA',isin:'INE470A01017',instrument_key:'BSE_EQ|INE470A01017',exchange_token:523395};
    const all=[share,{...share,isin:'INE470A07017'}, {...share, segment:'NSE_EQ'}];
    assert.deepEqual(listings(all,'BSE').map(x=>[x.ticker,x.code]),[['3MINDIA.BO','523395']]);
});
test('quote status uses actual trade time, declared delay and venue session',()=>{
    const stamp=at('10:00');
    const raw={regularMarketPrice:109,regularMarketDayLow:90,regularMarketDayHigh:110,regularMarketOpen:100,
        regularMarketTime:new Date(stamp),exchangeDataDelayedBy:15};
    const delayed=normalizeQuote(raw,'Yahoo Finance',stamp);
    assert.equal(delayed.pattern,'Upper range');
    assert.equal(quoteStatus(delayed,at('10:15')),'Delayed');
    assert.equal(quoteStatus(delayed,at('11:00')),'Stale quote');
    assert.equal(quoteStatus(delayed,at('16:00')),'Last reported trade');
    assert.equal(quoteStatus(delayed,stamp+86400000),'Older session');
    assert.equal(normalizeQuote({...raw,regularMarketTime:null},'Yahoo Finance',stamp),null);
    const broker=normalizeQuote({last_price:105,last_trade_time:stamp,net_change:5},'Upstox',stamp);
    assert.equal(broker.prior,100);
    assert.equal(quoteStatus(broker,stamp),'Live snapshot');
    assert.equal(quoteStatus({...delayed,delay:0},stamp),'Public snapshot');
});
test('intraday levels exclude incomplete, duplicate and current daily bars',()=>{
    const quote={asOf:new Date(at('09:34')).toISOString(),last:112,volume:1500};
    const bar=clock=>({date:at(clock),high:110,low:90,open:100,close:100,volume:100});
    const data=['09:15','09:20','09:25','09:30','09:25'].map(bar);
    const daily=Array.from({length:20},(_,i)=>({date:'2026-11-'+String(i+6).padStart(2,'0'),high:111,low:88,volume:1000}));
    const study=sessionPatterns(quote,data,[...daily,{date:day,high:500,low:1,volume:20000}]);
    assert.equal(study.bars,3);
    assert.equal(study.vwap,100);
    assert.equal(study.openingSignal,'Above resistance');
    assert.deepEqual(study.levels,{high:111,low:88});
    assert.equal(study.volumeVsFullDay,1.5);
    assert.equal(sessionPatterns(quote,data.slice(1),daily).vwap,null);
    assert.equal(sessionPatterns(quote,data.slice(1),daily).opening,null);
});
test('a completed candle can supply newer session evidence without a trade quote',()=>{
    const b={open:99,high:101,low:98,close:100,volume:500};
    const bars=['09:15','09:20','09:25','09:30'].map(clock=>({...b,date:at(clock)}));
    const now=at('09:33');
    const fresh=latestSession(null,bars,'Upstox',[],now);
    assert.equal(fresh.referenceKind,'Five-minute close');
    assert.equal(Date.parse(fresh.referenceAsOf),at('09:30'));
    assert.equal(fresh.bars,3);
    assert.equal(fresh.source,'Upstox');
    const trade=latestSession({last:102,asOf:new Date(at('09:32')).toISOString()},bars,'Upstox',[],now);
    assert.equal(trade.referenceKind,'Last trade');
    assert.equal(trade.openingSignal,'Above resistance');
    assert.equal(latestSession(null,bars,'Upstox',[],at('09:16')),null);
});
test('valuation requires consecutive fiscal years, dated recent INR accounts and positive inputs',()=>{
    const facts={currency:'INR',bookValue:100,latestQuarter:'2026-09-30',sector:'Industrials'};
    const rows=[2026,2025,2024].map(y=>({date:y+'-03-31',eps:10,operatingIncome:60,interest:6,netIncome:35,operatingCash:28}));
    const study=(f=facts,r=rows)=>valueResearch({valueInputs:f},r,at('10:00'));
    assert.equal(study().reference,150);
    assert.equal(study().interestCoverage,10);
    assert.equal(study().cashConversion,0.8);
    for(const changes of [{currency:'USD'},{bookValue:0},{latestQuarter:null},{latestQuarter:'2027-03-31'}]) {
        assert.equal(study({...facts,...changes}).reference,null);
    }
    assert.equal(study(facts,[rows[0],rows[2]]).reference,null);
    const lender=study({...facts,sector:'Financial Services'});
    assert.equal(lender.interestCoverage,null);
    assert.equal(lender.cashConversion,null);
});
