// Live news aggregator shared by /api/live-news.
// Pulls official RSS feeds from Indian and global financial publishers plus
// Google News topic searches, normalises them, removes duplicates and caches
// the result for a short time so the page can poll without hammering sources.
// Only headlines, short summaries and links are shown; every item links back
// to the original publisher.
import Parser from "rss-parser";

export type NewsCategory =
    | "markets" | "economy" | "companies" | "global" | "commodities" | "ipo" | "policy" | "tech";

export interface NewsItem {
    id: string;
    title: string;
    link: string;
    source: string;
    category: NewsCategory;
    publishedAt: string;   // ISO string
    summary: string;
    image: string | null;
}

interface FeedDef {
    url: string;
    source: string;          // display name; Google News items carry their own source
    category: NewsCategory;
    google?: boolean;
}

const gn = (q: string) =>
    `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`;

export const FEEDS: FeedDef[] = [
    // Publisher RSS feeds (headline + summary + link)
    { url: "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms", source: "Economic Times", category: "markets" },
    { url: "https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms", source: "Economic Times", category: "economy" },
    { url: "https://economictimes.indiatimes.com/markets/ipos/fpos/rssfeeds/14655708.cms", source: "Economic Times", category: "ipo" },
    { url: "https://www.moneycontrol.com/rss/marketreports.xml", source: "Moneycontrol", category: "markets" },
    { url: "https://www.moneycontrol.com/rss/business.xml", source: "Moneycontrol", category: "companies" },
    { url: "https://www.moneycontrol.com/rss/economy.xml", source: "Moneycontrol", category: "economy" },
    { url: "https://www.livemint.com/rss/markets", source: "Mint", category: "markets" },
    { url: "https://www.livemint.com/rss/companies", source: "Mint", category: "companies" },
    { url: "https://www.livemint.com/rss/economy", source: "Mint", category: "economy" },
    { url: "https://www.business-standard.com/rss/markets-106.rss", source: "Business Standard", category: "markets" },
    { url: "https://www.business-standard.com/rss/economy-102.rss", source: "Business Standard", category: "economy" },
    { url: "https://www.thehindubusinessline.com/markets/feeder/default.rss", source: "BusinessLine", category: "markets" },
    { url: "https://feeds.feedburner.com/ndtvprofit-latest", source: "NDTV Profit", category: "markets" },
    // Google News topic searches (always available, many publishers)
    { url: gn("Sensex OR Nifty OR NSE OR BSE when:1d"), source: "Google News", category: "markets", google: true },
    { url: gn("RBI OR inflation OR GDP India economy when:1d"), source: "Google News", category: "policy", google: true },
    { url: gn("SEBI circular OR SEBI order when:2d"), source: "Google News", category: "policy", google: true },
    { url: gn("quarterly results India company earnings when:1d"), source: "Google News", category: "companies", google: true },
    { url: gn("IPO India subscription listing when:2d"), source: "Google News", category: "ipo", google: true },
    { url: gn("global markets Wall Street Fed stocks when:1d"), source: "Google News", category: "global", google: true },
    { url: gn("crude oil OR gold OR silver prices when:1d"), source: "Google News", category: "commodities", google: true },
    { url: gn("Indian IT stocks OR tech startups funding India when:1d"), source: "Google News", category: "tech", google: true },
];

const parser: Parser = new Parser({
    timeout: 8000,
    headers: { "User-Agent": "Mozilla/5.0 (compatible; StudyStockNews/1.0)" },
    customFields: {
        item: [
            ["media:content", "mediaContent", { keepArray: true }],
            ["media:thumbnail", "mediaThumbnail"],
            ["source", "gnSource"],
        ],
    },
});

const strip = (html: string) =>
    html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

function pickImage(item: any): string | null {
    const mc = item.mediaContent;
    if (Array.isArray(mc)) {
        for (const m of mc) {
            const u = m?.$?.url;
            if (u && /^https?:/.test(u)) return u;
        }
    }
    const mt = item.mediaThumbnail?.$?.url;
    if (mt) return mt;
    if (item.enclosure?.url && /image/.test(item.enclosure.type || "image")) return item.enclosure.url;
    const m = /<img[^>]+src="([^"]+)"/i.exec(item.content || item["content:encoded"] || "");
    return m ? m[1] : null;
}

function hashId(s: string) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
}

export function normaliseItem(raw: any, feed: FeedDef): NewsItem | null {
    let title = strip(raw.title || "");
    if (!title || !raw.link) return null;
    let source = feed.source;
    if (feed.google) {
        // Google News titles look like "Headline - Publisher"
        const gs = typeof raw.gnSource === "string" ? raw.gnSource : raw.gnSource?._;
        const cut = title.lastIndexOf(" - ");
        if (cut > 20) {
            source = gs || title.slice(cut + 3);
            title = title.slice(0, cut);
        } else if (gs) {
            source = gs;
        }
    }
    const date = new Date(raw.isoDate || raw.pubDate || Date.now());
    const summaryRaw = strip(raw.contentSnippet || raw.content || raw.summary || "");
    const summary = feed.google || summaryRaw === title ? "" : summaryRaw.slice(0, 260);
    return {
        id: hashId(norm(title)),
        title,
        link: raw.link,
        source,
        category: feed.category,
        publishedAt: isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString(),
        summary,
        image: feed.google ? null : pickImage(raw),
    };
}

export function mergeItems(lists: NewsItem[][], maxAgeHours = 48): NewsItem[] {
    const cutoff = Date.now() - maxAgeHours * 3600_000;
    const byKey = new Map<string, NewsItem>();
    for (const list of lists) {
        for (const it of list) {
            if (new Date(it.publishedAt).getTime() < cutoff) continue;
            const key = norm(it.title).slice(0, 80);
            const prev = byKey.get(key);
            // keep the publisher's own copy (has image/summary) over the Google News copy
            if (!prev || (!prev.image && it.image) || (!prev.summary && it.summary)) byKey.set(key, it);
        }
    }
    return [...byKey.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

type NewsCache = { items: NewsItem[]; fetchedAt: number; sources: Record<string, boolean> };
let cache: NewsCache | null = null;
let inflight: Promise<NewsCache> | null = null;
export const CACHE_MS = 120_000;

async function refresh() {
    const sources: Record<string, boolean> = {};
    const lists = await Promise.all(FEEDS.map(async (f) => {
        try {
            const feed = await parser.parseURL(f.url);
            sources[`${f.source}:${f.category}`] = true;
            return (feed.items || []).map((i) => normaliseItem(i, f)).filter(Boolean) as NewsItem[];
        } catch {
            sources[`${f.source}:${f.category}`] = false;
            return [];
        }
    }));
    const items = mergeItems(lists);
    cache = { items, fetchedAt: Date.now(), sources };
    return cache;
}

export async function getNews(force = false) {
    const fresh = cache && Date.now() - cache.fetchedAt < CACHE_MS;
    if (fresh && !force) return cache!;
    if (!inflight) inflight = refresh().finally(() => { inflight = null; });
    // serve stale data immediately if we have it, refresh in the background
    if (cache && !force) { inflight.catch(() => undefined); return cache; }
    return (await inflight)!;
}
