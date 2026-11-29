import { describe, expect, it } from 'vitest';
import { ALL, FINAL_PER_PART, LESSON_IDS, PARTS } from '../curriculum';
import { GLOSSARY } from '../glossary';
import { buildExam } from '../lib/exam';
import { RENAMED } from '../lib/progress';
import { TOOLS } from '../tools';

describe('curriculum structure', () => {
  it('has 13 parts and about 90–115 lessons', () => {
    expect(PARTS).toHaveLength(13);
    expect(PARTS.map((p) => p.n)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
    expect(ALL.length).toBeGreaterThanOrEqual(90);
    expect(ALL.length).toBeLessThanOrEqual(115);
  });

  it('lesson ids are unique', () => {
    expect(LESSON_IDS.size).toBe(ALL.length);
  });

  it('every lesson has explanation sections, mistakes, takeaways and a 4–6 question quiz', () => {
    for (const { lesson: l } of ALL) {
      expect(l.sections.length, l.id).toBeGreaterThanOrEqual(1);
      expect(l.mistakes.length, l.id).toBeGreaterThanOrEqual(3);
      expect(l.takeaways.length, l.id).toBeGreaterThanOrEqual(3);
      expect(l.quiz.length, l.id).toBeGreaterThanOrEqual(4);
      expect(l.quiz.length, l.id).toBeLessThanOrEqual(6);
      expect(l.minutes, l.id).toBeGreaterThan(0);
      for (const q of l.quiz) {
        expect(q.answer, `${l.id}: ${q.q}`).toBeGreaterThanOrEqual(0);
        expect(q.answer, `${l.id}: ${q.q}`).toBeLessThan(q.options.length);
        expect(new Set(q.options).size, `${l.id}: ${q.q}`).toBe(q.options.length);
        expect(q.why.length, `${l.id}: ${q.q}`).toBeGreaterThan(5);
      }
    }
  });

  it('section titles are unique within each lesson (they are React keys)', () => {
    for (const { lesson: l } of ALL) expect(new Set(l.sections.map((s) => s.title)).size, l.id).toBe(l.sections.length);
  });

  it('demo moments point inside the recorded day', () => {
    for (const { lesson: l } of ALL) if (l.demo) {
      expect(l.demo.at, l.id).toBeGreaterThanOrEqual(0);
      expect(l.demo.at, l.id).toBeLessThan(251);
    }
  });
});

describe('glossary', () => {
  const names = new Set(GLOSSARY.map((g) => g.term));
  it('has unique terms with definitions', () => {
    expect(names.size).toBe(GLOSSARY.length);
    for (const g of GLOSSARY) expect(g.def.length, g.term).toBeGreaterThan(10);
  });
  it('covers every term a lesson relies on', () => {
    const missing = ALL.flatMap(({ lesson }) => (lesson.terms ?? []).filter((t) => !names.has(t)).map((t) => `${lesson.id}: ${t}`));
    expect(missing).toEqual([]);
  });
  it('every lesson declares its key terms', () => {
    for (const { lesson } of ALL) expect(lesson.terms?.length ?? 0, lesson.id).toBeGreaterThan(0);
  });
});

describe('links between pieces', () => {
  it('every tool links to an existing lesson', () => {
    for (const t of TOOLS) expect(LESSON_IDS.has(t.lesson), t.id).toBe(true);
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(TOOLS.length);
  });
  it('renamed legacy lessons map to existing lessons', () => {
    for (const [from, to] of Object.entries(RENAMED)) expect(LESSON_IDS.has(to), `${from} → ${to}`).toBe(true);
  });
  it('every part exam and the final exam can be built', () => {
    for (const p of PARTS) {
      const exam = buildExam(p.lessons, 1, 0, p.id);
      expect(exam.length, p.id).toBe(p.lessons.length);
    }
    const pool = PARTS.flatMap((p) => p.lessons.slice(0, FINAL_PER_PART));
    expect(buildExam(pool, 1, 0, 'final')).toHaveLength(PARTS.length * FINAL_PER_PART);
  });
});
