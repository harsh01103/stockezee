/** Builds end-of-part and final exams from the lesson question pool, with shuffled answer order. */
import type { Question } from '../Quiz';

/** Deterministic string hash (FNV-1a) used as a shuffle seed, so an exam is stable per attempt number. */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(xs: T[], seed: number): T[] {
  const r = rng(seed);
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Shuffles a question's options and remaps the answer index. "All of the above"-style options stay last. */
export function shuffleOptions(q: Question, seed: number): Question {
  const pinned = (o: string) => /^(all|none|both) of/i.test(o);
  const order = q.options.map((_, i) => i);
  const free = order.filter((i) => !pinned(q.options[i]));
  const fixed = order.filter((i) => pinned(q.options[i]));
  const perm = [...shuffle(free, seed), ...fixed];
  return { ...q, options: perm.map((i) => q.options[i]), answer: perm.indexOf(q.answer) };
}

export interface PoolLesson {
  id: string;
  quiz: Question[];
}

/**
 * Picks `perLesson` questions from each lesson (rotating with the attempt number so a retake shows
 * different questions where possible), then shuffles question and option order.
 */
export function buildExam(lessons: PoolLesson[], perLesson: number, attempt: number, key: string): Question[] {
  const picked: Question[] = [];
  for (const l of lessons) {
    if (!l.quiz.length) continue;
    for (let k = 0; k < perLesson; k++) picked.push(l.quiz[(attempt * perLesson + k + hash(l.id)) % l.quiz.length]);
  }
  const unique = [...new Set(picked)];
  const seed = hash(`${key}#${attempt}`);
  return shuffle(unique, seed).map((q, i) => shuffleOptions(q, seed + i));
}
