import { expect, it } from 'vitest';
import { estimateCashPosition } from './positionSize';

it('limits whole shares by both the loss budget and cash including costs', () => {
    expect(estimateCashPosition(100,95,110,5000,60,1)).toEqual({shares:10, lossAtStop:60, netAtTarget:90});
    expect(estimateCashPosition(100,95,110,200,60,1)?.shares).toBe(1);
    expect(estimateCashPosition(100,95,110,100,60,1)?.shares).toBe(0);
});

it('exposes negative net reward and rejects unusable inputs', () => {
    expect(estimateCashPosition(100,95,102,1000,100,3)?.netAtTarget).toBeLessThan(0);
    expect(estimateCashPosition(100,100,110,5000,60,1)).toBeNull();
    expect(estimateCashPosition(100,95,110,Infinity,60,1)).toBeNull();
});
