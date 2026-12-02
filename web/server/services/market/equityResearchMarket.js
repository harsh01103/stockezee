import { gunzipSync } from 'node:zlib';
import YahooFinance from 'yahoo-finance2';

const yahoo = new YahooFinance();
const exchanges = ['NSE','BSE'];
const index = {ticker:'^NSEI', symbol:'NIFTY 50', name:'NIFTY 50', venue:'NSE', key:'NSE_INDEX|Nifty 50'};
const directories = new Map();
const quotes = new Map();
const pendingQuotes = new Map();
const scans = new Map();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms).unref());
const positive = n => Number.isFinite(n) && n > 0 ? n : null;
export const indiaDay = timestamp => new Date(new Date(timestamp).getTime()+330*60000).toISOString().slice(0,10);

export function listings(rows, venue) {
    const suffix = venue === 'NSE' ? '.NS' : '.BO';
    const found = new Map();
    for (const row of rows) {
        if (row.segment !== venue+'_EQ' || !/^INE....01[A-Z0-9]{3}$/.test(row.isin ?? '') || !row.trading_symbol) continue;
        const ticker = row.trading_symbol + suffix;
        found.set(row.instrument_key, { ticker, symbol:row.trading_symbol, name:row.name, venue,
            key:row.instrument_key, code:String(row.exchange_token), isin:row.isin });
    }
    return [...found.values()].sort((a,b) => a.symbol.localeCompare(b.symbol));
}

export async function directory(venue) {
    let cached = directories.get(venue);
    if (cached?.expires > Date.now()) return cached.promise;
    const promise = (async () => {
        const url = 'https://assets.upstox.com/market-quote/instruments/exchange/'+venue+'.json.gz';
        const r = await fetch(url,{signal:AbortSignal.timeout(20000)});
        if (!r.ok) throw new Error(venue+' listing file unavailable');
        const rows = listings(JSON.parse(gunzipSync(Buffer.from(await r.arrayBuffer()))),venue);
        if (!rows.length) throw new Error('No ordinary shares in the '+venue+' listing file');
        return rows;
    })().catch(error => { directories.delete(venue); throw error; });
    directories.set(venue,{promise,expires:Date.now()+4*3600000});
    return promise;
}

export async function lookupEquity(ticker) {
    if (ticker === '^NSEI') return index;
    const venue = ticker.endsWith('.BO') ? 'BSE' : 'NSE';
    const symbol = ticker.replace(/\.(NS|BO)$/,'');
    return (await directory(venue)).find(s => s.symbol === symbol || s.code === symbol || s.isin === symbol);
}

export function matchListings(stocks, input, limit=10) {
    const q=input.trim().toUpperCase();
    if (!q) return [];
    const matches=[];
    for (const stock of stocks) {
        const symbol=stock.symbol.toUpperCase(), name=(stock.name ?? '').toUpperCase();
        let priority;
        if ([symbol,stock.ticker,stock.isin,stock.code,name].includes(q)) priority=0;
        else if (symbol.startsWith(q)) priority=1;
        else if (name.startsWith(q)) priority=2;
        else if (name.split(/\s+/).some(word=>word.startsWith(q)) || stock.code.startsWith(q) || stock.isin.startsWith(q)) priority=3;
        else if (name.includes(q) || symbol.includes(q)) priority=4;
        else continue;
        matches.push({stock,priority});
    }
    return matches.sort((a,b)=>a.priority-b.priority || a.stock.symbol.localeCompare(b.stock.symbol)
        || b.stock.venue.localeCompare(a.stock.venue)).slice(0,limit).map(m=>m.stock);
}

export async function suggestions(query,venue) {
    if (!query.trim()) return [];
    const results=await Promise.allSettled((venue ? [venue] : exchanges).map(directory));
    const stocks=results.filter(r=>r.status==='fulfilled').flatMap(r=>r.value);
    if (!stocks.length) throw new Error('Listing directory unavailable');
    return matchListings(stocks,query);
}

export function normalizeQuote(raw, source, checked = Date.now()) {
    const broker = source === 'Upstox';
    const last = positive(broker ? raw.last_price : raw.regularMarketPrice);
    const stamp = broker ? Number(raw.last_trade_time) : new Date(raw.regularMarketTime ?? NaN).getTime();
    if (!last || !Number.isFinite(stamp) || stamp <= 0 || stamp > checked+60000) return null;
    const open = positive(broker ? raw.ohlc?.open : raw.regularMarketOpen);
    const high = positive(broker ? raw.ohlc?.high : raw.regularMarketDayHigh);
    const low = positive(broker ? raw.ohlc?.low : raw.regularMarketDayLow);
    const prior = broker ? positive(raw.prev_close_price) ?? positive(Number.isFinite(raw.net_change) && last-raw.net_change)
        : positive(raw.regularMarketPreviousClose);
    const location = high > low && low > 0 && last >= low && last <= high ? (last-low)/(high-low) : null;
    const pattern = location == null || !open ? 'Range unavailable' :
        location >= 0.8 && last > open ? 'Upper range' : location <= 0.2 && last < open ? 'Lower range' : 'Inside range';
    return {last, open, high, low, prior, pattern, change:prior ? 100*(last/prior-1) : null,
        gap:open && prior ? 100*(open/prior-1) : null, asOf:new Date(stamp).toISOString(), source,
        delay:broker ? 0 : Number.isFinite(raw.exchangeDataDelayedBy) ? raw.exchangeDataDelayedBy : null,
        volume:broker ? raw.volume : raw.regularMarketVolume,
        bid:positive(broker ? raw.depth?.buy?.[0]?.price : raw.bid),
        ask:positive(broker ? raw.depth?.sell?.[0]?.price : raw.ask)};
}

export function quoteStatus(q, now = Date.now()) {
    if (!q) return 'Unavailable';
    const local = new Date(now+330*60000);
    const minute = local.getUTCHours()*60+local.getUTCMinutes();
    if (indiaDay(q.asOf) !== indiaDay(now)) return 'Older session';
    if ([0,6].includes(local.getUTCDay()) || minute < 555 || minute >= 930) return 'Last reported trade';
    if (q.delay > 0) return now-Date.parse(q.asOf) > (q.delay+5)*60000 ? 'Stale quote' : 'Delayed';
    if (now-Date.parse(q.asOf)>120000) return 'Stale quote';
    return q.source === 'Upstox' ? 'Live snapshot' : 'Public snapshot';
}

let brokerCooldown = 0;
async function updateQuotes(stocks, token,selected=false) {
    const needed = stocks.filter(s => {
        const record=quotes.get(s.key);
        const ttl=selected && token && record?.quote?.source==='Upstox' && !record.failed ? 3000 : 20000;
        return (record?.checked ?? 0)<Date.now()-ttl;
    });
    if (!needed.length) return;
    const missing = needed.filter(s => !pendingQuotes.has(s.key));
    if (missing.length) {
        const refresh = fetchQuotes(missing, token).finally(() => {
            for (const s of missing) pendingQuotes.delete(s.key);
        });
        for (const s of missing) pendingQuotes.set(s.key, refresh);
    }
    const results = await Promise.all(new Set(needed.map(s => pendingQuotes.get(s.key))));
    return results.some(Boolean);
}

async function fetchQuotes(needed, token) {
    const updated = new Set();
    const save = (s, data, source) => {
        const q = data && normalizeQuote(data, source);
        if (!q) return;
        const previous = quotes.get(s.key)?.quote;
        if (previous && Date.parse(q.asOf) < Date.parse(previous.asOf)) return;
        quotes.set(s.key,{quote:q,checked:Date.now()});
        updated.add(s.key);
    };
    if (token && Date.now() >= brokerCooldown) {
        try {
            const url = new URL('https://api.upstox.com/v3/market-quote/quotes');
            url.searchParams.set('instrument_key',needed.map(s=>s.key).join(','));
            const r = await fetch(url,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(6500)});
            if (!r.ok) {
                if ([401,403,429].includes(r.status)) {
                    const hint = r.headers.get('retry-after');
                    const delay = Number.isFinite(Number(hint)) ? Number(hint) * 1000 : Date.parse(hint) - Date.now();
                    brokerCooldown = Math.max(brokerCooldown, Date.now() + (delay > 0 ? delay : 60000));
                }
                throw new Error('Broker feed unavailable');
            }
            const records = new Map(Object.values((await r.json()).data ?? {}).map(q=>[q.instrument_token,q]));
            for (const s of needed) save(s,records.get(s.key),'Upstox');
        } catch { /* Continue with venue-specific public quotes. */ }
    }
    const rest = needed.filter(s=>!updated.has(s.key));
    let failure = false;
    if (rest.length) {
        try {
            const rows = await yahoo.quote(rest.map(s=>s.ticker), {}, {validateResult:false, fetchOptions:{signal:AbortSignal.timeout(8000)}});
            const byTicker = new Map(rows.map(q=>[q.symbol,q]));
            for (const s of rest) {
                const q = byTicker.get(s.ticker);
                if (q?.currency === 'INR' && q.exchange === (s.venue === 'BSE' ? 'BSE' : 'NSI')) save(s,q,'Yahoo Finance');
                else if(s.key === index.key && q?.symbol === '^NSEI') save(s,q,'Yahoo Finance');
            }
        } catch { failure = true; }
    }
    for (const s of needed) if (!updated.has(s.key)) {
        quotes.set(s.key,{quote:quotes.get(s.key)?.quote ?? null,checked:Date.now(),failed:true});
    }
    return failure;
}

function snapshot(s) {
    const record = quotes.get(s.key);
    const q = record?.quote;
    return {...s, quote:q ? {...q,status:record.failed ? 'Last known quote' : quoteStatus(q)} : null};
}

// A single paced sweep per venue serves every viewer. Requests never enqueue orders or modify the nightly watchlist.
function sweep(venue, stocks, token) {
    const old = scans.get(venue);
    if (old?.running || old?.next > Date.now()) return old;
    const state = {running:true,checked:0,returned:0,started:new Date().toISOString(),next:0};
    scans.set(venue,state);
    state.done=(async () => {
        // Both venue sweeps share the quote quota with interactive terminals.
        for (let i=0; i<stocks.length; i+=120) {
            const batch = stocks.slice(i,i+120);
            const failed = await updateQuotes(batch,token);
            state.checked += batch.length;
            state.returned += batch.filter(s=>quotes.get(s.key)?.quote && !quotes.get(s.key)?.failed).length;
            await sleep(failed ? 6000 : 4000);
        }
        return stocks.map(snapshot);
    })().catch(()=>{state.error='Market sweep interrupted';return [];}).finally(()=>{
        state.running=false;
        state.next=Date.now()+60000;
    });
    return state;
}

export async function fullMarket(token) {
    const rows=await Promise.all(exchanges.map(async venue=>{
        const stocks=await directory(venue);
        const state=sweep(venue,stocks,token);
        const items=await state.done;
        if (state.error || !items.length) throw new Error(venue+' sweep interrupted');
        return items;
    }));
    return rows.flat();
}

export async function marketPage(venue, search, pattern, offset, token) {
    if (!exchanges.includes(venue)) throw new Error('Choose NSE or BSE');
    const stocks = await directory(venue);
    const state = sweep(venue,stocks,token);
    const query = search.toUpperCase();
    let latestTrade='';
    for (const s of stocks) {
        const record=quotes.get(s.key);
        if (!record?.failed && record?.quote?.asOf>latestTrade) latestTrade=record.quote.asOf;
    }
    const patternSession=latestTrade ? indiaDay(latestTrade) : null;
    const matched = stocks.filter(s => (!query || [s.ticker,s.symbol,s.name,s.isin,s.code].some(v=>v?.toUpperCase().includes(query))) &&
        (!pattern || (quotes.get(s.key)?.quote?.pattern === pattern && !quotes.get(s.key)?.failed &&
            indiaDay(quotes.get(s.key).quote.asOf) === patternSession)));
    if (query) {
        const exact = s => Number([s.ticker,s.symbol,s.code,s.isin].includes(query));
        matched.sort((a,b) => exact(b)-exact(a));
    }
    const page = matched.slice(offset,offset+20);
    await updateQuotes(page,token);
    return {venue,total:stocks.length,matches:matched.length,offset,items:page.map(snapshot),patternSession,
        coverage:{checked:state.checked,returned:state.returned,running:state.running,started:state.started,error:state.error}};
}

export async function marketSnapshot(ticker, token) {
    const stock = await lookupEquity(ticker);
    if (!stock) return null;
    await updateQuotes([stock],token,true);
    return snapshot(stock);
}

export async function marketSnapshots(tickers, token) {
    const listings = await Promise.allSettled(tickers.map(lookupEquity));
    const stocks = listings.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
    await updateQuotes([...new Map(stocks.map(s => [s.key, s])).values()], token, true);
    return stocks.map(snapshot);
}
