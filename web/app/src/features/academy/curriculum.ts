/** The 13-part Academy. Each part lives in its own file under ./parts. */
import type { Lesson, Part } from './types';
import { PART1 } from './parts/part01-basics';
import { PART2 } from './parts/part02-pricing';
import { PART3 } from './parts/part03-calls';
import { PART4 } from './parts/part04-call-spreads';
import { PART5 } from './parts/part05-puts';
import { PART6 } from './parts/part06-combinations';
import { PART7 } from './parts/part07-arbitrage';
import { PART8 } from './parts/part08-index';
import { PART9 } from './parts/part09-volatility';
import { PART10 } from './parts/part10-risk';
import { PART11 } from './parts/part11-practice';
import { PART12 } from './parts/part12-real-world';
import { PART13 } from './parts/part13-candles';

export const PARTS: Part[] = [PART1, PART2, PART3, PART4, PART5, PART6, PART7, PART8, PART9, PART10, PART11, PART12, PART13];

export interface Located {
  lesson: Lesson;
  part: Part;
  /** Position in the whole course (0-based). */
  n: number;
}

export const ALL: Located[] = PARTS.flatMap((part) => part.lessons.map((lesson) => ({ lesson, part }))).map((x, n) => ({ ...x, n }));
export const LESSON_IDS = new Set(ALL.map((x) => x.lesson.id));
export const TOTAL_MINUTES = ALL.reduce((a, x) => a + x.lesson.minutes, 0);

/** Pass marks. */
export const LESSON_PASS = 2 / 3;
export const EXAM_PASS = 0.75;
/** Questions per lesson in a part exam, and per part in the final exam. */
export const PART_EXAM_PER_LESSON = 1;
export const FINAL_PER_PART = 2;
