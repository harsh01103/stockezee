import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Award, BookOpen, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Circle, Clock, GraduationCap, LibraryBig, ListChecks, PlayCircle, Search, Sparkles, Trophy, Wrench, X } from 'lucide-react';
import { useAuth } from '@/context/AuthProvider';
import type { DemoLab } from '@/features/demo/useDemoLab';
import { ALL, EXAM_PASS, FINAL_PER_PART, LESSON_IDS, LESSON_PASS, PARTS, PART_EXAM_PER_LESSON, TOTAL_MINUTES } from './curriculum';
import { GLOSSARY } from './glossary';
import { buildExam, hash, shuffle } from './lib/exam';
import { KEY_V3, completeLesson, loadProgress, recordExam, type ProgressV3 } from './lib/progress';
import { search, type SearchDoc } from './lib/search';
import { Quiz } from './Quiz';
import { TOOLS } from './tools';
import type { Ctx, Level, Part } from './types';

type View = { kind: 'lesson' } | { kind: 'exam'; part: string } | { kind: 'final' } | { kind: 'glossary'; q?: string } | { kind: 'tools'; tool?: string } | { kind: 'map' };

const levelTone: Record<Level, string> = {
  Beginner: 'bg-emerald-400/15 text-emerald-300',
  Intermediate: 'bg-sky-400/15 text-sky-300',
  Advanced: 'bg-purple-400/15 text-purple-300',
  Capstone: 'bg-amber-400/15 text-amber-300',
};

function Ring({ pct, size = 64 }: { pct: number; size?: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 64 64" style={{ width: size, height: size }} className="-rotate-90" aria-hidden>
      <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
      <circle cx="32" cy="32" r={r} fill="none" stroke="#26d29a" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} className="transition-all duration-700" />
    </svg>
  );
}

function Certificate({ name, title, detail, date, score, testId = 'certificate' }: { name: string; title: string; detail: string; date: string; score: string; testId?: string }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-amber-300/40 bg-gradient-to-br from-[#1a1508] via-[#0f1219] to-[#081a13] p-8 text-center" data-testid={testId}>
      <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-amber-400/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-20 -right-20 h-64 w-64 rounded-full bg-emerald-400/10 blur-3xl" />
      <Trophy className="mx-auto h-10 w-10 text-amber-300" />
      <div className="mt-3 text-xs font-bold uppercase tracking-[0.3em] text-amber-200/70">Certificate of completion</div>
      <div className="mt-4 text-3xl font-extrabold tracking-tight text-white">{name}</div>
      <p className="mx-auto mt-2 max-w-md text-sm text-white/65">has completed <b className="text-white">{title}</b>. {detail}</p>
      <div className="mt-5 flex justify-center gap-8 text-xs text-white/50">
        <div><div className="num text-lg font-bold text-white">{score}</div>exam score</div>
        <div><div className="text-lg font-bold text-white">{new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>passed</div>
      </div>
      <p className="mt-4 text-caption text-white/35">Stockezee Options Academy · an educational course, not a professional qualification.</p>
    </div>
  );
}

export function OptionsAcademy({ lab, jumpTo, onOpenTerminal }: { lab: DemoLab; jumpTo: (i: number) => void; onOpenTerminal?: () => void }) {
  const { user } = useAuth();
  const [prog, setProg] = useState<ProgressV3>(() => loadProgress(typeof localStorage === 'undefined' ? null : localStorage, LESSON_IDS, ALL[0].lesson.id));
  const [view, setView] = useState<View>({ kind: 'lesson' });
  const [step, setStep] = useState(0);
  const [readAll, setReadAll] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const cur = ALL.find((x) => x.lesson.id === prog.at) ?? ALL[0];
  const [open, setOpen] = useState<Record<string, boolean>>(() => ({ [cur.part.id]: true }));
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(KEY_V3, JSON.stringify(prog));
    } catch {
      /* storage unavailable: progress lasts for this visit only */
    }
  }, [prog]);

  const { lesson, part } = cur;
  const isDone = (id: string) => prog.done.includes(id) || lab.lessons.includes(id);
  const doneCount = ALL.filter((x) => isDone(x.lesson.id)).length;
  const partDone = (p: Part) => p.lessons.filter((l) => isDone(l.id)).length;
  const examsPassed = PARTS.filter((p) => prog.exams[p.id]?.passedAt).length;
  const minutesLeft = ALL.filter((x) => !isDone(x.lesson.id)).reduce((a, x) => a + x.lesson.minutes, 0);
  const nextUp = ALL.find((x) => !isDone(x.lesson.id));
  const ctx: Ctx = useMemo(() => ({ lab, jumpTo, openTerminal: () => (onOpenTerminal ? onOpenTerminal() : jumpTo(lab.idx)) }), [lab, jumpTo, onOpenTerminal]);

  const scrollTop = () => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const go = (id: string) => {
    const target = ALL.find((x) => x.lesson.id === id);
    setProg((p) => ({ ...p, at: id }));
    if (target) setOpen((o) => ({ ...o, [target.part.id]: true }));
    setView({ kind: 'lesson' });
    setStep(0);
    setReadAll(false);
    setSearchOpen(false);
    scrollTop();
  };
  const show = (v: View) => {
    setView(v);
    setAttempt(0);
    setSearchOpen(false);
    scrollTop();
  };
  const complete = (score?: number) => {
    setProg((p) => completeLesson(p, lesson.id, score));
    lab.markLesson(lesson.id);
  };

  /* ---------------- search ---------------- */
  const docs: SearchDoc[] = useMemo(
    () => [
      ...ALL.map(({ lesson: l, part: p }) => ({ kind: 'lesson' as const, id: l.id, title: l.title, where: `Part ${p.n} · ${p.title}`, text: [l.summary, ...l.takeaways, ...l.mistakes, ...(l.terms ?? []), ...l.sections.map((s) => s.title), ...l.quiz.map((x) => x.q)].join(' ') })),
      ...GLOSSARY.map((g) => ({ kind: 'term' as const, id: g.term, title: g.term, where: 'Glossary', text: `${g.def} ${(g.also ?? []).join(' ')}` })),
      ...TOOLS.map((t) => ({ kind: 'tool' as const, id: t.id, title: t.name, where: 'Toolbox', text: t.blurb })),
    ],
    [],
  );
  const hits = useMemo(() => search(docs, query, 12), [docs, query]);
  const openHit = (h: SearchDoc) => {
    setQuery('');
    if (h.kind === 'lesson') go(h.id);
    else if (h.kind === 'term') show({ kind: 'glossary', q: h.id });
    else show({ kind: 'tools', tool: h.id });
  };

  /* ---------------- lesson player ---------------- */
  const mistakesStep = lesson.sections.length;
  const quizStep = mistakesStep + 1;
  const showMistakes = !readAll && step === mistakesStep;
  const showQuiz = !readAll && step === quizStep;
  const stepTitles = [...lesson.sections.map((s) => s.title), 'Common mistakes'];
  const next = ALL[cur.n + 1];
  const prev = ALL[cur.n - 1];

  /* ---------------- exams ---------------- */
  const examPart = view.kind === 'exam' ? PARTS.find((p) => p.id === view.part) : undefined;
  const examQuestions = useMemo(() => {
    if (view.kind === 'exam' && examPart) return buildExam(examPart.lessons, PART_EXAM_PER_LESSON, attempt, examPart.id);
    if (view.kind === 'final') {
      const pool = PARTS.flatMap((p) => shuffle(p.lessons, hash(`${p.id}/${attempt}`)).slice(0, FINAL_PER_PART));
      return buildExam(pool, 1, attempt, 'final');
    }
    return [];
  }, [view, examPart, attempt]);
  const finalPassed = prog.exams.final?.passedAt;

  const name = user?.name ?? 'Stockezee learner';

  return (
    <div className="space-y-5" data-testid="academy" ref={topRef}>
      {/* Course header */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#0f1a17] via-[#0e131b] to-[#141024] p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-6">
          <div className="min-w-[240px] flex-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-emerald-300"><GraduationCap className="h-4 w-4" /> Options Academy</div>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Options and candlesticks, from first principles to the trading desk</h2>
            <p className="mt-1 text-sm text-white/55">{PARTS.length} parts · {ALL.length} lessons · {TOOLS.length} interactive tools · part exams and a final certificate · about {Math.round(TOTAL_MINUTES / 60)} hours · built on real recorded NSE data</p>
          </div>
          <div className="flex items-center gap-5">
            <div className="relative">
              <Ring pct={doneCount / ALL.length} />
              <div className="num absolute inset-0 flex items-center justify-center text-sm font-bold text-white">{Math.round((doneCount / ALL.length) * 100)}%</div>
            </div>
            <div className="space-y-1 text-sm">
              <div className="text-white/50">Lessons <b className="num text-white" data-testid="progress-count">{doneCount}/{ALL.length} done</b></div>
              <div className="flex items-center gap-1.5 text-white/50"><Award className="h-3.5 w-3.5 text-amber-300" /><b className="num text-white">{examsPassed}/{PARTS.length}</b> part exams passed</div>
              <div className="text-xs text-white/40">~{minutesLeft} min of lessons left{finalPassed ? ' · certified' : ''}</div>
            </div>
            {nextUp && (view.kind !== 'lesson' || nextUp.lesson.id !== lesson.id) && <button type="button" className="btn-primary" onClick={() => go(nextUp.lesson.id)}><PlayCircle className="h-4 w-4" /> Continue</button>}
          </div>
        </div>
        {/* Search */}
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
          <input value={query} onChange={(e) => { setQuery(e.target.value); setSearchOpen(true); }} onFocus={() => setSearchOpen(true)} placeholder="Search lessons, terms and tools: covered call, gamma, hammer, box spread…" aria-label="Search the Academy" data-testid="academy-search"
            className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-9 pr-9 text-sm text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-emerald-400/40" />
          {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-white/40 hover:text-white"><X className="h-4 w-4" /></button>}
          {searchOpen && query.trim().length >= 2 && (
            <div className="absolute z-30 mt-2 max-h-96 w-full overflow-y-auto rounded-xl border border-white/10 bg-[#0d1218] p-1.5 shadow-2xl" data-testid="search-results">
              {hits.length === 0 && <div className="p-3 text-sm text-white/50">No matches. Try a shorter word.</div>}
              {hits.map((h) => (
                <button key={`${h.kind}-${h.id}`} type="button" onClick={() => openHit(h)} className="flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left hover:bg-white/[0.05]">
                  <span className={`mt-0.5 rounded px-1.5 py-px text-caption font-bold uppercase ${h.kind === 'lesson' ? 'bg-emerald-400/15 text-emerald-300' : h.kind === 'term' ? 'bg-sky-400/15 text-sky-300' : 'bg-amber-400/15 text-amber-300'}`}>{h.kind}</span>
                  <span className="min-w-0"><span className="block text-sm font-semibold text-white">{h.title}</span><span className="block text-xs text-white/40">{h.where}</span></span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[310px_minmax(0,1fr)]">
        {/* Course map */}
        <nav aria-label="Course parts and lessons" className="panel h-fit overflow-hidden lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto term-scroll">
          <div className="grid grid-cols-3 gap-1 border-b border-white/[0.06] p-2">
            {([['map', 'Overview', LibraryBig], ['tools', 'Toolbox', Wrench], ['glossary', 'Glossary', BookOpen]] as const).map(([k, label, Icon]) => (
              <button key={k} type="button" data-testid={`nav-${k}`} onClick={() => show({ kind: k } as View)} className={`flex flex-col items-center gap-1 rounded-lg py-2 text-xs font-semibold ${view.kind === k ? 'bg-white/10 text-white' : 'text-white/55 hover:bg-white/[0.04] hover:text-white'}`}><Icon className="h-4 w-4" />{label}</button>
            ))}
          </div>
          {PARTS.map((p) => {
            const d = partDone(p);
            const passed = !!prog.exams[p.id]?.passedAt;
            return (
              <div key={p.id} className="border-b border-white/[0.06] last:border-0">
                <button type="button" onClick={() => setOpen({ ...open, [p.id]: !open[p.id] })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.03]" aria-expanded={!!open[p.id]} data-testid={`part-${p.id}`}>
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${passed ? 'bg-amber-300 text-[#1a1306]' : d === p.lessons.length ? 'bg-emerald-400 text-[#04130b]' : 'bg-white/[0.07] text-white/70'}`}>{passed ? <Award className="h-4 w-4" /> : d === p.lessons.length ? <CheckCircle2 className="h-4 w-4" /> : p.n}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-white">{p.title}</span>
                    <span className="mt-1 flex items-center gap-2 text-caption text-white/40">
                      <span className="h-1 w-16 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-emerald-400" style={{ width: `${(d / p.lessons.length) * 100}%` }} /></span>
                      {d}/{p.lessons.length}
                    </span>
                  </span>
                  <ChevronDown className={`h-4 w-4 text-white/35 transition-transform ${open[p.id] ? 'rotate-180' : ''}`} />
                </button>
                {open[p.id] && (
                  <ul className="pb-2">
                    {p.lessons.map((l) => {
                      const active = view.kind === 'lesson' && l.id === lesson.id;
                      return (
                        <li key={l.id}>
                          <button type="button" onClick={() => go(l.id)} aria-current={active ? 'page' : undefined} data-testid={`lesson-${l.id}`}
                            className={`flex w-full items-start gap-2.5 border-l-2 py-2 pl-[22px] pr-4 text-left transition-colors ${active ? 'border-emerald-400 bg-emerald-400/[0.06] text-white' : 'border-transparent text-white/60 hover:bg-white/[0.03] hover:text-white'}`}>
                            {isDone(l.id) ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 opacity-40" />}
                            <span className="min-w-0 flex-1"><span className="block text-[0.8125rem] font-medium leading-snug">{l.title}</span><span className="text-caption text-white/35">{l.minutes} min · {l.quiz.length}-question quiz</span></span>
                          </button>
                        </li>
                      );
                    })}
                    <li>
                      <button type="button" onClick={() => show({ kind: 'exam', part: p.id })} data-testid={`part-exam-${p.id}`} className={`flex w-full items-center gap-2.5 border-l-2 py-2 pl-[22px] pr-4 text-left text-[0.8125rem] font-semibold ${view.kind === 'exam' && view.part === p.id ? 'border-amber-300 bg-amber-300/[0.06] text-amber-100' : 'border-transparent text-amber-200/70 hover:text-amber-100'}`}>
                        <Award className="h-4 w-4 shrink-0" /> Part {p.n} exam{passed ? ' · passed' : ''}
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            );
          })}
          <button type="button" onClick={() => show({ kind: 'final' })} data-testid="nav-final" className={`flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-bold ${view.kind === 'final' ? 'bg-amber-300/10 text-amber-100' : 'text-amber-200/80 hover:bg-white/[0.03]'}`}>
            <Trophy className="h-5 w-5" /> Final certification exam{finalPassed ? ' · passed' : ''}
          </button>
        </nav>

        <div className="min-w-0">
          {view.kind === 'lesson' && (
            <article className="space-y-5" data-testid="lesson-body">
              <header>
                <div className="flex flex-wrap items-center gap-2 text-xs text-white/45">
                  <span className={`rounded px-1.5 py-0.5 text-caption font-bold ${levelTone[part.level]}`}>{part.level}</span>
                  <span>Part {part.n} · {part.title}</span>
                  <span>·</span>
                  <span>Lesson {part.lessons.indexOf(lesson) + 1} of {part.lessons.length}</span>
                  <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {lesson.minutes} min</span>
                  {isDone(lesson.id) && <span className="flex items-center gap-1 text-emerald-300"><CheckCircle2 className="h-3 w-3" /> Completed{prog.scores[lesson.id] != null ? ` · ${prog.scores[lesson.id]}/${lesson.quiz.length}` : ''}</span>}
                </div>
                <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-[2rem]" data-testid="lesson-title">{lesson.title}</h2>
                <p className="mt-1.5 text-[0.9375rem] text-white/55">{lesson.summary}</p>
                {lesson.demo && (
                  <button type="button" onClick={() => jumpTo(lesson.demo!.at)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-400/10 px-3 py-1.5 text-[0.8125rem] font-semibold text-sky-100 hover:bg-sky-400/20" data-testid="lesson-demo">
                    <PlayCircle className="h-4 w-4" /> Demo Lab: {lesson.demo.label} →
                  </button>
                )}
              </header>

              <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Lesson sections">
                {stepTitles.map((t, i) => (
                  <button key={t + i} type="button" role="tab" aria-selected={!readAll && step === i} onClick={() => { setReadAll(false); setStep(i); }}
                    className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${!readAll && step === i ? 'border-white/30 bg-white/10 text-white' : i < step ? 'border-emerald-400/30 text-emerald-200/80' : 'border-white/10 text-white/45 hover:text-white'}`}>
                    <span className={`num flex h-4 w-4 items-center justify-center rounded-full text-micro ${i < step ? 'bg-emerald-400 text-[#04130b]' : i === mistakesStep ? 'bg-amber-400/25 text-amber-200' : 'bg-white/10'}`}>{i < step ? '✓' : i === mistakesStep ? '!' : i + 1}</span>
                    <span className="hidden sm:inline">{t}</span>
                  </button>
                ))}
                <button type="button" role="tab" aria-selected={showQuiz} onClick={() => { setReadAll(false); setStep(quizStep); }} data-testid="step-quiz"
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${showQuiz ? 'border-amber-300/50 bg-amber-300/10 text-amber-100' : 'border-white/10 text-white/45 hover:text-white'}`}>
                  <ListChecks className="h-3.5 w-3.5" /> Quiz
                </button>
                <button type="button" onClick={() => setReadAll(!readAll)} className="ml-auto flex items-center gap-1.5 text-xs text-white/40 hover:text-white"><BookOpen className="h-3.5 w-3.5" /> {readAll ? 'Step-by-step' : 'Read all'}</button>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-emerald-400 transition-all duration-500" style={{ width: `${((readAll ? quizStep : step) / quizStep) * 100}%` }} /></div>

              {(readAll ? lesson.sections : step < mistakesStep ? [lesson.sections[step]] : []).map((s) => (
                <section key={s.title} className="space-y-4" aria-label={s.title}>
                  <h3 className="flex items-center gap-2.5 text-lg font-bold text-white"><span className="num flex h-6 w-6 items-center justify-center rounded-md bg-emerald-400/15 text-xs text-emerald-300">{lesson.sections.indexOf(s) + 1}</span>{s.title}</h3>
                  {s.body(ctx)}
                </section>
              ))}

              {(readAll || showMistakes) && (
                <section className="space-y-3" aria-label="Common mistakes" data-testid="mistakes">
                  <h3 className="flex items-center gap-2.5 text-lg font-bold text-white"><AlertTriangle className="h-5 w-5 text-amber-300" /> Common mistakes</h3>
                  <ul className="space-y-2">
                    {lesson.mistakes.map((m) => (
                      <li key={m} className="flex gap-3 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] p-3 text-sm leading-relaxed text-amber-50/90"><X className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />{m}</li>
                    ))}
                  </ul>
                </section>
              )}

              {showQuiz && (
                <section className="space-y-4">
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                    <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white/45"><Sparkles className="h-3.5 w-3.5 text-amber-300" /> Key takeaways</div>
                    <ul className="space-y-1.5">{lesson.takeaways.map((t) => <li key={t} className="flex gap-2 text-sm text-white/80"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{t}</li>)}</ul>
                  </div>
                  <h3 className="text-lg font-bold text-white">Check your understanding</h3>
                  <Quiz key={lesson.id} questions={lesson.quiz} passMark={LESSON_PASS} onPass={(s) => complete(s)} testId="quiz" />
                </section>
              )}

              <footer className="flex flex-wrap items-center gap-3 border-t border-white/[0.07] pt-4">
                {showQuiz || readAll ? (
                  <>
                    {!isDone(lesson.id) && <button type="button" className="text-xs text-white/40 underline-offset-2 hover:text-white hover:underline" onClick={() => complete()} data-testid="mark-done">Mark complete without the quiz</button>}
                    {isDone(lesson.id) && <span className="flex items-center gap-1.5 text-sm font-semibold text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Lesson complete</span>}
                    {readAll && <button type="button" className="btn-ghost" onClick={() => { setReadAll(false); setStep(quizStep); }}>Take the quiz <ListChecks className="h-4 w-4" /></button>}
                    {next && next.part.id !== part.id && <button type="button" className="btn-ghost" onClick={() => show({ kind: 'exam', part: part.id })}>Part {part.n} exam <Award className="h-4 w-4" /></button>}
                    {next && <button type="button" className="btn-primary ml-auto" onClick={() => go(next.lesson.id)} data-testid="next-lesson">Next: {next.lesson.title} <ChevronRight className="h-4 w-4" /></button>}
                    {!next && <button type="button" className="btn-primary ml-auto" onClick={() => show({ kind: 'final' })}>Final exam <Trophy className="h-4 w-4" /></button>}
                  </>
                ) : (
                  <>
                    <button type="button" className="btn-ghost" disabled={step === 0 && !prev} onClick={() => (step > 0 ? setStep(step - 1) : prev && go(prev.lesson.id))}><ChevronLeft className="h-4 w-4" /> {step > 0 ? 'Back' : 'Previous lesson'}</button>
                    <span className="num text-xs text-white/35">{step + 1} / {quizStep + 1}</span>
                    <button type="button" className="btn-primary ml-auto" onClick={() => { setStep(step + 1); scrollTop(); }} data-testid="next-step">
                      {step < mistakesStep - 1 ? <>Continue <ChevronRight className="h-4 w-4" /></> : step === mistakesStep - 1 ? <>Common mistakes <ChevronRight className="h-4 w-4" /></> : <>Take the quiz <ListChecks className="h-4 w-4" /></>}
                    </button>
                  </>
                )}
              </footer>
            </article>
          )}

          {(view.kind === 'exam' || view.kind === 'final') && (
            <article className="space-y-5" data-testid="exam-view">
              {view.kind === 'exam' && examPart ? (
                <header>
                  <div className="text-xs text-white/45">Part {examPart.n} · {examPart.title}</div>
                  <h2 className="mt-1 text-2xl font-extrabold text-white sm:text-[2rem]">Part {examPart.n} exam</h2>
                  <p className="mt-1.5 text-[0.9375rem] text-white/55">{examQuestions.length} questions, one from each lesson, in a new order each attempt. Pass mark {Math.round(EXAM_PASS * 100)}%. {partDone(examPart) < examPart.lessons.length ? `You have finished ${partDone(examPart)} of ${examPart.lessons.length} lessons in this part; you can still try.` : 'You have finished every lesson in this part.'}</p>
                </header>
              ) : (
                <header>
                  <h2 className="text-2xl font-extrabold text-white sm:text-[2rem]">Final certification exam</h2>
                  <p className="mt-1.5 text-[0.9375rem] text-white/55">{examQuestions.length} questions drawn from all {PARTS.length} parts. Pass mark {Math.round(EXAM_PASS * 100)}%. Each retake draws a different set.</p>
                </header>
              )}
              {view.kind === 'exam' && examPart && prog.exams[examPart.id]?.passedAt && (
                <Certificate name={name} title={`Part ${examPart.n}: ${examPart.title}`} detail={examPart.blurb} date={prog.exams[examPart.id].passedAt!} score={`${prog.exams[examPart.id].best}/${prog.exams[examPart.id].total}`} testId="part-certificate" />
              )}
              {view.kind === 'final' && finalPassed && (
                <Certificate name={name} title="the Stockezee Options Academy" detail={`All ${PARTS.length} parts: basics, pricing, call, put and combination strategies, arbitrage, index options, volatility, risk maths, long-dated options, Indian rules and tax, and candlestick charting.`} date={finalPassed} score={`${prog.exams.final.best}/${prog.exams.final.total}`} />
              )}
              <Quiz key={`${view.kind}-${examPart?.id ?? 'final'}-${attempt}`} questions={examQuestions} passMark={EXAM_PASS} testId="exam"
                onPass={(s) => setProg((p) => recordExam(p, view.kind === 'final' ? 'final' : examPart!.id, s, examQuestions.length, EXAM_PASS))} />
              <button type="button" className="btn-ghost" onClick={() => setAttempt(attempt + 1)} data-testid="exam-new">New set of questions</button>
            </article>
          )}

          {view.kind === 'map' && (
            <article className="space-y-4" data-testid="course-map">
              <h2 className="text-2xl font-extrabold text-white sm:text-[2rem]">Course overview</h2>
              <p className="text-[0.9375rem] text-white/55">Thirteen parts take you from the definition of an option to running a hedged portfolio and reading candlesticks on real NIFTY data. Every lesson ends with common mistakes and a quiz; every part ends with an exam.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {PARTS.map((p) => {
                  const d = partDone(p);
                  return (
                    <button key={p.id} type="button" onClick={() => go((p.lessons.find((l) => !isDone(l.id)) ?? p.lessons[0]).id)} className="panel flex flex-col gap-2 p-4 text-left hover:border-white/20" data-testid={`map-${p.id}`}>
                      <div className="flex items-center gap-2"><span className={`rounded px-1.5 py-0.5 text-caption font-bold ${levelTone[p.level]}`}>{p.level}</span><span className="text-xs text-white/40">Part {p.n} · {p.lessons.length} lessons</span>{prog.exams[p.id]?.passedAt && <Award className="ml-auto h-4 w-4 text-amber-300" />}</div>
                      <div className="text-base font-bold text-white">{p.title}</div>
                      <p className="text-[0.8125rem] text-white/55">{p.blurb}</p>
                      <div className="flex items-center gap-2 text-xs text-white/45"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-emerald-400" style={{ width: `${(d / p.lessons.length) * 100}%` }} /></span>{d}/{p.lessons.length}</div>
                    </button>
                  );
                })}
              </div>
            </article>
          )}

          {view.kind === 'tools' && (
            <article className="space-y-4" data-testid="toolbox">
              <h2 className="text-2xl font-extrabold text-white sm:text-[2rem]">Toolbox</h2>
              <p className="text-[0.9375rem] text-white/55">Every interactive tool in the course. The recorded-data tools use real NIFTY prices captured by this project; extra recorded days load on request.</p>
              <div className="flex flex-wrap gap-1.5">
                {TOOLS.map((t) => (
                  <button key={t.id} type="button" onClick={() => setView({ kind: 'tools', tool: t.id })} aria-pressed={view.tool === t.id} data-testid={`tool-${t.id}`} className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${view.tool === t.id ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-100' : 'border-white/10 text-white/60 hover:text-white'}`}>{t.name}</button>
                ))}
              </div>
              {(() => {
                const t = TOOLS.find((x) => x.id === view.tool) ?? TOOLS[0];
                return (
                  <div className="space-y-3" key={t.id}>
                    <div className="flex flex-wrap items-center gap-3"><b className="text-white">{t.name}</b><span className="text-sm text-white/55">{t.blurb}</span><button type="button" className="ml-auto text-xs text-emerald-300 hover:underline" onClick={() => go(t.lesson)}>Lesson: {ALL.find((x) => x.lesson.id === t.lesson)?.lesson.title} →</button></div>
                    {t.render(ctx)}
                  </div>
                );
              })()}
            </article>
          )}

          {view.kind === 'glossary' && <GlossaryView initial={view.q ?? ''} onLesson={go} />}
        </div>
      </div>
    </div>
  );
}

function GlossaryView({ initial, onLesson }: { initial: string; onLesson: (id: string) => void }) {
  const [q, setQ] = useState(initial);
  const [letter, setLetter] = useState<string | null>(null);
  const needle = q.trim().toLowerCase();
  const list = GLOSSARY.filter((g) => (!needle || `${g.term} ${g.def} ${(g.also ?? []).join(' ')}`.toLowerCase().includes(needle)) && (!letter || g.term.toUpperCase().startsWith(letter)));
  const letters = [...new Set(GLOSSARY.map((g) => g.term[0].toUpperCase()))].sort();
  const usedIn = (term: string) => ALL.filter((x) => x.lesson.terms?.includes(term)).slice(0, 3);
  return (
    <article className="space-y-4" data-testid="glossary">
      <h2 className="text-2xl font-extrabold text-white sm:text-[2rem]">Glossary</h2>
      <p className="text-[0.9375rem] text-white/55">{GLOSSARY.length} terms used in the course, in plain language.</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search terms: theta, strike, hammer, SPAN…" aria-label="Search glossary" className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-emerald-400/40" />
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={() => setLetter(null)} className={`rounded px-2 py-0.5 text-xs ${letter == null ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white'}`}>All</button>
        {letters.map((l) => <button key={l} type="button" onClick={() => setLetter(l)} className={`rounded px-2 py-0.5 text-xs ${letter === l ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white'}`}>{l}</button>)}
      </div>
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {list.map((g) => (
          <div key={g.term} className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
            <dt className="text-sm font-semibold text-white">{g.term}{g.also?.length ? <span className="ml-2 text-xs font-normal text-white/40">also: {g.also.join(', ')}</span> : null}</dt>
            <dd className="mt-1 text-[0.8125rem] leading-relaxed text-white/65">{g.def}</dd>
            {usedIn(g.term).length > 0 && <dd className="mt-1.5 flex flex-wrap gap-1.5">{usedIn(g.term).map((x) => <button key={x.lesson.id} type="button" onClick={() => onLesson(x.lesson.id)} className="text-xs text-emerald-300/80 hover:text-emerald-200 hover:underline">{x.lesson.title}</button>)}</dd>}
          </div>
        ))}
        {list.length === 0 && <p className="text-sm text-white/50">No matching term.</p>}
      </dl>
    </article>
  );
}
