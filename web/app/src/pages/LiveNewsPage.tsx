import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, RefreshCw, Search, X, Radio, Newspaper, AlertTriangle, ChevronDown } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLiveNews, type NewsItem } from '@/features/news/useLiveNews';
import { CATEGORIES, CATEGORY_LABEL, CATEGORY_STYLE, isBreaking, timeAgo } from '@/features/news/newsMeta';

const PAGE = 24;

function SourceAvatar({ source }: { source: string }) {
  const initials = source.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <span className="w-7 h-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-caption font-bold text-white/70 shrink-0">
      {initials}
    </span>
  );
}

function Thumb({ item, className }: { item: NewsItem; className: string }) {
  const [broken, setBroken] = useState(false);
  if (item.image && !broken) {
    return (
      <img src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer"
        onError={() => setBroken(true)} className={`${className} object-cover`} />
    );
  }
  return (
    <div className={`${className} bg-gradient-to-br from-[#22c55e]/15 via-white/[0.02] to-transparent flex items-center justify-center`}>
      <Newspaper className="w-8 h-8 text-white/15" />
    </div>
  );
}

function Meta({ item, now }: { item: NewsItem; now: number }) {
  return (
    <div className="flex items-center gap-2 flex-wrap text-xs">
      {isBreaking(item.publishedAt, now) && (
        <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/30 font-bold uppercase tracking-wider">
          Breaking
        </span>
      )}
      <span className={`px-2 py-0.5 rounded-full border font-semibold ${CATEGORY_STYLE[item.category]}`}>
        {CATEGORY_LABEL[item.category]}
      </span>
      <span className="text-white/40">{timeAgo(item.publishedAt, now)}</span>
    </div>
  );
}

function NewsCard({ item, now }: { item: NewsItem; now: number }) {
  return (
    <motion.a layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
      href={item.link} target="_blank" rel="noopener noreferrer"
      className="group flex flex-col rounded-2xl border border-white/[0.06] bg-white/[0.015] hover:bg-white/[0.03] hover:border-[#22c55e]/30 transition-colors overflow-hidden">
      <Thumb item={item} className="w-full h-40" />
      <div className="p-4 flex flex-col gap-3 flex-1">
        <Meta item={item} now={now} />
        <h3 className="text-[0.9375rem] leading-snug font-semibold text-white group-hover:text-[#4ade80] transition-colors line-clamp-3">
          {item.title}
        </h3>
        {item.summary && <p className="text-sm text-white/45 leading-relaxed line-clamp-2">{item.summary}</p>}
        <div className="mt-auto pt-3 border-t border-white/[0.06] flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs text-white/60 min-w-0">
            <SourceAvatar source={item.source} />
            <span className="truncate">{item.source}</span>
          </span>
          <ArrowUpRight className="w-4 h-4 text-white/30 group-hover:text-[#22c55e] shrink-0" />
        </div>
      </div>
    </motion.a>
  );
}

function Skeleton() {
  return (
    <div className="rounded-2xl border border-white/[0.06] overflow-hidden animate-pulse">
      <div className="h-40 bg-white/[0.04]" />
      <div className="p-4 space-y-3">
        <div className="h-3 w-24 bg-white/[0.06] rounded" />
        <div className="h-4 w-full bg-white/[0.06] rounded" />
        <div className="h-4 w-3/4 bg-white/[0.06] rounded" />
      </div>
    </div>
  );
}

export function LiveNewsPage() {
  const [autoRefresh, setAutoRefresh] = useState(true);
  const { items, pending, loading, refreshing, error, fetchedAt, feedsOk, feedsTotal, reload, showPending } =
    useLiveNews(60_000, autoRefresh);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]['key']>('all');
  const [query, setQuery] = useState('');
  const [sources, setSources] = useState<string[]>([]);
  const [visible, setVisible] = useState(PAGE);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => setVisible(PAGE), [category, query, sources]);

  const topSources = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((i) => counts.set(i.source, (counts.get(i.source) || 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([s]) => s);
  }, [items]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length };
    items.forEach((i) => { c[i.category] = (c[i.category] || 0) + 1; });
    return c;
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) =>
      (category === 'all' || i.category === category) &&
      (sources.length === 0 || sources.includes(i.source)) &&
      (!q || `${i.title} ${i.summary} ${i.source}`.toLowerCase().includes(q)));
  }, [items, category, query, sources]);

  const lead = filtered.find((i) => i.image) || filtered[0];
  const latest = filtered.filter((i) => i !== lead).slice(0, 6);
  const rest = filtered.filter((i) => i !== lead && !latest.includes(i));

  return (
    <div className="min-h-screen bg-[#050505]">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-white/[0.06]">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-red-300 uppercase tracking-[0.2em] mb-3">
              <span className="relative flex w-2 h-2">
                <span className="absolute inline-flex w-full h-full rounded-full bg-red-500 opacity-75 animate-ping" />
                <span className="relative inline-flex w-2 h-2 rounded-full bg-red-500" />
              </span>
              Live
            </div>
            <h1 className="text-3xl md:text-4xl font-bold text-white tracking-tight">Market News</h1>
            <p className="text-white/45 mt-2 text-sm max-w-xl">
              Indian and global market headlines from {feedsTotal ? `${feedsOk} of ${feedsTotal}` : 'multiple'} live feeds,
              updated every minute. Every story links to the original publisher.
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs text-white/40">
              {fetchedAt ? `Updated ${timeAgo(fetchedAt.toISOString(), now)}` : 'Connecting…'}
            </span>
            <button onClick={() => setAutoRefresh((v) => !v)}
              className={`text-xs px-3 py-2 rounded-lg border transition-colors ${autoRefresh ? 'border-[#22c55e]/40 text-[#4ade80] bg-[#22c55e]/10' : 'border-white/10 text-white/50 hover:text-white'}`}>
              <Radio className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
              Auto-refresh {autoRefresh ? 'on' : 'off'}
            </button>
            <button onClick={reload} disabled={refreshing}
              className="text-xs px-3 py-2 rounded-lg border border-white/10 text-white/70 hover:text-white hover:bg-white/5 disabled:opacity-50">
              <RefreshCw className={`w-3.5 h-3.5 inline mr-1.5 -mt-0.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Controls */}
        <div className="sticky top-[72px] z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-4 bg-[#050505]/90 backdrop-blur-md border-b border-white/[0.04] space-y-3">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="flex gap-2 overflow-x-auto pb-1 md:pb-0 no-scrollbar">
              {CATEGORIES.map((c) => (
                <button key={c.key} onClick={() => setCategory(c.key)}
                  className={`whitespace-nowrap text-sm px-3.5 py-1.5 rounded-full border transition-colors ${category === c.key
                    ? 'bg-[#22c55e] text-black border-[#22c55e] font-semibold'
                    : 'border-white/10 text-white/60 hover:text-white hover:border-white/25'}`}>
                  {c.label}
                  {counts[c.key] ? <span className="ml-1.5 opacity-60 text-xs">{counts[c.key]}</span> : null}
                </button>
              ))}
            </div>
            <div className="relative md:ml-auto md:w-72">
              <Search className="w-4 h-4 text-white/30 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search headlines, e.g. Reliance, RBI"
                className="w-full bg-white/[0.03] border border-white/10 rounded-lg pl-9 pr-8 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#22c55e]/50" />
              {query && (
                <button onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-white/40 hover:text-white" aria-label="Clear search">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
          {topSources.length > 0 && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar">
              {topSources.map((s) => {
                const on = sources.includes(s);
                return (
                  <button key={s} onClick={() => setSources((cur) => on ? cur.filter((x) => x !== s) : [...cur, s])}
                    className={`whitespace-nowrap text-xs px-2.5 py-1 rounded-md border transition-colors ${on ? 'border-[#22c55e]/50 text-[#4ade80] bg-[#22c55e]/10' : 'border-white/[0.08] text-white/45 hover:text-white'}`}>
                    {s}
                  </button>
                );
              })}
              {sources.length > 0 && (
                <button onClick={() => setSources([])} className="text-xs px-2.5 py-1 text-white/40 hover:text-white">Clear</button>
              )}
            </div>
          )}
        </div>

        {/* New stories pill */}
        <AnimatePresence>
          {pending.length > 0 && (
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
              className="sticky top-[200px] z-30 flex justify-center pointer-events-none">
              <button onClick={() => { showPending(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                className="pointer-events-auto mt-3 px-4 py-2 rounded-full bg-[#22c55e] text-black text-sm font-semibold shadow-lg shadow-[#22c55e]/20 hover:bg-[#4ade80]">
                {pending.length} new {pending.length === 1 ? 'story' : 'stories'} — show
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Content */}
        <div className="pt-6">
          {loading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} />)}
            </div>
          ) : error ? (
            <div className="text-center py-20 border border-dashed border-white/10 rounded-2xl">
              <AlertTriangle className="w-10 h-10 mx-auto text-amber-400/60 mb-3" />
              <p className="text-white/70 font-semibold">{error}</p>
              <button onClick={reload} className="mt-4 text-sm px-4 py-2 rounded-lg bg-[#22c55e] text-black font-semibold">Try again</button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20 border border-dashed border-white/10 rounded-2xl">
              <Search className="w-10 h-10 mx-auto text-white/20 mb-3" />
              <p className="text-white/70 font-semibold">No stories match these filters</p>
              <p className="text-white/40 text-sm mt-1">Try another category, source or search term.</p>
            </div>
          ) : (
            <>
              {/* Lead + latest */}
              <div className="grid lg:grid-cols-5 gap-6 mb-8">
                {lead && (
                  <a href={lead.link} target="_blank" rel="noopener noreferrer"
                    className="lg:col-span-3 group relative rounded-2xl overflow-hidden border border-white/[0.06] min-h-[320px] flex">
                    <Thumb item={lead} className="absolute inset-0 w-full h-full" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-black/10" />
                    <div className="relative mt-auto p-6 space-y-3">
                      <Meta item={lead} now={now} />
                      <h2 className="text-2xl md:text-3xl font-bold text-white leading-tight group-hover:text-[#4ade80] transition-colors">
                        {lead.title}
                      </h2>
                      {lead.summary && <p className="text-white/65 text-sm line-clamp-2 max-w-2xl">{lead.summary}</p>}
                      <span className="flex items-center gap-2 text-xs text-white/70"><SourceAvatar source={lead.source} />{lead.source}</span>
                    </div>
                  </a>
                )}
                <div className="lg:col-span-2 rounded-2xl border border-white/[0.06] bg-white/[0.015] divide-y divide-white/[0.06]">
                  <div className="px-5 py-3 text-xs font-semibold text-white/50 uppercase tracking-[0.15em]">Latest</div>
                  {latest.map((i) => (
                    <a key={i.id} href={i.link} target="_blank" rel="noopener noreferrer" className="block px-5 py-3.5 hover:bg-white/[0.03] group">
                      <div className="flex items-center gap-2 text-xs text-white/40 mb-1">
                        <span className="text-white/60">{i.source}</span><span>·</span><span>{timeAgo(i.publishedAt, now)}</span>
                        {isBreaking(i.publishedAt, now) && <span className="text-red-300 font-bold">· Breaking</span>}
                      </div>
                      <p className="text-sm text-white/85 leading-snug group-hover:text-[#4ade80] line-clamp-2">{i.title}</p>
                    </a>
                  ))}
                </div>
              </div>

              {/* Grid */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                <AnimatePresence>
                  {rest.slice(0, visible).map((i) => <NewsCard key={i.id} item={i} now={now} />)}
                </AnimatePresence>
              </div>
              {rest.length > visible && (
                <div className="flex justify-center mt-8">
                  <button onClick={() => setVisible((v) => v + PAGE)}
                    className="text-sm px-5 py-2.5 rounded-lg border border-white/10 text-white/70 hover:text-white hover:bg-white/5">
                    Load more <ChevronDown className="w-4 h-4 inline ml-1 -mt-0.5" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <p className="text-center text-xs text-white/30 mt-12">
          Headlines and short summaries are shown from public RSS feeds; full articles belong to their publishers.
          News is for information only and is not investment advice.
        </p>
      </div>
    </div>
  );
}
