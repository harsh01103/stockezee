export class FusionEngine {
    // Score only observed factors. Attach filing evidence separately from the numeric ranking.
    static generateOpportunityScore(data) {
        const states = {STRONG_RISK_ON:100, RISK_ON:80, SELECTIVE_BULL:65, NEUTRAL:50, SELECTIVE_BEAR:35, RISK_OFF:0};
        const momentum = Math.min(100, 50 * data.momentum.ratio + (data.momentum.relVol > 1.5 ? 10 : 0));
        const setupBonus = ['VCP_BREAKOUT','NEAR_RECORDED_HIGH','CUP_AND_HANDLE','NR7_CONTRACTION','INSIDE_BAR',
            'ASCENDING_TRIANGLE','HH_HL_TREND'].includes(data.technical.pattern) ? 15 : 0;
        const technical = Math.min(100, data.technical.quality + setupBonus + (data.technical.isNearPivot ? 15 : 0));
        const factors = [[states[data.regime.state],10],[momentum,25],[technical,25],
            [data.fundamentals?.score,20],[data.rotation?.score,10]].filter(([value]) => Number.isFinite(value));
        const weight = factors.reduce((sum,[,w]) => sum+w,0);
        if (!weight) return 0;
        const score = factors.reduce((sum,[value,w]) => sum+value*w,0) / weight;
        const weakFinancials = Number.isFinite(data.fundamentals?.score) && data.fundamentals.score <= 30;
        return Math.max(0, Math.min(100, score - (weakFinancials ? 30 : 0)));
    }

    /**
     * Determine Trade Readiness based on Risk/Reward and setup proximity.
     */
    static evaluateReadiness(score, currentPrice, entryTrigger, stopLoss, target) {
        if (score < 50) return 'REJECTED'; // Only accept high-quality setups now that scoring is robust

        const risk = entryTrigger - stopLoss;
        const reward = target - entryTrigger;
        const riskReward = risk > 0 ? reward / risk : 0;

        if (riskReward < 1.5) return 'REJECTED'; // Hard mathematical filter

        const dist = (entryTrigger - currentPrice) / currentPrice;

        if (dist <= 0.01 && dist >= -0.02) {
            return 'READY'; // Breaking out or within 1% of pivot
        } else if (dist > 0.01 && dist <= 0.04) {
            return 'NEAR_TRIGGER'; // 1% to 4% below pivot
        } else if (dist > 0.04 && dist <= 0.15) {
            return 'DEVELOPING'; // Approaching pivot
        } else if (dist < -0.02) {
            return 'EXTENDED'; // Too far above pivot, wait for pullback
        }

        return 'DEVELOPING';
    }

    /**
     * Generates a deterministic, fundamental+technical explanation.
     */
    static generateThesis(data, score, readiness) {
        const price = n => n.toLocaleString('en-IN', {maximumFractionDigits:2});
        const pivot = data.technical.pivot;
        const lines = [
            `Over 66 matched sessions the stock’s growth factor was ${data.momentum.ratio.toFixed(3)}× its benchmark (${data.momentum.benchmark}).`,
            `The latest volume was ${data.momentum.relVol.toFixed(2)}× the previous 20-session average.`,
            `The setup uses a pivot of ₹${price(pivot)} and an invalidation level of ₹${price(data.stop)}. The 20-session average true range was ₹${price(data.atr)}.`,
        ];
        const metrics = data.fundamentals?.metrics;
        for (const [key,label] of [['revenueGrowth','Revenue growth'],['profitMargin','Net profit margin'],['roe','Return on equity']]) {
            if (Number.isFinite(metrics?.[key])) lines.push(`${label} reported by Yahoo Finance was ${(metrics[key]*100).toFixed(1)}%.`);
        }
        if (!Number.isFinite(data.fundamentals?.score)) lines.push('Financial statement inputs were unavailable and excluded from the score.');
        if (!data.documents.length) lines.push('No source documents were available for this assessment.');
        return {summary:`${data.symbol} closed at ₹${price(data.close)} on ${data.date}, ${(100*Math.abs(data.close/pivot-1)).toFixed(1)}% ${data.close >= pivot ? 'above' : 'below'} the pivot. The scan classified the setup as ${readiness.toLowerCase().replaceAll('_',' ')}.`,
            bulletPoints:lines, score:score.toFixed(1), documents:data.documents, asOf:data.date};
    }
}
