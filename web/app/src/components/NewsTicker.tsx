import { useLiveNews } from '@/features/news/useLiveNews';
import { timeAgo } from '@/features/news/newsMeta';

/** Thin scrolling strip of the latest headlines, shown on every page. */
export function NewsTicker({ onOpen }: { onOpen: () => void }) {
  const { items } = useLiveNews(120_000);
  const top = items.slice(0, 15);
  if (top.length === 0) return null;
  const row = [...top, ...top];   // duplicated for a seamless loop
  return (
    <div className="relative z-20 border-b border-white/[0.06] bg-[#0a0a0a] h-9 flex items-center overflow-hidden group">
      <button onClick={onOpen}
        className="shrink-0 h-full px-3 flex items-center gap-2 bg-[#22c55e] text-black text-xs font-bold uppercase tracking-wider z-10">
        <span className="w-1.5 h-1.5 rounded-full bg-black animate-pulse" /> Live news
      </button>
      <div className="flex-1 overflow-hidden">
        <div className="flex w-max animate-ticker group-hover:[animation-play-state:paused]">
          {row.map((i, idx) => (
            <a key={`${i.id}-${idx}`} href={i.link} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 px-5 text-xs text-white/70 hover:text-white whitespace-nowrap border-r border-white/[0.06]">
              <span className="text-[#4ade80] font-semibold">{i.source}</span>
              <span>{i.title}</span>
              <span className="text-white/30">{timeAgo(i.publishedAt)}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
