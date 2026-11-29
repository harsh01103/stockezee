export function estimateCashPosition(entry:number, stop:number, target:number, cash:number, budget:number, costs:number) {
    if (![entry,stop,target,cash,budget,costs].every(Number.isFinite) ||
        stop<=0 || entry<=stop || target<=entry || cash<=0 || budget<=0 || costs<0) return null;
    const risk = entry-stop+costs;
    const shares = Math.floor(Math.min(budget/risk, cash/(entry+costs)));
    return { shares, lossAtStop:shares*risk, netAtTarget:shares*(target-entry-costs) };
}
