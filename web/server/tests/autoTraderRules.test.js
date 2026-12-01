import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBuyTrailStop } from '../services/autoTrader.js';

test('computeBuyTrailStop never trails below entry and locks fee buffer or 65% of peak gains', () => {
    const entry = 200;
    const metaBeforeTrigger = {
        entryPrice: entry,
        initialStopLoss: 180,
        stopLoss: 180,
        trailTrigger: 208,
        trailTargetPrice: 190, // legacy negative trail_target_price must be clamped
        highestSeen: 205,
    };
    assert.equal(computeBuyTrailStop(entry, metaBeforeTrigger), null);

    // Once +0.4R trigger hits, stop moves above entry (never -0.5R loss!)
    const metaAtTrigger = { ...metaBeforeTrigger, highestSeen: 208 };
    const trailedAtTrigger = computeBuyTrailStop(entry, metaAtTrigger);
    assert.ok(trailedAtTrigger !== null && trailedAtTrigger >= entry * 1.005 + 0.5);

    // On a strong run to 240 (+40), locks ~65% of peak gain (226)
    const metaAtPeak = { ...metaBeforeTrigger, highestSeen: 240 };
    const trailedAtPeak = computeBuyTrailStop(entry, metaAtPeak);
    assert.equal(trailedAtPeak, 226);
});
