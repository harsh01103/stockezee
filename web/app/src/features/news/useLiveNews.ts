import { useCallback, useEffect, useRef, useState } from 'react';

export type NewsCategory =
  | 'markets' | 'economy' | 'companies' | 'global' | 'commodities' | 'ipo' | 'policy' | 'tech';

export interface NewsItem {
  id: string;
  title: string;
  link: string;
  source: string;
  category: NewsCategory;
  publishedAt: string;
  summary: string;
  image: string | null;
}

interface LiveNewsState {
  items: NewsItem[];
  pending: NewsItem[];          // arrived since last view, not yet shown
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  fetchedAt: Date | null;
  feedsOk: number;
  feedsTotal: number;
}

/** Polls /api/live-news. New stories are held in `pending` until the user shows them,
 *  so the list never jumps while someone is reading. Polling pauses in hidden tabs. */
export function useLiveNews(intervalMs = 60_000, enabled = true) {
  const [state, setState] = useState<LiveNewsState>({
    items: [], pending: [], loading: true, refreshing: false, error: null,
    fetchedAt: null, feedsOk: 0, feedsTotal: 0,
  });
  const seen = useRef<Set<string>>(new Set());

  const load = useCallback(async (force = false) => {
    setState((s) => ({ ...s, refreshing: !s.loading }));
    try {
      const res = await fetch(`/api/live-news?limit=300${force ? '&refresh=1' : ''}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const items: NewsItem[] = data.items || [];
      setState((s) => {
        const first = seen.current.size === 0;
        const fresh = first ? [] : items.filter((i) => !seen.current.has(i.id));
        if (first || force) items.forEach((i) => seen.current.add(i.id));
        return {
          items: first || force ? items : s.items,
          pending: first || force ? [] : fresh,
          loading: false, refreshing: false, error: null,
          fetchedAt: data.fetchedAt ? new Date(data.fetchedAt) : new Date(),
          feedsOk: data.feedsOk ?? 0, feedsTotal: data.feedsTotal ?? 0,
        };
      });
    } catch {
      setState((s) => ({ ...s, loading: false, refreshing: false,
        error: s.items.length ? null : 'Could not load news right now. Please try again.' }));
    }
  }, []);

  const showPending = useCallback(() => {
    setState((s) => {
      s.pending.forEach((i) => seen.current.add(i.id));
      const merged = [...s.pending, ...s.items.filter((i) => !s.pending.some((p) => p.id === i.id))]
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
      return { ...s, items: merged, pending: [] };
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [enabled, intervalMs, load]);

  return { ...state, reload: () => load(true), showPending };
}
