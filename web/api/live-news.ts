import { VercelRequest, VercelResponse } from "@vercel/node";
import { getNews, NewsItem } from "./_lib/newsAggregator";

// GET /api/live-news?category=markets&q=reliance&limit=120
export default async function handler(req: VercelRequest, res: VercelResponse) {
    try {
        const q = String(req.query.q || "").trim().toLowerCase();
        const category = String(req.query.category || "all");
        const limit = Math.min(300, Math.max(10, Number(req.query.limit) || 150));
        const data = await getNews(req.query.refresh === "1");
        let items: NewsItem[] = data.items;
        if (category !== "all") items = items.filter((i) => i.category === category);
        if (q) items = items.filter((i) => (i.title + " " + i.summary + " " + i.source).toLowerCase().includes(q));
        const okSources = Object.values(data.sources).filter(Boolean).length;
        res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
        return res.status(200).json({
            items: items.slice(0, limit),
            total: items.length,
            fetchedAt: new Date(data.fetchedAt).toISOString(),
            feedsOk: okSources,
            feedsTotal: Object.keys(data.sources).length,
        });
    } catch (e: any) {
        console.error("live-news error", e?.message);
        return res.status(500).json({ error: "News feeds are temporarily unavailable.", items: [] });
    }
}
