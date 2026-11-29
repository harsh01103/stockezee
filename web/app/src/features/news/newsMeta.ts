import type { NewsCategory } from './useLiveNews';

export const CATEGORIES: { key: 'all' | NewsCategory; label: string }[] = [
  { key: 'all', label: 'All news' },
  { key: 'markets', label: 'Markets' },
  { key: 'economy', label: 'Economy' },
  { key: 'companies', label: 'Companies' },
  { key: 'policy', label: 'RBI & SEBI' },
  { key: 'ipo', label: 'IPOs' },
  { key: 'global', label: 'Global' },
  { key: 'commodities', label: 'Commodities' },
  { key: 'tech', label: 'Tech' },
];

export const CATEGORY_STYLE: Record<NewsCategory, string> = {
  markets: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
  economy: 'text-sky-300 bg-sky-500/10 border-sky-500/20',
  companies: 'text-violet-300 bg-violet-500/10 border-violet-500/20',
  policy: 'text-amber-300 bg-amber-500/10 border-amber-500/20',
  ipo: 'text-pink-300 bg-pink-500/10 border-pink-500/20',
  global: 'text-cyan-300 bg-cyan-500/10 border-cyan-500/20',
  commodities: 'text-orange-300 bg-orange-500/10 border-orange-500/20',
  tech: 'text-indigo-300 bg-indigo-500/10 border-indigo-500/20',
};

export const CATEGORY_LABEL: Record<NewsCategory, string> = Object.fromEntries(
  CATEGORIES.filter((c) => c.key !== 'all').map((c) => [c.key, c.label]),
) as Record<NewsCategory, string>;

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr${h > 1 ? 's' : ''} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d > 1 ? 's' : ''} ago`;
}

export function isBreaking(iso: string, now = Date.now()) {
  return now - new Date(iso).getTime() < 30 * 60_000;
}
