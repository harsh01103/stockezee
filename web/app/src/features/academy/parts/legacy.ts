/** Brings lessons from the first 7-module course into the 13-part Academy, adding the new required pieces. */
import { CAPSTONE, MARKET, RISK, STRATEGIES } from '../curriculumAdvanced';
import { FOUNDATIONS, GREEKS, PRICING } from '../curriculumFoundations';
import type { Lesson, Question, Section } from '../types';

const OLD = [FOUNDATIONS, PRICING, GREEKS, MARKET, STRATEGIES, RISK, CAPSTONE].flatMap((m) => m.lessons);

export interface LegacyExtras {
  mistakes: string[];
  quiz: Question[];
  demo?: Lesson['demo'];
  terms?: string[];
  title?: string;
  summary?: string;
  /** Sections appended after the original ones. */
  more?: Section[];
}

export function legacy(id: string, x: LegacyExtras): Lesson {
  const old = OLD.find((l) => l.id === id);
  if (!old) throw new Error(`Unknown legacy lesson ${id}`);
  return {
    ...old,
    title: x.title ?? old.title,
    summary: x.summary ?? old.summary,
    sections: [...old.sections, ...(x.more ?? [])],
    mistakes: x.mistakes,
    quiz: [...old.quiz, ...x.quiz],
    demo: x.demo,
    terms: x.terms,
  };
}
