import { useState } from 'react';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';

export interface Question {
  q: string;
  options: string[];
  answer: number;
  why: string;
}

export function Quiz({ questions, passMark, onPass, testId = 'quiz' }: { questions: Question[]; passMark: number; onPass: (score: number) => void; testId?: string }) {
  const [picked, setPicked] = useState<(number | null)[]>(questions.map(() => null));
  const [round, setRound] = useState(0);
  const answered = picked.filter((p) => p != null).length;
  const score = picked.filter((p, i) => p === questions[i].answer).length;
  const finished = answered === questions.length;
  const passed = finished && score / questions.length >= passMark;

  return (
    <div className="space-y-4" data-testid={testId} key={round}>
      {questions.map((qq, i) => {
        const p = picked[i];
        return (
          <fieldset key={i} className="panel p-4">
            <legend className="sr-only">Question {i + 1}</legend>
            <div className="mb-3 flex gap-3 text-[0.9375rem] font-semibold text-white"><span className="num text-white/35">{i + 1}.</span>{qq.q}</div>
            <div className="grid gap-2">
              {qq.options.map((o, k) => {
                const isPick = p === k;
                const correct = k === qq.answer;
                const state = p == null ? 'idle' : correct ? 'right' : isPick ? 'wrong' : 'dim';
                return (
                  <button key={k} type="button" disabled={p != null} onClick={() => setPicked(picked.map((x, j) => (j === i ? k : x)))} data-testid={`q${i}-o${k}`}
                    className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors ${state === 'idle' ? 'border-white/10 text-white/80 hover:border-white/30 hover:bg-white/[0.04]' : state === 'right' ? 'border-emerald-400/60 bg-emerald-400/10 text-emerald-50' : state === 'wrong' ? 'border-rose-400/60 bg-rose-400/10 text-rose-50' : 'border-white/[0.06] text-white/35'}`}>
                    <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-caption font-bold ${state === 'right' ? 'border-emerald-400 bg-emerald-400 text-[#04130b]' : state === 'wrong' ? 'border-rose-400 bg-rose-400 text-white' : 'border-white/25 text-white/50'}`}>{state === 'right' ? '✓' : state === 'wrong' ? '✕' : String.fromCharCode(65 + k)}</span>
                    {o}
                  </button>
                );
              })}
            </div>
            {p != null && (
              <p className={`mt-3 flex gap-2 rounded-lg p-3 text-[0.8125rem] leading-relaxed ${p === qq.answer ? 'bg-emerald-400/[0.07] text-emerald-100/90' : 'bg-rose-400/[0.07] text-rose-100/90'}`}>
                {p === qq.answer ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
                <span>{qq.why}</span>
              </p>
            )}
          </fieldset>
        );
      })}
      {finished && (
        <div className={`flex flex-wrap items-center gap-3 rounded-xl border p-4 ${passed ? 'border-emerald-400/40 bg-emerald-400/10' : 'border-amber-400/40 bg-amber-400/10'}`} data-testid={`${testId}-result`}>
          <div className="num text-2xl font-extrabold text-white">{score}/{questions.length}</div>
          <div className="flex-1 text-sm text-white/80">{passed ? 'Passed. Nicely done.' : `You need ${Math.ceil(passMark * questions.length)} to pass. Re-read the explanations above and try again.`}</div>
          {passed ? (
            <button type="button" className="btn-primary" onClick={() => onPass(score)} data-testid={`${testId}-claim`}>Complete lesson</button>
          ) : (
            <button type="button" className="btn-ghost" onClick={() => { setPicked(questions.map(() => null)); setRound(round + 1); }}><RotateCcw className="h-4 w-4" /> Retry</button>
          )}
        </div>
      )}
    </div>
  );
}
