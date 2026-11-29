import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, BookOpen, CandlestickChart, Gauge, LineChart, PlayCircle, ShieldCheck, Target, Wallet } from 'lucide-react';
import type { Page } from '@/App';
import { aggregate } from '@/features/demo/lib/candles';
import { REPLAY } from '@/features/demo/lib/replay';

interface HomePageProps {
  onPageChange: (page: Page) => void;
}

const fade = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' as const } } };

/** Hero preview: real recorded NIFTY candles drawing themselves in. */
function HeroChart() {
  const candles = useMemo(() => aggregate(REPLAY.candles, 5), []);
  const W = 560;
  const H = 260;
  const hi = Math.max(...candles.map((c) => c.high));
  const lo = Math.min(...candles.map((c) => c.low));
  const y = (v: number) => 14 + ((hi - v) / (hi - lo)) * (H - 28);
  const slot = (W - 20) / candles.length;
  const first = REPLAY.candles[0];
  const last = REPLAY.candles[REPLAY.length - 1];
  const change = ((last.close - first.open) / first.open) * 100;
  return (
    <div className="panel relative overflow-hidden p-4 shadow-[0_30px_80px_-30px_rgba(45,212,160,0.25)]" aria-label="Preview of the recorded NIFTY session">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <div className="eyebrow">NIFTY 50 · {REPLAY.meta.date} · 5-minute candles</div>
          <div className="num mt-1 text-2xl font-bold text-white">{last.close.toFixed(2)} <span className={`text-sm font-semibold ${change >= 0 ? 'pos' : 'neg'}`}>{change >= 0 ? '+' : ''}{change.toFixed(2)}%</span></div>
        </div>
        <span className="chip !border-emerald-400/30 !text-emerald-300"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Recorded session</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Candlestick chart of the recorded session">
        {[0.25, 0.5, 0.75].map((g) => <line key={g} x1={0} x2={W} y1={H * g} y2={H * g} stroke="rgba(255,255,255,0.05)" />)}
        {candles.map((c, i) => {
          const x = 10 + slot * i + slot / 2;
          const up = c.close >= c.open;
          const col = up ? '#2dd4a0' : '#f4617f';
          const top = y(Math.max(c.open, c.close));
          return (
            <motion.g key={c.i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 + i * 0.035, duration: 0.25 }}>
              <line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} stroke={col} strokeWidth={1.4} />
              <rect x={x - slot * 0.3} y={top} width={slot * 0.6} height={Math.max(1.5, y(Math.min(c.open, c.close)) - top)} fill={col} rx={1} />
            </motion.g>
          );
        })}
      </svg>
      <p className="mt-2 text-xs text-white/40">Real option ticks recorded from the exchange feed; the index line is reconstructed from them.</p>
    </div>
  );
}

const FEATURES = [
  { icon: PlayCircle, title: 'Replay a real market day', text: 'Play, pause and step through a recorded NIFTY options session at 1× to 15× speed. No broker login.' },
  { icon: Wallet, title: 'Paper-trade options', text: 'Buy or write Calls and Puts at the recorded prices with ₹5,00,000 of virtual cash, margin and realistic charges.' },
  { icon: CandlestickChart, title: 'Learn to read candles', text: 'Click any candle for a plain-English reading. Spot dojis, hammers and engulfing patterns labelled on the chart.' },
  { icon: Gauge, title: 'See the Greeks move', text: 'Delta, gamma, theta and vega are computed live for every contract, with a what-if simulator in the Academy.' },
  { icon: Target, title: 'Guided missions', text: 'A coach and a checklist walk you from your first order to finishing the day flat, with risk tips on the way.' },
  { icon: ShieldCheck, title: 'Safe by design', text: 'Everything runs in your browser. Nothing is sent to a broker, and your progress stays on your device.' },
];

const STEPS = [
  ['Pick a contract', 'Open the option chain, choose a strike near the money and read its price, IV and delta.'],
  ['Replay the day', 'Press play. Watch the candles form and the option price react to every move.'],
  ['Trade, then review', 'Place orders, manage risk, and finish with a summary of what worked and why.'],
];

export function HomePage({ onPageChange }: HomePageProps) {
  return (
    <div className="relative" data-testid="home">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[640px] bg-[radial-gradient(60%_60%_at_70%_0%,rgba(45,212,160,0.12),transparent_70%),radial-gradient(40%_50%_at_0%_20%,rgba(96,165,250,0.08),transparent_70%)]" />

      <section className="relative mx-auto grid max-w-[1280px] items-center gap-12 px-4 pb-16 pt-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.08 } } }}>
          <motion.span variants={fade} className="chip !border-emerald-400/30 !bg-emerald-400/10 !text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Free demo · no broker login</motion.span>
          <motion.h1 variants={fade} className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-[3.4rem]">
            Learn options trading on a <span className="bg-gradient-to-r from-emerald-300 to-sky-300 bg-clip-text text-transparent">real market day</span>.
          </motion.h1>
          <motion.p variants={fade} className="mt-5 max-w-xl text-lg leading-relaxed text-white/65">
            Replay a recorded NIFTY options session, trade it with virtual money, and learn to read candlestick charts, the option chain and the Greeks, step by step.
          </motion.p>
          <motion.div variants={fade} className="mt-8 flex flex-wrap gap-3">
            <button className="btn-primary !px-6 !py-3 text-base" onClick={() => onPageChange('demo-lab')} data-testid="cta-demo">Open the Demo Lab <ArrowRight className="h-4 w-4" /></button>
            <button className="btn-ghost !px-6 !py-3 text-base" onClick={() => onPageChange('learner')}><BookOpen className="h-4 w-4" /> Browse lessons</button>
          </motion.div>
          <motion.dl variants={fade} className="mt-10 grid max-w-lg grid-cols-3 gap-6">
            {[[String(REPLAY.length), 'recorded 1-min candles'], [String(REPLAY.strikes.length * 2), 'priced contracts'], ['₹5 lakh', 'virtual capital']].map(([v, k]) => (
              <div key={k}><dd className="num text-2xl font-bold text-white">{v}</dd><dt className="mt-0.5 text-xs text-white/45">{k}</dt></div>
            ))}
          </motion.dl>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.15 }}><HeroChart /></motion.div>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6" aria-labelledby="features-h">
        <div className="max-w-2xl"><div className="eyebrow">What you get</div><h2 id="features-h" className="mt-2 text-3xl font-bold tracking-tight text-white">A practice floor that teaches while you trade</h2></div>
        <motion.div initial="hidden" whileInView="show" viewport={{ once: true, margin: '-60px' }} variants={{ show: { transition: { staggerChildren: 0.06 } } }} className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <motion.div key={title} variants={fade} className="panel group p-5 transition-colors hover:border-emerald-400/30 hover:bg-card">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-400/10 text-emerald-300 transition-colors group-hover:bg-emerald-400/20"><Icon className="h-5 w-5" /></span>
              <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-white/55">{text}</p>
            </motion.div>
          ))}
        </motion.div>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6" aria-labelledby="how-h">
        <div className="panel grid gap-8 p-6 sm:p-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div><div className="eyebrow">How it works</div><h2 id="how-h" className="mt-2 text-3xl font-bold tracking-tight text-white">From first click to full session in minutes</h2></div>
          <ol className="grid gap-5 sm:grid-cols-3">
            {STEPS.map(([t, d], i) => (
              <li key={t}><span className="num flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-sm font-bold text-white">{i + 1}</span><h3 className="mt-3 text-sm font-semibold text-white">{t}</h3><p className="mt-1 text-sm leading-relaxed text-white/55">{d}</p></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6" aria-labelledby="pro-h">
        <div className="max-w-2xl"><div className="eyebrow">Ready for more</div><h2 id="pro-h" className="mt-2 text-3xl font-bold tracking-tight text-white">Professional tools, when you want them</h2><p className="mt-2 text-sm text-white/55">The full terminal connects to a broker feed for live data. Everything above works without it.</p></div>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {([['Options terminal', 'Live option chain, charts, positions and a paper ledger.', 'options', LineChart], ['Research', 'Screeners, swing setups and annotated charts.', 'research', Target], ['Market news', 'Live headlines, suggestions and the economic calendar.', 'stock-news', BookOpen]] as const).map(([t, d, p, Icon]) => (
            <button key={t} onClick={() => onPageChange(p)} className="panel flex items-start gap-4 p-5 text-left transition-colors hover:border-white/20">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-white/80"><Icon className="h-5 w-5" /></span>
              <span><span className="flex items-center gap-1.5 text-base font-semibold text-white">{t} <ArrowRight className="h-4 w-4 text-white/40" /></span><span className="mt-1 block text-sm text-white/55">{d}</span></span>
            </button>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 pb-6 pt-6 sm:px-6">
        <div className="relative overflow-hidden rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-400/[0.12] via-card to-card p-8 text-center sm:p-12">
          <h2 className="text-3xl font-bold tracking-tight text-white">Your first trade is one click away</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-white/60">No sign-up, no broker, no risk. Just a real market day and a place to learn from it.</p>
          <button className="btn-primary mt-6 !px-8 !py-3 text-base" onClick={() => onPageChange('demo-lab')}>Start the replay <ArrowRight className="h-4 w-4" /></button>
        </div>
      </section>
    </div>
  );
}
