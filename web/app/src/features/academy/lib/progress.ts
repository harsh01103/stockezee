/**
 * Academy progress, stored in localStorage.
 *
 * v3 adds per-part exams and the final certification. Progress saved by the older 7-module course
 * (`studystock.academy.v2`) is migrated once: lesson ids that still exist keep their completion and
 * quiz scores; ids that were merged into new lessons are mapped across.
 */

export const KEY_V2 = 'studystock.academy.v2';
export const KEY_V3 = 'studystock.academy.v3';

export interface ExamRecord {
  best: number;
  total: number;
  passedAt?: string;
}

export interface ProgressV3 {
  v: 3;
  done: string[];
  scores: Record<string, number>;
  /** Current lesson id. */
  at: string;
  /** Exam results keyed by part id, plus 'final'. */
  exams: Record<string, ExamRecord>;
  /** Kept from the old course for the record; it does not grant the new certificate. */
  legacyExamPassedAt?: string;
}

interface ProgressV2 {
  done: string[];
  scores: Record<string, number>;
  at: string;
  examPassedAt?: string;
}

/** Old lesson ids whose content moved into a lesson with a different id. */
export const RENAMED: Record<string, string> = {
  candles: 'cs-construction',
  patterns: 'cs-lab',
  directional: 'bull-call-spread',
  neutral: 'iron-condor',
  volatile: 'long-straddle',
  hedging: 'protective-puts',
};

export function emptyProgress(firstLesson: string): ProgressV3 {
  return { v: 3, done: [], scores: {}, at: firstLesson, exams: {} };
}

export function migrateV2(old: ProgressV2, validIds: Set<string>, firstLesson: string): ProgressV3 {
  const map = (id: string) => (validIds.has(id) ? id : RENAMED[id] && validIds.has(RENAMED[id]) ? RENAMED[id] : null);
  const done = [...new Set(old.done.map(map).filter((x): x is string => x != null))];
  const scores: Record<string, number> = {};
  for (const [id, s] of Object.entries(old.scores ?? {})) {
    const m = map(id);
    if (m && m === id) scores[m] = Math.max(scores[m] ?? 0, s);
  }
  const at = map(old.at) ?? firstLesson;
  return { v: 3, done, scores, at, exams: {}, legacyExamPassedAt: old.examPassedAt };
}

/** Reads v3, or migrates v2, or starts fresh. Never throws. */
export function loadProgress(storage: Pick<Storage, 'getItem'> | null, validIds: Set<string>, firstLesson: string): ProgressV3 {
  try {
    const v3 = storage?.getItem(KEY_V3);
    if (v3) {
      const p = JSON.parse(v3) as ProgressV3;
      if (p && p.v === 3 && Array.isArray(p.done)) {
        return { ...emptyProgress(firstLesson), ...p, done: p.done.filter((id) => validIds.has(id)), at: validIds.has(p.at) ? p.at : firstLesson, exams: p.exams ?? {} };
      }
    }
    const v2 = storage?.getItem(KEY_V2);
    if (v2) {
      const p = JSON.parse(v2) as ProgressV2;
      if (p && Array.isArray(p.done)) return migrateV2(p, validIds, firstLesson);
    }
  } catch {
    /* corrupted storage: start fresh */
  }
  return emptyProgress(firstLesson);
}

export function recordExam(p: ProgressV3, key: string, score: number, total: number, passMark: number, now = new Date()): ProgressV3 {
  const prev = p.exams[key];
  const passed = score / total >= passMark;
  return {
    ...p,
    exams: {
      ...p.exams,
      [key]: { best: Math.max(prev?.best ?? 0, score), total, passedAt: prev?.passedAt ?? (passed ? now.toISOString() : undefined) },
    },
  };
}

export function completeLesson(p: ProgressV3, id: string, score?: number): ProgressV3 {
  return {
    ...p,
    done: p.done.includes(id) ? p.done : [...p.done, id],
    scores: score != null ? { ...p.scores, [id]: Math.max(score, p.scores[id] ?? 0) } : p.scores,
  };
}
