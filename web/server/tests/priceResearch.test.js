import test from 'node:test';
import assert from 'node:assert/strict';
import { completedBars, extendDailyHistory, relativePerformance, priceResearch } from '../services/compute/priceResearch.js';
import { assessTrend } from '../services/compute/trendAssessment.js';

const bar = (date,close) => ({date,open:close,low:close-1,high:close+1,close,volume:1000});
test('a recent close extends longer venue history only across a matching overlapping price',()=>{
    const history=[bar('2026-11-20',90),bar('2026-11-23',95),bar('2026-11-24',100)];
    const recent=[bar('2026-11-24',100.01),bar('2026-11-25',103)];
    assert.deepEqual(extendDailyHistory(recent,history),[...history,recent[1]]);
    assert.equal(extendDailyHistory([bar('2026-11-24',50),recent[1]],history),null);
    assert.equal(extendDailyHistory([recent[1]],history),null);
});
test('market dates exclude partial sessions and malformed prices', () => {
    const rows = [bar('2026-11-24',100),bar('2026-11-25',110),{...bar('2026-11-23',100),close:null}];
    assert.equal(completedBars(rows,new Date('2026-11-25T09:00:00Z')).length,1);
    assert.equal(completedBars(rows,new Date('2026-11-25T10:15:00Z')).length,2);
});

function series(n,delta) {
    return Array.from({length:n},(_,i)=>({...bar(new Date(Date.UTC(2024,0,i+1)).toISOString().slice(0,10),1000+i*delta),volume:2e6}));
}

test('historic scores require independent completed windows and include zero percent', () => {
    const short = assessTrend('TEST',series(60,1));
    assert.equal(short.confidence.matches,1);
    assert.equal(short.confidence.rate,null);
    const prices = series(115,1);
    // The next open can gap past the fifth close even when the closes keep rising.
    for (let i=55; i<prices.length; i+=5) {
        prices[i].open += 7;
        prices[i].high = prices[i].open;
    }
    const assessment = assessTrend('TEST',prices);
    assert.equal(assessment.direction,'Uptrend');
    assert.equal(assessment.confidence.matches,12);
    assert.equal(assessment.confidence.hits,0);
    assert.equal(assessment.confidence.rate,0);
    assert.ok(assessment.confidence.interval[1]>0);
    assert.equal(assessment.confidence.baselineCount,12);
    assert.equal(assessTrend('TEST',prices.slice(0,-1)).confidence.rate,null);
});

test('bearish, mixed, short-history and illiquid stocks have no suggested long entry', () => {
    const down = assessTrend('TEST',series(150,-1));
    assert.equal(down.direction,'Downtrend');
    assert.equal(down.confidence.rate,1);
    assert.equal(down.scenario,null);
    for (const [rows,direction] of [[series(100,0),'Mixed'],[series(30,1),'Insufficient history']]) {
        const result = assessTrend('TEST',rows);
        assert.equal(result.direction,direction);
        assert.equal(result.confidence,null);
        assert.equal(result.scenario,null);
    }
    const liquid = series(150,1);
    const plan = assessTrend('TEST',liquid).scenario;
    assert.ok(plan.stop < plan.entry && plan.entry < plan.target);
    assert.equal(assessTrend('TEST',liquid.map(b=>({...b,volume:null}))).scenario,null);
});
test('relative strength matches dates and requires a benchmark for the latest stock close', () => {
    const rows = [bar('2026-01-02',100),bar('2026-01-05',120),bar('2026-01-06',160)];
    assert.equal(relativePerformance(rows,[bar('2026-01-02',50),bar('2026-01-06',100)],1),0.8);
    assert.equal(relativePerformance(rows,rows.slice(0,-1),1),null);
    assert.equal(priceResearch('TEST.NS',rows),null);
});
