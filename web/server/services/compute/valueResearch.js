import YahooFinance from 'yahoo-finance2';

const yahoo = new YahooFinance();
const cache = new Map();
export async function annualAccounts(ticker) {
    const saved = cache.get(ticker);
    if (saved?.expires > Date.now()) return saved.rows;
    const since = new Date();
    since.setUTCFullYear(since.getUTCFullYear()-5);
    try {
        const statement = module => yahoo.fundamentalsTimeSeries(ticker,{period1:since,type:'annual',module},
            {validateResult:false,fetchOptions:{signal:AbortSignal.timeout(8000)}});
        const [history,cashFlows] = await Promise.all([statement('financials'),statement('cash-flow').catch(()=>[])]);
        const cash = new Map(cashFlows.filter(r=>r.date && r.periodType==='12M')
            .map(r=>[new Date(r.date).toISOString().slice(0,10),r.operatingCashFlow]));
        const rows = history.filter(r => r.date && r.periodType === '12M').map(r => ({
            date:new Date(r.date).toISOString().slice(0,10),eps:Number.isFinite(r.dilutedEPS) ? r.dilutedEPS : null,
            operatingIncome:r.operatingIncome,interest:r.interestExpense,netIncome:r.netIncome,
            operatingCash:cash.get(new Date(r.date).toISOString().slice(0,10))
        })).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3);
        if (cache.size>=500) cache.delete(cache.keys().next().value);
        cache.set(ticker,{rows,expires:Date.now()+6*3600000});
        return rows;
    } catch { return []; }
}

export function valueResearch(financials, annual, now=Date.now()) {
    const facts = financials?.valueInputs ?? {};
    const periods = annual.slice(0,3);
    const consecutive = periods.length===3 && periods.slice(1).every((r,i)=>{
        const days=(Date.parse(periods[i].date)-Date.parse(r.date))/86400000;
        return days >= 330 && days <= 400;
    });
    const normalized = consecutive && periods.every(r=>Number.isFinite(r.eps))
        ? periods.reduce((sum,r)=>sum+r.eps,0)/3 : null;
    const last = periods[0];
    const financialSector = /financial|bank|insurance/i.test(facts.sector ?? '');
    const coverage = !financialSector && last?.interest > 0 && Number.isFinite(last.operatingIncome)
        ? last.operatingIncome / last.interest : null;
    const reasons = [];
    if (facts.currency !== 'INR') reasons.push('INR reporting currency unverified');
    if (!(normalized>0)) reasons.push('Three consecutive fiscal years with positive average diluted EPS required');
    if (!(facts.bookValue>0)) reasons.push('Positive book value per share required');
    const recent = date => Number.isFinite(Date.parse(date)) && Date.parse(date)<=now && now-Date.parse(date)<=550*86400000;
    if (last && !recent(last.date)) reasons.push('Annual accounts outside the reporting window');
    if (!recent(facts.latestQuarter)) reasons.push('Recent dated balance-sheet information required');
    const cashConversion = !financialSector && last?.netIncome>0 && Number.isFinite(last.operatingCash)
        ? last.operatingCash / last.netIncome : null;
    return {periods,normalized,bookValue:facts.bookValue ?? null, currency:facts.currency ?? null,
        latestQuarter:facts.latestQuarter ?? null, sector:facts.sector ?? null, financialSector, interestCoverage:coverage,cashConversion,
        reference:reasons.length ? null : Math.sqrt(15*1.5*normalized*facts.bookValue),reasons};
}
