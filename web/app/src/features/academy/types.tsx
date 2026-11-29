import type { ReactNode } from 'react';
import type { DemoLab } from '@/features/demo/useDemoLab';
import type { Question } from './Quiz';

export type { Question };

export interface Ctx {
  lab: DemoLab;
  /** Opens the Demo Lab at candle `i` of the bundled recorded day (23 Jun 2026). */
  jumpTo: (i: number) => void;
  openTerminal: () => void;
}

export interface Section {
  title: string;
  body: (ctx: Ctx) => ReactNode;
}

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  summary: string;
  sections: Section[];
  /** Shown as its own "Common mistakes" step before the quiz. */
  mistakes: string[];
  takeaways: string[];
  quiz: Question[];
  /** A recorded moment in the Demo Lab that illustrates the lesson (candle index on the recorded day). */
  demo?: { at: number; label: string };
  /** Glossary terms this lesson relies on (validated against the glossary in tests). */
  terms?: string[];
}

export type Level = 'Beginner' | 'Intermediate' | 'Advanced' | 'Capstone';

export interface Part {
  id: string;
  n: number;
  title: string;
  level: Level;
  blurb: string;
  lessons: Lesson[];
}

/** Lessons written for the first 7-module course; enriched with mistakes and extra questions in parts/legacy.ts. */
export type LegacyLesson = Omit<Lesson, 'mistakes'> & { mistakes?: string[] };

/** The first course's module shape (curriculumFoundations / curriculumAdvanced). */
export interface Module {
  id: string;
  title: string;
  level: Level;
  blurb: string;
  lessons: LegacyLesson[];
}

/* ------------------------------------------------------------------ */
/* Typography helpers shared by all lessons.                            */
/* ------------------------------------------------------------------ */
export const P = ({ children }: { children: ReactNode }) => <p className="text-[0.9375rem] leading-[1.75] text-white/75">{children}</p>;
export const B = ({ children }: { children: ReactNode }) => <b className="font-semibold text-white">{children}</b>;
export const H = ({ children }: { children: ReactNode }) => <h4 className="pt-1 text-[0.9375rem] font-bold text-white">{children}</h4>;
export const UL = ({ items }: { items: ReactNode[] }) => <ul className="list-disc space-y-1.5 pl-5 text-[0.9375rem] leading-relaxed text-white/75 marker:text-emerald-400/70">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
export const OL = ({ items }: { items: ReactNode[] }) => <ol className="list-decimal space-y-1.5 pl-5 text-[0.9375rem] leading-relaxed text-white/75 marker:font-semibold marker:text-emerald-400/80">{items.map((x, i) => <li key={i}>{x}</li>)}</ol>;
export const Tip = ({ children, title = 'Try this' }: { children: ReactNode; title?: string }) => (
  <div className="rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] p-4 text-sm leading-relaxed text-emerald-50/90"><div className="mb-1 text-xs font-bold uppercase tracking-wider text-emerald-300">{title}</div>{children}</div>
);
export const Warn = ({ children, title = 'Watch out' }: { children: ReactNode; title?: string }) => (
  <div className="rounded-xl border border-amber-400/30 bg-amber-400/[0.07] p-4 text-sm leading-relaxed text-amber-50/90"><div className="mb-1 text-xs font-bold uppercase tracking-wider text-amber-300">{title}</div>{children}</div>
);
export const Example = ({ children, title = 'Worked example' }: { children: ReactNode; title?: string }) => (
  <div className="rounded-xl border border-sky-400/25 bg-sky-400/[0.05] p-4 text-sm leading-relaxed text-white/80" data-testid="worked-example"><div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-sky-300">{title}</div>{children}</div>
);
export const Formula = ({ children, note }: { children: ReactNode; note?: ReactNode }) => (
  <div className="rounded-xl border border-white/10 bg-black/30 px-4 py-3"><div className="num text-center text-[0.9375rem] font-semibold text-white">{children}</div>{note && <div className="mt-1 text-center text-xs text-white/45">{note}</div>}</div>
);
export const Table = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
  <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
    <table className="w-full min-w-[520px] text-[0.8125rem]">
      <thead className="bg-white/[0.03] text-left text-caption uppercase tracking-wider text-white/45"><tr>{head.map((h, i) => <th key={`${h}-${i}`} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-white/[0.05]">{r.map((c, j) => <td key={j} className={`px-3 py-2 align-top ${j === 0 ? 'font-semibold text-white' : 'text-white/70'}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  </div>
);
export const TerminalLink = ({ ctx, children }: { ctx: Ctx; children: ReactNode }) => (
  <button type="button" onClick={ctx.openTerminal} className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-400/10 px-3 py-1.5 text-[0.8125rem] font-semibold text-sky-100 hover:bg-sky-400/20">{children} →</button>
);
export const DemoJump = ({ ctx, at, children }: { ctx: Ctx; at: number; children: ReactNode }) => (
  <button type="button" onClick={() => ctx.jumpTo(at)} className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-400/10 px-3 py-1.5 text-[0.8125rem] font-semibold text-sky-100 hover:bg-sky-400/20" data-testid="demo-jump">{children} →</button>
);

/* ------------------------------------------------------------------ */
/* Markdown-lite: lessons are written as plain text with a tiny syntax. */
/*   blank line = new block, "- " bullets, "1. " numbered list,          */
/*   "| a | b |" table rows (first row is the header),                   */
/*   **bold**, *italic*, `number` (monospace figure).                    */
/* ------------------------------------------------------------------ */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) out.push(<B key={k++}>{tok.slice(2, -2)}</B>);
    else if (tok.startsWith('`')) out.push(<span key={k++} className="num font-semibold text-white">{tok.slice(1, -1)}</span>);
    else out.push(<i key={k++}>{tok.slice(1, -1)}</i>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Md({ text }: { text: string }) {
  const blocks = text.trim().split(/\n\s*\n/);
  return (
    <>
      {blocks.map((raw, i) => {
        const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
        if (lines.every((l) => l.startsWith('- '))) return <UL key={i} items={lines.map((l) => inline(l.slice(2)))} />;
        if (lines.every((l) => /^\d+\.\s/.test(l))) return <OL key={i} items={lines.map((l) => inline(l.replace(/^\d+\.\s/, '')))} />;
        if (lines.every((l) => l.startsWith('|'))) {
          const cells = lines.filter((l) => !/^\|\s*-/.test(l)).map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
          return <Table key={i} head={cells[0]} rows={cells.slice(1).map((r) => r.map((c) => inline(c)))} />;
        }
        return <P key={i}>{inline(lines.join(' '))}</P>;
      })}
    </>
  );
}
