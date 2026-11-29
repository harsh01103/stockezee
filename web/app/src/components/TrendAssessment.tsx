import { useState } from 'react';
import { estimateCashPosition } from '../lib/positionSize';

export interface Assessment {
    asOf: string;
    historyStart: string;
    direction: string;
    metrics: {label:string; value:number; reference:number; vote:number}[];
    confidence: {matches:number; hits:number; rate:number|null; interval:[number,number]|null;
        baselineHits?:number; baselineCount?:number} | null;
    horizon:number;
    minimumExamples:number;
    resistance:number;
    support:number;
    largestGap:number;
    turnover:number|null;
    stance:string;
    scenario:{entry:number; stop:number; target:number; riskPerUnit:number} | null;
}

interface ScanPlan {entry_trigger:number; stop_loss:number; target_1:number; trade_readiness:string}
const number = (n:number) => n.toLocaleString('en-IN',{maximumFractionDigits:2});
const percent = (n:number) => (n*100).toFixed(0)+'%';

function PositionSize({entry,stop,target}: {entry:number;stop:number;target:number}) {
    const [budget,setBudget] = useState('');
    const [cash,setCash] = useState('');
    const [cost,setCost] = useState('');
    const size = estimateCashPosition(entry,stop,target,Number(cash),Number(budget),Number(cost));
    return <details className="mt-3 text-sm text-slate-300">
        <summary className="cursor-pointer text-cyan-300">Estimate cash-equity position size</summary>
        <div className="my-2 flex flex-wrap gap-3">
            {([{label:'Available cash (₹)',value:cash,set:setCash},{label:'Loss budget (₹)',value:budget,set:setBudget},
                {label:'Round-trip costs and slippage per share (₹)',value:cost,set:setCost}]).map(field =>
                <label key={field.label} className="text-xs">{field.label}
                    <input className="mt-1 block w-36 rounded border border-slate-700 bg-slate-900 p-2" type="number" min="0" step="any"
                        value={field.value} onChange={e=>field.set(e.target.value)}/></label>)}
        </div>

        {size && <p aria-live="polite">{number(size.shares)} whole shares · Estimated loss at the stop ₹{number(size.lossAtStop)}
            {' '}· Net result at the target ₹{number(size.netAtTarget)}.</p>}
        <p className="text-xs text-slate-400">An empty cost field assumes zero costs. A gap through the stop can increase the loss.</p>
    </details>;
}

export function TrendAssessment({assessment:a, isIndex=false, plan, earningsDates=[]}:
    {assessment:Assessment; isIndex?:boolean; plan?:ScanPlan; earningsDates?:string[]}) {
    const c = a.confidence;
    const stale = Date.now()-Date.parse(a.asOf)>5*86400000;
    const scenario = plan ? {entry:plan.entry_trigger, stop:plan.stop_loss, target:plan.target_1,
        riskPerUnit:plan.entry_trigger-plan.stop_loss} : a.scenario;
    const unit = isIndex ? '' : '₹';
    const stance = plan ? `The scan marked this setup ${plan.trade_readiness.toLowerCase().replaceAll('_',' ')} at the close. Recheck the trigger and stop against the next quote.` : a.stance;
    return <section aria-label="Trend and trade decision" className="my-4 space-y-3 rounded-xl border border-slate-700 bg-slate-900/50 p-4 text-sm text-slate-300">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="text-lg font-semibold text-white">{a.direction}</h4>
            <span className="text-cyan-300">Five-session directional confidence · <strong>{c?.rate != null ? percent(c.rate) : 'Unscored'}</strong></span>
        </div>
        <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">{([
            ['Entry trigger',scenario?.entry],['Stop loss',scenario?.stop],['Target',scenario?.target],['Risk per unit',scenario?.riskPerUnit]
        ] as const).map(([label,value])=><div key={label} className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
            <dt className="text-xs text-slate-400">{label}</dt><dd className="mt-1 font-semibold tabular-nums text-white">{!stale && value!=null?unit+number(value):'—'}</dd>
        </div>)}</dl>
        <p>{stale ? `Historical assessment through ${a.asOf}. Refresh the price data before evaluating an entry.` : stance}</p>
        {c?.rate != null && c.interval ? <p>{c.hits} of {c.matches} earlier, non-overlapping examples moved in this direction from the next open to the fifth close.
            {' '}Approximate 95% interval {percent(c.interval[0])}–{percent(c.interval[1])}.
            {c.baselineCount && c.baselineHits != null ? ` Across all sampled five-session windows, ${c.baselineHits}/${c.baselineCount} (${percent(c.baselineHits/c.baselineCount)}) moved in that direction.` : ''}
            {' '}This measures price direction. Trade profitability also depends on fills, exits and costs.</p>
            : <p>{c ? `Found ${c.matches} comparable historical windows. A score requires ${a.minimumExamples}.`
                : 'Scoring requires 55 completed sessions and agreement across all three trend checks.'}</p>}
        {a.metrics.length>0 && <details><summary className="cursor-pointer text-cyan-300">Trend evidence and sample period</summary>
            <p className="my-2">Price history from {a.historyStart} through {a.asOf}.</p>
            <ul className="space-y-1">{a.metrics.map(m=><li key={m.label}>{m.label} · {number(m.value)} versus {number(m.reference)} · {m.vote>0?'bullish':m.vote<0?'bearish':'flat'}</li>)}</ul>
        </details>}
        <p>Prior 20-session support {unit}{number(a.support)} · Resistance {unit}{number(a.resistance)} · Largest absolute opening gap in 20 sessions {number(a.largestGap*100)}%.</p>
        {!isIndex && <p>Average daily traded value {a.turnover == null ? 'unavailable' : '₹'+number(a.turnover/1e7)+' crore'}.
            {' '}Upcoming earnings {earningsDates.length ? earningsDates.join(' to ')+' (provider estimate).' : 'date unavailable.'}</p>}
        {!stale && scenario && <div className="border-t border-slate-700 pt-3">
            <p className="font-semibold text-white">{isIndex?'Index reference levels':'Conditional long plan'}</p>

            <p className="text-xs text-slate-400">The target is set at {number((scenario.target-scenario.entry)/scenario.riskPerUnit)} times the planned risk. Recalculate at the actual fill.</p>
            {!isIndex && <><p className="text-xs text-slate-400">Daily bars omit the current bid–ask spread and available depth. Check both at entry.</p>
                <PositionSize entry={scenario.entry} stop={scenario.stop} target={scenario.target}/></>}
        </div>}
    </section>;
}
