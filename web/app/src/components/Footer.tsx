import { TrendingUp } from 'lucide-react';
import type { Page } from '@/App';

const COLS: { title: string; links: { label: string; page: Page }[] }[] = [
  { title: 'Learn', links: [{ label: 'Demo Lab', page: 'demo-lab' }, { label: 'Learner', page: 'learner' }, { label: 'Economic calendar', page: 'calendar' }] },
  { title: 'Trade', links: [{ label: 'Options', page: 'options' }, { label: 'Research', page: 'research' }, { label: 'Practice terminal', page: 'demo' }] },
  { title: 'Company', links: [{ label: 'About', page: 'about' }, { label: 'Contact', page: 'contact' }, { label: 'Live news', page: 'stock-news' }] },
];

export function Footer({ onPageChange }: { onPageChange: (p: Page) => void }) {
  return (
    <footer className="relative z-10 mt-16 border-t border-white/[0.07] bg-[#090c11]" data-testid="site-footer">
      <div className="mx-auto grid max-w-[1500px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600"><TrendingUp className="h-[18px] w-[18px] text-[#04130b]" strokeWidth={2.6} /></span>
            <span className="text-lg font-bold text-white">Study Stock</span>
          </div>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/50">Learn options trading and candlestick charts by practising on a replay of a real, recorded market day.</p>
        </div>
        {COLS.map((c) => (
          <div key={c.title}>
            <div className="eyebrow mb-3">{c.title}</div>
            <ul className="space-y-2">
              {c.links.map((l) => (<li key={l.page}><button onClick={() => onPageChange(l.page)} className="text-sm text-white/60 transition-colors hover:text-white">{l.label}</button></li>))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/[0.06]">
        <p className="mx-auto max-w-[1500px] px-4 py-5 text-xs leading-relaxed text-white/40 sm:px-6">
          Study Stock is an educational simulator. Paper trades use virtual money and place no real orders. Nothing here is investment advice. Options and derivatives involve substantial risk of loss.
        </p>
      </div>
    </footer>
  );
}
