import crypto from 'node:crypto';
import Parser from 'rss-parser';
import YahooFinance from 'yahoo-finance2';
import { lookupEquity } from '../../market/equityResearchMarket.js';

const yahoo = new YahooFinance();
const rss = new Parser({ customFields: { item: ['scripcode'] } });
const cache = new Map();
const indiaDate = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Kolkata', year:'numeric',month:'2-digit',day:'2-digit'});
export const filingDay = timestamp => indiaDate.format(new Date(timestamp));
async function bseCode(symbol) {
    if (/^\d{6}$/.test(symbol)) return symbol;
    const code = (await lookupEquity(symbol+'.BO'))?.code;
    if (!code) throw new Error('BSE scrip code unavailable');
    return code;
}

function filingDate(raw) {
    const match = /^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}:\d{2}:\d{2})$/.exec(raw ?? '');
    if (!match) return null;
    const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
    const month = months.indexOf(match[2].toLowerCase()) + 1;
    const time = Date.parse(`${match[3]}-${String(month).padStart(2,'0')}-${match[1]}T${match[4]}+05:30`);
    return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function filing(symbol, exchange, title, url, published_at, excerpt) {
    let link;
    try { link = new URL(url); } catch { return null; }
    if (!published_at || !title || link.protocol !== 'https:' || !/(^|\.)(?:nseindia\.(?:com|in)|bseindia\.com)$/.test(link.hostname)) return null;
    const kind = /annual report/i.test(title) ? 'ANNUAL_REPORT' : /presentation/i.test(title) ? 'PRESENTATION'
        : /transcript/i.test(title) ? 'TRANSCRIPT' : /financial results/i.test(title) ? 'QUARTERLY_REPORT' : 'FILING';
    return { symbol, exchange, title, url: link.href, excerpt, published_at,
        type: 'ANNOUNCEMENT', origin_type: kind, content_quality: 90, is_primary_source: true,
        source_name: exchange.startsWith('BSE') ? 'BSE Corporate Announcements' : 'NSE Corporate Announcements',
        hash: crypto.createHash('sha256').update(symbol + link.href).digest('hex') };
}

export async function fetchFilings(symbol, exchange = 'NSE_EQ') {
    const key = exchange + '/' + symbol;
    if (cache.get(key)?.until > Date.now()) return cache.get(key).docs;
    const bse = exchange.startsWith('BSE');
    const url = bse ? 'https://www.bseindia.com/data/xml/announcements.xml'
        : 'https://www.nseindia.com/api/corporate-announcements?index=equities&symbol=' + encodeURIComponent(symbol);
    const response = await fetch(url, {signal: AbortSignal.timeout(7000)});
    if (!response.ok) throw new Error('Exchange filings unavailable (' + response.status + ')');
    let docs;
    if (bse) {
        const feed = await rss.parseString(await response.text());
        const code = await bseCode(symbol);
        docs = feed.items.filter(i => String(i.scripcode) === code).map(i => filing(symbol, exchange,
            i.contentSnippet || i.title, i.link, filingDate(i.pubDate), null));
    } else {
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error('Invalid NSE announcement response');
        docs = rows.filter(r => r.symbol === symbol).map(r => filing(symbol, exchange, r.desc, r.attchmntFile,
            filingDate(r.an_dt), r.attchmntText?.trim().slice(0, 700)));
    }
    docs = [...new Map(docs.filter(Boolean).map(d => [d.url, d])).values()]
        .sort((a,b) => b.published_at.localeCompare(a.published_at)).slice(0,8);
    if (cache.size >= 256) cache.delete(cache.keys().next().value);
    cache.set(key,{ until: Date.now()+300000, docs });
    return docs;
}

export async function fetchExchangeDocuments(symbol, exchange = 'NSE_EQ') {
    const ticker = symbol + (exchange.startsWith('BSE') ? '.BO' : '.NS');
    const [official, news] = await Promise.allSettled([fetchFilings(symbol, exchange), yahoo.search(ticker, { newsCount: 5 })]);
    const result = official.status === 'fulfilled' ? [...official.value] : [];
    for (const article of news.status === 'fulfilled' ? news.value.news ?? [] : []) {
        const url = article.link;
        if (!article.relatedTickers?.includes(ticker) || !article.title || !/^https:\/\//i.test(url) || !article.providerPublishTime) continue;
        const published = new Date(article.providerPublishTime);
        if (!Number.isFinite(published.getTime())) continue;
        result.push({symbol, exchange, title:article.title, url, type:'ANNOUNCEMENT', origin_type:'NEWS',
            source_name:article.publisher || 'Yahoo Finance', is_primary_source:false, content_quality:60,
            published_at:published.toISOString(), hash:crypto.createHash('sha256').update(symbol + url).digest('hex')});
    }
    return result;
}
