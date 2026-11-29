import { Fragment, type ReactNode } from 'react';
import { Example, Formula, Md, Tip, Warn, type Ctx, type Question, type Section } from './types';

/* Non-component lesson builders live here so types.tsx only exports components (fast refresh). */

export type Block = string | ReactNode | ((ctx: Ctx) => ReactNode);

function renderBlock(b: Block, ctx: Ctx): ReactNode {
  if (typeof b === 'string') return <Md text={b} />;
  if (typeof b === 'function') return (b as (c: Ctx) => ReactNode)(ctx);
  return b;
}

/** A lesson section built from markdown-lite strings, elements or ctx-aware render functions. */
export function sec(title: string, ...blocks: Block[]): Section {
  return {
    title,
    body: (ctx) => (
      <>
        {blocks.map((b, i) => (
          <Fragment key={i}>{renderBlock(b, ctx)}</Fragment>
        ))}
      </>
    ),
  };
}

export const ex = (title: string, text: string) => <Example title={title}><div className="space-y-2 [&_p]:text-sm"><Md text={text} /></div></Example>;
export const tip = (text: string, title?: string) => <Tip title={title}><Md text={text} /></Tip>;
export const warn = (text: string, title?: string) => <Warn title={title}><Md text={text} /></Warn>;
export const formula = (f: ReactNode, note?: ReactNode) => <Formula note={note}>{f}</Formula>;

/** Compact question builder: q(question, options, answerIndex, why). */
export const q = (question: string, options: string[], answer: number, why: string): Question => ({ q: question, options, answer, why });
