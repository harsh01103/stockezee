import { getNews } from "../services/news/liveNews.js";

// GET /api/live-news?category=markets&q=reliance&limit=150  (same contract as api/live-news.ts)
export async function liveNewsHandler(req, res) {
    try {
        const q = String(req.query.q || "").trim().toLowerCase();
        const category = String(req.query.category || "all");
        const limit = Math.min(300, Math.max(10, Number(req.query.limit) || 150));
        const data = await getNews(req.query.refresh === "1");
        let items = data.items;
        if (category !== "all") items = items.filter((i) => i.category === category);
        if (q) items = items.filter((i) => (i.title + " " + i.summary + " " + i.source).toLowerCase().includes(q));
        res.json({
            items: items.slice(0, limit), total: items.length,
            fetchedAt: new Date(data.fetchedAt).toISOString(),
            feedsOk: Object.values(data.sources).filter(Boolean).length,
            feedsTotal: Object.keys(data.sources).length,
        });
    } catch (e) {
        console.error("live-news error", e?.message);
        res.status(500).json({ error: "News feeds are temporarily unavailable.", items: [] });
    }
}
