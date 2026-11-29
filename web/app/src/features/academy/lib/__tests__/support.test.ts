import { describe, expect, it } from 'vitest';
import { buildExam, hash, shuffle, shuffleOptions } from '../exam';
import { KEY_V2, KEY_V3, completeLesson, loadProgress, migrateV2, recordExam } from '../progress';
import { search, type SearchDoc } from '../search';
import { BUNDLED_DAY, chainAt, indexAtTime, isDayFile, isManifest, manifestBytes, parseDay, quoteAt, yearsLeftAt } from '../recorded';

const store = (o: Record<string, string>) => ({ getItem: (k: string) => o[k] ?? null });
const ids = new Set(['derivatives', 'options-101', 'cs-construction', 'cs-lab', 'bull-call-spread']);

describe('progress', () => {
  it('migrates v2 progress, mapping renamed lessons and dropping unknown ones', () => {
    const v2 = { done: ['derivatives', 'candles', 'patterns', 'gone'], scores: { derivatives: 3, gone: 2 }, at: 'directional', examPassedAt: '2026-01-01' };
    const p = migrateV2(v2, ids, 'derivatives');
    expect(p.done).toEqual(['derivatives', 'cs-construction', 'cs-lab']);
    expect(p.scores).toEqual({ derivatives: 3 });
    expect(p.at).toBe('bull-call-spread');
    expect(p.legacyExamPassedAt).toBe('2026-01-01');
    expect(p.exams).toEqual({});
  });
  it('prefers v3, falls back to v2, survives bad JSON', () => {
    const v3 = JSON.stringify({ v: 3, done: ['options-101', 'zzz'], scores: {}, at: 'zzz', exams: { p1: { best: 5, total: 6 } } });
    const a = loadProgress(store({ [KEY_V3]: v3, [KEY_V2]: JSON.stringify({ done: ['derivatives'], scores: {}, at: 'derivatives' }) }), ids, 'derivatives');
    expect(a.done).toEqual(['options-101']);
    expect(a.at).toBe('derivatives');
    expect(a.exams.p1.best).toBe(5);
    expect(loadProgress(store({ [KEY_V2]: JSON.stringify({ done: ['derivatives'], scores: {}, at: 'derivatives' }) }), ids, 'derivatives').done).toEqual(['derivatives']);
    expect(loadProgress(store({ [KEY_V3]: '{nope' }), ids, 'derivatives').done).toEqual([]);
    expect(loadProgress(null, ids, 'derivatives').at).toBe('derivatives');
  });
  it('records exams and lessons', () => {
    let p = loadProgress(null, ids, 'derivatives');
    p = recordExam(p, 'p1', 4, 10, 0.75, new Date('2026-02-02'));
    expect(p.exams.p1.passedAt).toBeUndefined();
    p = recordExam(p, 'p1', 9, 10, 0.75, new Date('2026-02-03'));
    expect(p.exams.p1).toEqual({ best: 9, total: 10, passedAt: '2026-02-03T00:00:00.000Z' });
    p = recordExam(p, 'p1', 2, 10, 0.75);
    expect(p.exams.p1.best).toBe(9);
    p = completeLesson(completeLesson(p, 'derivatives', 2), 'derivatives', 1);
    expect(p.done).toEqual(['derivatives']);
    expect(p.scores.derivatives).toBe(2);
  });
});

describe('exam builder', () => {
  const q = (n: number) => ({ q: `Q${n}`, options: ['a', 'b', 'c', 'All of the above'], answer: n % 4, why: '' });
  it('shuffles deterministically and keeps the right answer', () => {
    expect(shuffle([1, 2, 3, 4, 5], 9)).toEqual(shuffle([1, 2, 3, 4, 5], 9));
    expect(hash('x')).toBe(hash('x'));
    for (let n = 0; n < 8; n++) {
      const orig = q(n);
      const s = shuffleOptions(orig, n * 7);
      expect(s.options[s.answer]).toBe(orig.options[orig.answer]);
      expect(s.options[3]).toBe('All of the above');
    }
  });
  it('takes questions from every lesson and varies by attempt', () => {
    const lessons = [{ id: 'a', quiz: [q(0), q(1), q(2)] }, { id: 'b', quiz: [q(3), q(4), q(5)] }, { id: 'c', quiz: [] }];
    const e0 = buildExam(lessons, 1, 0, 'p1');
    const e1 = buildExam(lessons, 1, 1, 'p1');
    expect(e0).toHaveLength(2);
    expect(e0.map((x) => x.q).sort()).not.toEqual(e1.map((x) => x.q).sort());
    expect(buildExam(lessons, 2, 0, 'p1')).toHaveLength(4);
  });
});

describe('search', () => {
  const docs: SearchDoc[] = [
    { kind: 'lesson', id: 'theta', title: 'Theta: time decay', where: 'Part 2', text: 'options lose value every day' },
    { kind: 'term', id: 't-theta', title: 'Theta', where: 'Glossary', text: 'daily time decay' },
    { kind: 'lesson', id: 'iron', title: 'Iron condor', where: 'Part 6', text: 'range bound defined risk' },
  ];
  it('ranks title matches and requires every word', () => {
    expect(search(docs, 'theta').map((h) => h.id)).toEqual(['t-theta', 'theta']);
    expect(search(docs, 'time decay').map((h) => h.id).sort()).toEqual(['t-theta', 'theta']);
    expect(search(docs, 'condor risk').map((h) => h.id)).toEqual(['iron']);
    expect(search(docs, 'x')).toEqual([]);
    expect(search(docs, 'zebra')).toEqual([]);
  });
});

describe('recorded data', () => {
  it('parses the bundled day', () => {
    expect(BUNDLED_DAY.date).toBe('2026-06-23');
    expect(BUNDLED_DAY.candles.length).toBeGreaterThan(200);
    expect(BUNDLED_DAY.parityIndex).toBe(true);
    expect(BUNDLED_DAY.hasBook).toBe(false);
    expect(yearsLeftAt(BUNDLED_DAY, 0) * 365).toBeGreaterThan(6);
    const k = BUNDLED_DAY.strikes[10];
    expect(quoteAt(BUNDLED_DAY, 100, k, 'CE').ltp).not.toBeNull();
    expect(quoteAt(BUNDLED_DAY, 100, 1, 'CE').ltp).toBeNull();
    const chain = chainAt(BUNDLED_DAY, 100);
    expect(chain.filter((r) => r.ceIv != null).length).toBeGreaterThan(5);
    expect(BUNDLED_DAY.times[indexAtTime(BUNDLED_DAY, '13:00')]).toBe('13:00');
  });
  it('validates and parses exporter files', () => {
    const f = { v: 2, meta: { date: '2026-07-01', underlying: 'NIFTY', expiry: '2026-07-07', lotSize: 65, rate: 0.065 }, strikes: [100], times: ['09:15', '09:16', '09:17'], filled: [2], spot: { o: [1, 2, 2], h: [2, 3, 2], l: [1, 0, 2], c: [2, 2, 2] }, ce: [[1], [1], [1]], pe: [[1], [1], [1]], ceB: [[2], [2], [2]], ceA: [[3], [3], [3]] };
    expect(isDayFile(f)).toBe(true);
    expect(isDayFile({ meta: {} })).toBe(false);
    const d = parseDay(f);
    expect(d.hasBook).toBe(true);
    expect(d.parityIndex).toBe(false);
    expect(d.candles).toHaveLength(1); // the bad candle (low 0) and the carried-forward minute are dropped
    expect(quoteAt(d, 1, 100, 'CE')).toEqual({ ltp: 1, bid: 0.9, ask: 1.15 }); // 1 − 2×0.05, 1 + 3×0.05
    expect(quoteAt(d, 1, 100, 'PE').bid).toBeNull();
    const m = { version: 2, days: [{ date: '2026-07-01', weekday: 'Wednesday', minutes: 375, underlyings: ['NIFTY'], NIFTY: { bytes: 100 } }] };
    expect(isManifest(m)).toBe(true);
    expect(isManifest({})).toBe(false);
    expect(manifestBytes(m, 'NIFTY')).toBe(100);
    expect(manifestBytes(m, 'BANKNIFTY')).toBe(0);
  });
});
