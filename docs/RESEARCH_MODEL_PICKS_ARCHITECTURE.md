# Study Stock — `/#/research` & Model Picks: Exhaustive End-to-End Engineering Specification

> **Purpose:** This document is a complete, zero-ambiguity engineering specification of the **Deep Research Engine** (`/#/research`) and its **Model Picks** subsystem. Every API contract, data structure, mathematical formula, threshold, cache policy, fallback waterfall, concurrency rule, and failure mode is documented directly from the production codebase so any external team or automated system can analyze, audit, and re-implement the exact same system.

---

## Table of Contents
1. [System Topology, Routing & Startup Lifecycle](#1-system-topology-routing--startup-lifecycle)
2. [Frontend Architecture & State Flows (`/#/research`)](#2-frontend-architecture--state-flows-research)
3. [Model Picks Engine — Complete End-to-End Workflow](#3-model-picks-engine--complete-end-to-end-workflow)
   - [3.1 Scheduler, Cadence & Atomic Snapshot Archive (`pickScheduler.js`)](#31-scheduler-cadence--atomic-snapshot-archive-pickschedulerjs)
   - [3.2 Exchange Instrument Master & Ordinary Share Filtering (`equityResearchMarket.js`)](#32-exchange-instrument-master--ordinary-share-filtering-equityresearchmarketjs)
   - [3.3 Paced Market Sweep, Quote Normalization & Freshness State Machine](#33-paced-market-sweep-quote-normalization--freshness-state-machine)
   - [3.4 Liquid Universe Selection & Cross-Venue ISIN Deduplication](#34-liquid-universe-selection--cross-venue-isin-deduplication)
   - [3.5 Intraday Momentum & Range Model — Exact Math & Pseudocode](#35-intraday-momentum--range-model--exact-math--pseudocode)
   - [3.6 Long-Term Investment Value & Quality Model — Exact Math & Pseudocode](#36-long-term-investment-value--quality-model--exact-math--pseudocode)
   - [3.7 Ranking, Tie-Breaking, Caps & Formula-Safe CSV Export](#37-ranking-tie-breaking-caps--formula-safe-csv-export)
4. [Current Market Companion Views (`Stock research` & `Exchange board`)](#4-current-market-companion-views-stock-research--exchange-board)
   - [4.1 Autocomplete Search (`ListingSearch.tsx` + `/api/research/suggest`)](#41-autocomplete-search-listingsearchtsx--apiresearchsuggest)
   - [4.2 Live Snapshot & 5-Minute Intraday Patterns (`/api/research/snapshot/:symbol`)](#42-live-snapshot--5-minute-intraday-patterns-apiresearchsnapshotsymbol)
   - [4.3 Daily Price Research Brief, Trend Assessment & Wilson CI (`/api/research/brief/:symbol`)](#43-daily-price-research-brief-trend-assessment--wilson-ci-apiresearchbriefsymbol)
   - [4.4 Official Exchange Filings & 3-Column News (`/api/research/news/:symbol`)](#44-official-exchange-filings--3-column-news-apiresearchnewssymbol)
   - [4.5 Exchange Market Board (`/api/research/market`)](#45-exchange-market-board-apiresearchmarket)
5. [Saved Scans — 7-Stage Nightly Swing & Momentum Pipeline](#5-saved-scans--7-stage-nightly-swing--momentum-pipeline)
   - [5.1 Queue Architecture & In-Process Fallback (`pipelineOrchestrator.js`)](#51-queue-architecture--in-process-fallback-pipelineorchestratorjs)
   - [5.2 Stage 1: Universe Builder & Bond/Debt Exclusion Filters](#52-stage-1-universe-builder--bonddebt-exclusion-filters)
   - [5.3 Stage 2: Incremental OHLCV Ingestion](#53-stage-2-incremental-ohlcv-ingestion)
   - [5.4 Stage 3: Liquidity, Stage 2 Trend & Momentum Gate + Market Regime](#54-stage-3-liquidity-stage-2-trend--momentum-gate--market-regime)
   - [5.5 Stage 4: Technical Rejection & 10-Pattern Geometric Scanner](#55-stage-4-technical-rejection--10-pattern-geometric-scanner)
   - [5.6 Stage 5 & 5b: Fundamentals & Document-First Intelligence (`DocIntel` + PyMuPDF)](#56-stage-5--5b-fundamentals--document-first-intelligence-docintel--pymupdf)
   - [5.7 Stage 6 (Fusion): Opportunity Score, Readiness, Thesis & Chart Rendering](#57-stage-6-fusion-opportunity-score-readiness-thesis--chart-rendering)
6. [Complete Data Contracts, JSON Schemas & SQL DDL](#6-complete-data-contracts-json-schemas--sql-ddl)
7. [HTTP API Reference, Caching Inventory & External Dependencies](#7-http-api-reference-caching-inventory--external-dependencies)
8. [Edge Cases, Failure Modes & Standalone Re-Implementation Blueprint](#8-edge-cases-failure-modes--standalone-re-implementation-blueprint)

---

## 1. System Topology, Routing & Startup Lifecycle

### 1.1 High-Level Architecture

The research engine at `/#/research` sits behind Caddy (in Azure production) and Express (`web/server/index.js`, port `4000`), optionally backed by Redis (`REDIS_URL`), Supabase PostgreSQL (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE`), and a Python FastAPI PDF extraction microservice (`RESEARCH_PDF_URL`, default `http://127.0.0.1:8000`).

```mermaid
flowchart TD
    Browser["Browser SPA (web/app)<br/>Hash Route: /#/research"] -->|"Auth Gate: Supabase User"| ResearchPage["ResearchPage.tsx"]
    ResearchPage -->|"Default Tab: Current market"| RB["ResearchBrief.tsx"]
    ResearchPage -->|"Archive Tab: Saved scans"| SS["Saved Scans View<br/>(Watchlist + Chart + Thesis)"]

    RB --> SubA["Stock research<br/>ListingSearch + CurrentAnalysis + TrendAssessment + ShareNews"]
    RB --> SubB["Model picks<br/>EquityPicks.tsx"]
    RB --> SubC["Exchange board<br/>EquityMarket.tsx"]

    SubB -->|"GET /api/research/picks (15s poll)<br/>GET /api/research/picks/latest.csv"| Express["Express API Server (:4000)"]
    SubA -->|"GET /api/research/suggest, /snapshot/:sym, /brief/:sym, /news/:sym"| Express
    SubC -->|"GET /api/research/market"| Express
    SS -->|"GET /regime, /watchlist, /stock/:sym, /status · POST /run"| Express

    Express -->|"On Boot: equityPickScheduler.start()"| PS["pickScheduler.js<br/>(Singleton Scheduler + Disk Archive)"]
    PS --> EP["equityPicks.js<br/>(Liquid Filter + Intraday & Investment Models)"]
    EP --> EM["equityResearchMarket.js<br/>(Upstox .json.gz + Paced 60-Quote Sweeps)"]
    EP --> FE["fundamentalEngine.js + valueResearch.js"]

    Express -->|"If REDIS_URL reachable: BullMQ (queue-v2)<br/>Else: In-process sequential (local-v1)"| Orch["pipelineOrchestrator.js<br/>(7-Stage Pipeline)"]
    Orch --> Supa[("Supabase PostgreSQL")]
    Orch --> PyPDF["FastAPI PyMuPDF Service (:8000/extract)"]
```

### 1.2 Server Boot & Mounting Nuances (`web/server/index.js`)

1. **Environment Loading:** Loads `web/.env` then process env. If `UPSTOX_ANALYTICS_TOKEN` is set, it aliases `process.env.UPSTOX_ACCESS_TOKEN = process.env.UPSTOX_ANALYTICS_TOKEN`.
2. **Token Resolution (`app.locals.researchToken`):** Arrow function returning `accessToken || process.env.UPSTOX_ACCESS_TOKEN`.
   - `accessToken` initializes from `UPSTOX_ANALYTICS_TOKEN` or falls back to `web/server/data/upstox_token.json` (written during OAuth `/callback`).
3. **Router Mounting (`web/server/index.js:52-58`):**
   - `hasResearchDatabase = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE)`
   - **If true:** dynamically imports `web/server/routes/research.js` and mounts it at `/api/research`. `routes/research.js` immediately mounts `researchBriefRouter(supabase)` onto the same router, exposing **both** Current Market endpoints (`/picks`, `/market`, `/snapshot/:symbol`, `/brief/:symbol`, `/news/:symbol`, `/suggest`) and Saved Scans endpoints (`/regime`, `/watchlist`, `/stock/:symbol`, `/run`, `/status`).
   - **If false:** `/api/research/*` responds `503 { error: "Research database is not configured." }`.
4. **Background Scheduler Boot (`web/server/index.js:1120-1126`):**
   - On `app.listen(PORT, API_BIND_HOST)`, `equityPickScheduler.start(app.locals.researchToken)` runs unconditionally, invoking an initial `tick()` immediately and polling every `15,000 ms` (`timer.unref()`).
5. **Production Gateway (`deploy/azure/Caddyfile`):**
   - Blocks cross-site browser requests (`header Sec-Fetch-Site cross-site` → `403`).
   - Proxies `/api/*` → `127.0.0.1:4000` with `Cache-Control: private, no-store`.
   - Serves built Vite bundle from `/srv/stock-options-ui` (with `apiAuthGuard.ts` short-circuiting repeated `401` polls per tab if auth were ever enabled).
6. **Note on Separate Screener Route (`/api/news`):** `web/server/index.js` also exposes `/api/news` backed by `mlScreener.js` (`runProScreener`). That powers `NewsPage`, **not** `/#/research`. `/#/research` exclusively uses `/api/research/*`.

---

## 2. Frontend Architecture & State Flows (`/#/research`)

### 2.1 Authentication & Navigation (`web/app/src/App.tsx`)
- Hash routing maps `#/research` to `<ResearchPage />`.
- **SPA Auth Gate:** `App.tsx` checks `useAuth()` (`AuthProvider`). If `!user`, it renders `<AuthScreen />` instead of any page.
- Top-level `<ResearchPage />` renders a mode toggle header (`Deep Research Engine — Indian Equity Swing & Momentum Intelligence`):
  - **Current market** (`showArchive = false`, default): mounts `<ResearchBrief />`.
  - **Saved scans** (`showArchive = true`): mounts the Supabase watchlist, regime card, 7-stage progress bar, `LightweightChart`, and `TrendAssessment`.

### 2.2 Polling Engine (`useResearchFeed<T>(url, interval)` in `EquityMarket.tsx`)
Every live sub-panel in **Current market** uses the same deterministic polling hook:
1. Creates an `AbortController` tied to `[url, interval]`.
2. Calls `refresh()` immediately on mount and on every `document` `visibilitychange` event.
3. **Tab-visibility optimization:** Only issues `axios.get<T>(url, { signal, timeout: 35000 })` if `!document.hidden`.
4. Schedules the next `setTimeout(refresh, interval)` inside `finally` (sequential non-overlapping polling, never piling up slow requests).
5. **Stale-while-error retention:** If an existing response matches `state.url === url`, an error updates `error` while retaining the last successful `data`. Switching `url` immediately resets exposed state to `{ data: null, error: '' }` until the new URL resolves.

| Component | Endpoint Polled | Poll Interval |
| :--- | :--- | :---: |
| `EquityPicks.tsx` | `/api/research/picks` | `15,000 ms` |
| `EquityMarket.tsx` | `/api/research/market?venue=...&q=...&pattern=...&offset=...` | `30,000 ms` |
| `CurrentAnalysis.tsx` | `/api/research/snapshot/:symbol` | `1,000 ms` |
| `ResearchBrief.tsx` | `/api/research/brief/:symbol` | `300,000 ms` |
| `ShareNews.tsx` | `/api/research/news/:symbol` | `60,000 ms` *(note: code passes `1000` ms in `ShareNews.tsx:6`, backed by `60,000 ms` server cache in `shareNews.js`)* |
| `ResearchPage.tsx` (Saved scans) | `/api/research/status` & `/api/research/watchlist` | `3,000 ms` *(only while `pipelineRun.status === 'RUNNING'`)* |

### 2.3 Cross-Panel Interaction in `ResearchBrief.tsx`
- Default state: `input = '^NSEI'`, `query = '^NSEI'`, `view = 'Stock research'`, `panel = 'Trade setup'`.
- Clicking any company in **Model picks** (`EquityPicks`) or **Exchange board** (`EquityMarket`) or selecting an item in `ListingSearch` triggers `select(ticker)`:
  - Sets `input = ticker`, `query = ticker`, `view = 'Stock research'`, `panel = 'Trade setup'`.
- Within **Stock research**, three sub-panels toggle detail density:
  - `Trade setup`: compact 1-line `<CurrentAnalysis compact />`, `<TrendAssessment />`, and `priceResearch` observation cards.
  - `Session & valuation`: full `<CurrentAnalysis />` (with 5m intraday range, VWAP, volume ratio, 3-year EPS, book value, interest coverage, cash conversion, Graham screening value) + Yahoo Finance metrics summary.
  - `News & filings`: `<ShareNews />` (3-column Google News) + official NSE/BSE corporate announcement links + excerpts.

---

## 3. Model Picks Engine — Complete End-to-End Workflow

### 3.1 Scheduler, Cadence & Atomic Snapshot Archive (`pickScheduler.js`)

```mermaid
sequenceDiagram
    participant Boot as Server Boot / HTTP Trigger
    participant Sched as createPickScheduler
    participant Disk as data/equity-picks/*.json
    participant Scan as runEquityPicks()

    Boot->>Sched: tick(getToken)
    alt pending != null
        Sched-->>Boot: Return existing in-flight promise (deduplicated)
    else clock() < due
        Sched-->>Boot: Return resolved Promise immediately
    else clock() >= due
        Sched->>Disk: archive.latest()
        Note over Sched: Reads newest valid YYYY-MM-DD_<13-digit-ms>.json
        alt First boot (!checked) and saved today
            Sched->>Sched: resume = nextPickCheck(completedAt, startedAt, day)
            opt resume > started
                Note over Sched: Skip scan, adopt due = resume
            end
        end
        opt now < 09:15 IST and saved.intradayMode === 'Closing review'
            Note over Sched: Set due = 09:15 IST today and return
        end
        Sched->>Scan: runEquityPicks(token, text => phase = text)
        alt Scan succeeds
            Sched->>Sched: result.startedAt = ISO(started)
            Note over Sched: Guard against overwriting Friday's Closing review on holidays/weekends
            opt !current || result.day > current.day || (result.day === current.day && (result.day === today || current.intradayMode !== 'Closing review'))
                Sched->>Disk: archive.publish(result)
            end
            Sched->>Disk: current = await archive.latest()
            Sched->>Sched: due = nextPickCheck(clock(), started, result.day)
        else Scan throws error
            Sched->>Sched: error = e.message; due = clock() + 60,000 ms
        end
    end
```

#### Exact Rules & Constants
1. **Archive Location:** `process.env.EQUITY_PICKS_DIR` or `web/server/data/equity-picks/`.
2. **File Naming Contract:** `/^\d{4}-\d{2}-\d{2}_\d{13}\.json$/` — `<result.day>_<Date.parse(result.startedAt)>.json`.
3. **Atomic Write + Pruning (`archive.publish`):**
   - Ensures directory exists (`mkdir(..., { recursive: true })`).
   - Validates generated filename against `snapshotName` regex; throws `'Invalid ranking session or start time'` if invalid.
   - Writes full JSON to `<randomUUID>.tmp` (cleaned up in `finally` if rename fails).
   - Atomically renames `.tmp` → target filename.
   - Iterates directory in reverse sorted order and deletes older files for the same `result.day` (`old.startsWith(result.day + '_') && old < name`). Thus an older overlapping scan cannot overwrite or delete a newer one, and readers never read truncated JSON.
4. **Next-Check Scheduling Function (`nextPickCheck(now, started, session)`):**
   Let `day = indiaDay(now)` (IST calendar date `YYYY-MM-DD`), `open = day 09:15:00+05:30`, `close = day 16:10:00+05:30`:
   ```js
   if (now < open) return open;
   if (now >= close) return started >= close ? open + 86_400_000 : now;
   return Math.min(close, now + (session === day ? 3 : 30) * 60_000);
   ```
   - **Pre-market (`< 09:15 IST`):** Waits until `09:15 IST` today.
   - **Trading hours (`09:15–16:10 IST`):**
     - If latest observed market quotes are from `today` (`session === day`): re-scans every **3 minutes** (capped at `16:10 IST`).
     - If latest observed market quotes are from a prior day (holiday/weekend): checks every **30 minutes** (capped at `16:10 IST`).
   - **Post-close (`>= 16:10 IST`):**
     - If the completed run *started* at or after `16:10 IST`, schedules next check for `09:15 IST` next calendar day (`open + 86,400,000 ms`).
     - If the run *started* before `16:10 IST` (e.g., started at `16:08` and finished at `16:11`), returns `now` so a fresh closing scan triggers immediately and isn't skipped by a slow pre-close sweep.

---

### 3.2 Exchange Instrument Master & Ordinary Share Filtering (`equityResearchMarket.js`)

Before any quotes are swept, `directory(venue)` builds the canonical share universe for `NSE` and `BSE`:

1. **Source Files:**
   - `https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz`
   - `https://assets.upstox.com/market-quote/instruments/exchange/BSE.json.gz`
   - Request timeout: `20,000 ms`; unzipped via `zlib.gunzipSync()`.
   - Cached per venue for **4 hours** (`4 * 3,600,000 ms`). On promise rejection, the cache entry is immediately evicted so the next caller retries.
2. **Strict Ordinary-Share Filter (`listings(rows, venue)`):**
   Includes row iff **all 3** conditions hold:
   - `row.segment === venue + '_EQ'` (`'NSE_EQ'` or `'BSE_EQ'`)
   - `/^INE....01[A-Z0-9]{3}$/.test(row.isin ?? '')`
     *(In Indian ISIN structure, digits 8–9 equal `01` exclusively for ordinary equity shares; `02`–`08`+ denote preference shares, warrants, NCDs, bonds, ETFs/MF units `INF...`, sovereign/state debt `IN00...`.)*
   - `Boolean(row.trading_symbol)`
3. **Canonical Listing Record:**
   ```js
   {
     ticker: row.trading_symbol + (venue === 'NSE' ? '.NS' : '.BO'),
     symbol: row.trading_symbol,
     name: row.name,
     venue,                  // 'NSE' | 'BSE'
     key: row.instrument_key, // e.g. 'NSE_EQ|INE002A01018'
     code: String(row.exchange_token),
     isin: row.isin           // e.g. 'INE002A01018'
   }
   ```
   Deduplicated by `instrument_key` and sorted lexicographically by `symbol`.

---

### 3.3 Paced Market Sweep, Quote Normalization & Freshness State Machine

#### A. Sweep Execution (`fullMarket` / `sweep` / `updateQuotes`)
- `fullMarket(token)` runs `NSE` and `BSE` sweeps in parallel via `Promise.all(exchanges.map(...))`.
- Each venue uses a **singleton sweep state** (`scans.get(venue)`):
  - If a sweep is already `running` or `next > Date.now()`, concurrent callers share that state instead of launching duplicate sweeps.
  - Iterates `stocks` in **batches of `60`**.
  - Calls `updateQuotes(batch, token)`:
    - Skips any listing whose cached quote age is `< 20,000 ms` (`1,000 ms` when `selected === true && token && source === 'Upstox' && !failed`).
    - **Primary (Upstox):** If `token` is non-empty and `Date.now() >= brokerCooldown`, calls:
      `GET https://api.upstox.com/v2/market-quote/quotes?instrument_key=<60 keys>` with `Authorization: Bearer <token>` (`6,500 ms` timeout).
      Matches responses via `q.instrument_token === stock.key`.
      If HTTP status is non-OK, sets `brokerCooldown = Date.now() + 60,000` (1-minute circuit breaker) and falls back immediately.
    - **Fallback (Yahoo Finance):** Any instruments not updated by Upstox (`rest`) are queried via `yahoo.quote(rest.map(s => s.ticker), {}, { validateResult: false, fetchOptions: { signal: AbortSignal.timeout(8000) } })`.
      Validates **both** `q.currency === 'INR'` AND `q.exchange === (s.venue === 'BSE' ? 'BSE' : 'NSI')` (or `s.key === 'NSE_INDEX|Nifty 50' && q.symbol === '^NSEI'`).
    - Any symbol still un-updated after both steps is marked `{ quote: previousQuote ?? null, checked: Date.now(), failed: true }`.
  - **Batch Pacing:** Sleeps `850 ms` between healthy batches, or `3,500 ms` if the Yahoo fallback threw an error.
  - Sets `state.next = Date.now() + 60,000` in `finally`.
  - Throws if `state.error || !items.length`.

#### B. Quote Normalization (`normalizeQuote`)
- Extracts source-specific fields:
  - `last`: Upstox `raw.last_price` | Yahoo `raw.regularMarketPrice` (must be finite & `> 0`)
  - `stamp`: Upstox `Number(raw.last_trade_time)` | Yahoo `new Date(raw.regularMarketTime).getTime()`
  - **Temporal Sanity Guard:** Rejects quote (`return null`) if `!Number.isFinite(stamp) || stamp <= 0 || stamp > checked + 60_000` (rejects future-dated ticks >60s ahead of clock).
  - **Monotonicity Guard (`save()`):** Rejects quote if a cached quote exists with `Date.parse(new.asOf) < Date.parse(previous.asOf)`.
  - `open`: `ohlc?.open` | `regularMarketOpen` (positive finite or `null`)
  - `high`: `ohlc?.high` | `regularMarketDayHigh`
  - `low`: `ohlc?.low` | `regularMarketDayLow`
  - `prior`: Upstox `(Number.isFinite(raw.net_change) ? last - raw.net_change : null)` | Yahoo `regularMarketPreviousClose`
  - `delay`: Upstox `0` | Yahoo `Number.isFinite(raw.exchangeDataDelayedBy) ? raw.exchangeDataDelayedBy : null`
  - `volume`: `raw.volume` | `raw.regularMarketVolume`
  - `bid` / `ask`: Upstox `depth?.buy?.[0]?.price` / `depth?.sell?.[0]?.price` | Yahoo `raw.bid` / `raw.ask`
- **Derived Quote Metrics:**
  - `change = prior ? 100 * (last / prior - 1) : null` *(percentage)*
  - `gap = open && prior ? 100 * (open / prior - 1) : null` *(percentage)*
  - `location = (high > low && low > 0 && last >= low && last <= high) ? (last - low) / (high - low) : null`
  - `pattern`:
    - `'Range unavailable'` if `location == null || !open`
    - `'Upper range'` if `location >= 0.8 && last > open`
    - `'Lower range'` if `location <= 0.2 && last < open`
    - `'Inside range'` otherwise

#### C. Quote Freshness Status (`quoteStatus(q, now)`)
Evaluated in exact top-down order (`snapshot()` overrides status to `'Last known quote'` whenever `record.failed === true`):
1. `!q` → `'Unavailable'`
2. `indiaDay(q.asOf) !== indiaDay(now)` → `'Older session'`
3. Weekend (`Sat`/`Sun` IST) OR `minuteOfDay < 555` (`09:15 IST`) OR `minuteOfDay >= 930` (`15:30 IST`) → `'Last reported trade'`
4. `q.delay > 0`: `age > (q.delay + 5) * 60_000` ? `'Stale quote'` : `'Delayed'`
5. `age > 120_000` (2 minutes) → `'Stale quote'`
6. `q.source === 'Upstox'` ? `'Live snapshot'` : `'Public snapshot'`

---

### 3.4 Liquid Universe Selection & Cross-Venue ISIN Deduplication

Inside `runEquityPicks(token, progress)`:

1. **Exchange Health Pre-Check:**
   - Filters `all` to `quotes` where `s.quote && s.quote.status !== 'Last known quote'`.
   - Requires at least 1 usable quote from **both** `'NSE'` and `'BSE'`; else throws `'Awaiting usable quotes from both exchanges'`.
2. **Active Session Resolution:**
   - `session = max(indiaDay(s.quote.asOf))` across usable `quotes`.
   - If `now - Date.parse(session) > 7 * 86_400_000`, throws `'Feeds have no recent session'`.
   - `regularClose = sessionTime(session, '15:30')` (IST).
   - `cutoff = Math.min(now, regularClose) - 25 * 60_000` (25-minute intraday freshness window).
   - `intradayMode`:
     - `now >= regularClose` → `'Closing review'`
     - `now < sessionTime(today, '09:15')` → `'Before regular session'`
     - otherwise → `'Session observations'`
3. **`liquidIssuers(listings, day, cutoff)` Filtering Rules:**
   A listing passes **iff all 8 conditions hold**:
   - `q != null` and `q.status !== 'Last known quote'`
   - `Boolean(stock.isin)`
   - `q.last >= 10` *(₹10 minimum share price)*
   - `q.volume > 0`
   - `indiaDay(q.asOf) === day` *(quote belongs to the active session)*
   - `tradeTime >= cutoff` *(within recency cutoff)*
   - `tradeTime >= sessionTime(day, '09:15')` AND `tradeTime <= sessionTime(day, '16:00')`
   - $\text{turnover} = q.\text{last} \times q.\text{volume} \ge 5 \times 10^7$ (**₹5 crore**) and `Number.isFinite(turnover)`
4. **ISIN Deduplication & Turnover Ranking:**
   - Map keyed by `stock.isin`: keeps the exchange listing with strictly greater `turnover`, breaking exact ties by lexicographically smaller `stock.ticker` (`.BO` < `.NS` if equal, though practically turnover differs).
   - Returns array sorted by `turnover DESC`, then `ticker ASC`.
5. **Two Distinct Universes Built:**
   - `intra = liquidIssuers(all, session, cutoff)` — all liquid equities traded within 25 min of `min(now, 15:30 IST)`.
   - `investment = liquidIssuers(all, session, sessionTime(session, '09:15')).slice(0, 200)` — **top 200** liquid equities across the entire session by turnover.

---

### 3.5 Intraday Momentum & Range Model — Exact Math & Pseudocode

#### Step 1: Liquid-Universe Median Return
Collects `s.quote.change` (percentage) for all stocks in `intra` where `Number.isFinite(s.quote.change)`, sorts ascending:
$$\text{median} = \begin{cases} \dfrac{\text{changes}[\lfloor n/2 \rfloor] + \text{changes}[\lfloor (n-1)/2 \rfloor]}{200} & n > 0 \\ 0 & n = 0 \end{cases}$$
*(Division by 200 converts the average of two percentage numbers directly into a fractional decimal return.)*

#### Step 2: Hard Bar & Spread Integrity Checks (`intradayPick(stock, median)`)
Rejects (`return null`) if **any** check fails:
- `![last, open, prior, high, low].every(x => Number.isFinite(x) && x > 0)`
- `!(high > low)`
- `Math.max(last, open) > high` OR `Math.min(last, open) < low`
- `bid > 0 && ask > 0 && (ask < bid || (ask - bid) / last > 0.01)` *(rejects crossed books or spreads wider than **1.0%**)*

#### Step 3: Exact Score Equation ($\in [-100, +100]$)
Let $\text{clamp}(x) = \max(-1, \min(1, x))$ and:
$$\text{change} = \frac{\text{last}}{\text{prior}} - 1, \qquad \text{move} = \frac{\text{last}}{\text{open}} - 1, \qquad \text{location} = \frac{\text{last} - \text{low}}{\text{high} - \text{low}}$$
$$\text{score}_{\text{intraday}} = 35 \cdot (2 \cdot \text{location} - 1) + 30 \cdot \text{clamp}\!\left(\frac{\text{last} - \text{open}}{\text{high} - \text{low}}\right) + 20 \cdot \text{clamp}\!\left(\frac{\text{change}}{0.04}\right) + 15 \cdot \text{clamp}\!\left(\frac{\text{change} - \text{median}}{0.04}\right)$$

#### Step 4: Qualification & Consistency Gate
Accepts **iff all 3 conditions hold**:
1. $|\text{score}_{\text{intraday}}| \ge 25$
2. $\text{sign}(\text{score}_{\text{intraday}}) = \text{sign}(\text{move})$ *(intraday open-to-last move must align)*
3. $\text{sign}(\text{score}_{\text{intraday}}) = \text{sign}(\text{change})$ *(previous-close-to-last move must align)*

#### Step 5: Worked Numerical Example (Intraday)
Suppose `RELIANCE.NS` has `prior = 2900`, `open = 2910`, `low = 2905`, `high = 2970`, `last = 2965`, `median = +0.005` (+0.5%):
- $\text{change} = 2965/2900 - 1 = +0.02241$ (`+2.2%`)
- $\text{move} = 2965/2910 - 1 = +0.01890$ (`+1.9%`)
- $\text{location} = (2965 - 2905)/(2970 - 2905) = 60/65 = 0.9231$ (`92.3%`)
- $\text{body/range} = (2965 - 2910)/65 = 0.8462$
- Term 1 (Range): $35 \times (2 \times 0.9231 - 1) = +29.62$
- Term 2 (Body): $30 \times 0.8462 = +25.38$
- Term 3 (Abs change): $20 \times (0.02241 / 0.04) = +11.21$
- Term 4 (Rel vs median): $15 \times ((0.02241 - 0.005) / 0.04) = +6.53$
- Total score: `72.7` (`>= 25`, all signs `+1`) → **Qualifies Bullish**.
- Evidence array generated:
  `['From open 1.9%', 'Previous close 2.2%', 'Range position 92.3%', 'Versus liquid-universe median 1.7% pts']`.

---

### 3.6 Long-Term Investment Value & Quality Model — Exact Math & Pseudocode

#### Step 1: Fundamental & Annual Accounts Fetching (`accounts(stock)`)
Iterates the `investment` top-200 list in **batches of `4`**. Uses an LRU-capped in-memory map (`fundamentals`, max `1,200` entries):
- **Cache TTL:** `6 hours` if `valuation.reference` is non-null, else `5 minutes` (`300,000 ms`).
- Calls in parallel:
  1. `FundamentalEngine.scoreFundamentals(stock.ticker)` (`quoteSummary` modules: `financialData`, `defaultKeyStatistics`, `calendarEvents`, `assetProfile`, `8s` timeout).
  2. `annualAccounts(stock.ticker)` (`fundamentalsTimeSeries` over past 5 years for `financials` and `cash-flow`, `8s` timeout, cached 6h up to 500 tickers).
  3. `valueResearch(financials, annual, now)` to validate & compute the Graham reference price.

#### Step 2: Graham-Style Intrinsic Value Reference (`valueResearch.js`)
Takes the 3 most recent `12M` fiscal year periods sorted newest-first (`periods = annual.slice(0, 3)`):
1. Verifies consecutive spacing: `periods.length === 3` and every adjacent pair is spaced `330 <= days <= 400`.
2. Verifies all 3 have finite `dilutedEPS`; computes $\text{normalized} = \frac{1}{3}(\text{EPS}_1 + \text{EPS}_2 + \text{EPS}_3)$.
3. Rejects (`reference = null`, populates `reasons[]`) if **any** of the following fail:
   - `facts.currency !== 'INR'` → `'INR reporting currency unverified'`
   - `!(normalized > 0)` → `'Three consecutive fiscal years with positive average diluted EPS required'`
   - `!(facts.bookValue > 0)` → `'Positive book value per share required'`
   - Latest annual period date or `facts.latestQuarter` is invalid, future-dated (`> now`), or stale (`now - date > 550 * 86,400,000 ms`, ~18 months).
4. Computes **Graham-Style Screening Value:**
   $$\text{reference} = \sqrt{15 \times 1.5 \times \text{normalized} \times \text{bookValue}} = \sqrt{22.5 \times \text{normalized} \times \text{bookValue}}$$
5. Also computes diagnostics displayed in `Session & valuation`:
   - `interestCoverage`: for non-financial sectors (`/financial|bank|insurance/i`), `operatingIncome / interestExpense`.
   - `cashConversion`: for non-financial sectors, `operatingCashFlow / netIncome`.

#### Step 3: Investment Eligibility Gate (`investmentPick(stock, financials, valuation, now)`)
Rejects (`return null`) unless **all 6 conditions pass**:
1. `financials?.metrics` exists
2. `valuation.currency === 'INR'`
3. `latestQuarter` is a valid date `<= now` and **within `365 days`** (`now - date <= 365 * 86,400,000`)
4. `valuation.reference > 0`
5. `Number.isFinite(metrics.roe)`
6. `Number.isFinite(metrics.revenueGrowth)`

#### Step 4: Exact Investment Score ($\in [-100, +100]$)
Compute margin of safety:
$$\text{margin} = 1 - \frac{\text{quote.last}}{\text{valuation.reference}}$$
Build weighted factor array `(weight, clampedFactor)`:
- `(40, clamp(margin / 0.60))` — 0 at fair value, +1 at 60% discount, -1 at price $\ge 1.6 \times \text{reference}$
- `(30, clamp((roe - 0.12) / 0.15))` — 0 at 12% ROE, +1 at 27% ROE, -1 at -3% ROE
- `(20, clamp((revenueGrowth - 0.06) / 0.20))` — 0 at 6% growth, +1 at 26%, -1 at -14%
- *(Optional, added only if `Number.isFinite(metrics.epsGrowth)`)*: `(10, clamp((epsGrowth - 0.06) / 0.25))` — 0 at 6% EPS growth, +1 at 31%, -1 at -19%

Compute weighted average scaled to `[-100, +100]`:
$$\text{score}_{\text{investment}} = 100 \times \frac{\sum w_i f_i}{\sum w_i}$$

#### Step 5: Qualification & Multi-Factor Agreement Gate
Accepts **iff all 2 conditions hold**:
1. $|\text{score}_{\text{investment}}| \ge 15$
2. At least **2 factors** agree in sign with $\text{score}_{\text{investment}}$ (`factors.filter(([, value]) => Math.sign(value) === Math.sign(score)).length >= 2`).

*(At scan end, if `indiaDay(Date.now()) !== today` at start, throws `'Session changed during the scan'`; if `investment.length > 0 && analyzed === 0`, throws `'Waiting for company financial data'`.)*

---

### 3.7 Ranking, Tie-Breaking, Caps & Formula-Safe CSV Export

1. **Score Rounding (`pick()`):** Every output row rounds score to 1 decimal place: `Math.round(score * 10) / 10`.
2. **Side Split & Caps (`rankSides()`):**
   - **Bullish:** `rows.filter(x => x.score > 0)` sorted by `score DESC`, `turnoverCrore DESC`, `ticker ASC` → **top `20`**.
   - **Bearish:** `rows.filter(x => x.score < 0)` sorted by `score ASC` (most negative first), `turnoverCrore DESC`, `ticker ASC` → **top `10`**.
3. **CSV Export (`rankingCsv(report)` via `GET /api/research/picks/latest.csv`):**
   - Headers: `session, completed_at, horizon, side, rank, company, ticker, venue, ISIN, score, price_INR, trade_time, source, delay_min, model_evidence`.
   - Emits all rows for `['intraday', 'investment']` × `['bullish', 'bearish']`.
   - Security: neutralizes CSV/spreadsheet formula injection by prefixing `' '` (`'`) before any string matching `/^[=+@\-\t\r]/`, escapes `"` as `""`, prepends UTF-8 BOM `\uFEFF`, and uses CRLF `\r\n`.

---

## 4. Current Market Companion Views (`Stock research` & `Exchange board`)

### 4.1 Autocomplete Search (`ListingSearch.tsx` + `/api/research/suggest`)
- **Client:** Debounces keystrokes `150 ms`, ignores queries starting with `^` (e.g. `^NSEI`), max `80` chars, `20s` timeout, full ARIA combobox keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`).
- **Server (`matchListings`):** Searches both `NSE` and `BSE` cached directories (or the selected `venue`). Ranks top **10** matches by priority tier:
  - `0`: exact match on `symbol`, `ticker`, `isin`, `code`, or `name`
  - `1`: `symbol.startsWith(q)`
  - `2`: `name.startsWith(q)`
  - `3`: any word in `name`, or `code`, or `isin` starts with `q`
  - `4`: substring match in `name` or `symbol`
  - Tie-breakers: `symbol ASC`, then `NSE` before `BSE`.

### 4.2 Live Snapshot & 5-Minute Intraday Patterns (`/api/research/snapshot/:symbol`)
Combines `marketSnapshot(symbol, token)` + `intradayResearch(item, daily)`:
1. **5m Candle Waterfall (`candles(item)` in `intradayResearch.js`, `45s` cache, max `300` entries):**
   - Primary: `GET https://api.upstox.com/v3/historical-candle/intraday/<key>/minutes/5` (`6.5s` timeout)
   - Fallback: `yahoo.chart(ticker, { period1: -5d, interval: '5m' })` (`7s` timeout, asserts `meta.symbol === item.ticker`).
2. **Session Grid Alignment (`latestSession` & `sessionPatterns`):**
   - Keeps only complete `5m` bars (`t + 5 min <= now`, valid OHLC) aligned strictly on `5m` boundaries from `09:15 IST` (max `75` bars through `15:30 IST`).
   - Reference price selection: uses the latest `5m` bar close if `quote` is absent or bar end time `> quote.asOf`; otherwise uses `quote`.
   - **Opening 15-min range:** `[min(low), max(high)]` of the three bars `09:15`, `09:20`, `09:25 IST` (only if all 3 exist).
   - **Session VWAP:** Computed only when **all** `expected` bars up to `cutoff` are present (`sorted.length === expected`) and volume sum `> 0`:
     $$\text{VWAP} = \frac{\sum_{i} V_i \cdot \frac{H_i + L_i + C_i}{3}}{\sum_{i} V_i}$$
   - **Prior 20-day daily range:** `high` and `low` over the last 20 completed daily sessions prior to `session` (only if most recent prior bar is `< 7 days` old).
   - **Signals:** Compares `referencePrice` against both `opening` and `levels` (`Above resistance`, `Below support`, `Inside range`).
   - **Volume vs Full Day:** `sessionVolume / mean(volume over prior 20 sessions)`.

### 4.3 Daily Price Research Brief, Trend Assessment & Wilson CI (`/api/research/brief/:symbol`)
1. **Ticker Resolution:** Defaults bare NSE tickers to `<SYMBOL>.NS`. If numeric `.BO` (`^\d+\.BO$`) or ISIN (`^INE[A-Z0-9]{9}\.`), looks up canonical Yahoo ticker via `lookupEquity()`.
2. **2-Year Daily Series Waterfall (`loadSeries` in `researchBrief.js`, `5 min` cache, max `256` entries):**
   - Step 1: Yahoo `1d` chart (`-2y`, `10s` timeout) → sanitized by `completedBars()` (rejects invalid OHLC, rejects today's bar if current IST time `< 15:40 IST`, deduplicates by `YYYY-MM-DD`, sorts ascending).
   - Step 2: If `< 260` bars OR latest bar `> 5 days` old, queries `https://api.upstox.com/v3/historical-candle/<key>/days/1/<today>/<2y_ago>` (`6.5s` timeout). Calls `extendDailyHistory(yahooRows, upstoxRows)` — stitches newer Yahoo bars onto longer Upstox history iff the overlapping anchor bar close matches within `0.5%` (`|overlap/anchor - 1| <= 0.005`).
   - Step 3: If Supabase is configured and still `< 21` bars or `> 5 days` old, checks `security_master.exchange` and pulls up to `500` rows from `daily_ohlcv`.
   - Requires `>= 1` usable bar (`422` if `< 21` sessions or `503` if provider failed).
3. **Price Observations (`priceResearch.js`, requires `>= 21` bars):**
   - `Trend`: Close vs `SMA(20)` + 20-session return.
   - `Breakout check`: Close vs prior 20-session high (`bars.slice(-21, -1)`).
   - `Risk`: 20-session Wilder ATR (`TechnicalEngine.computeATR`) and `ATR / close`.
   - `Relative strength` (non-index): 66-session growth factor `(last/first) / (niftyLast/niftyFirst)` via `relativePerformance(bars, benchmark, 66)`.
   - `Participation` (non-index): `FeatureEngine.computeRelativeVolume(bars, 20)`.
4. **Trend Assessment & 5-Session Wilson CI Backtest (`trendAssessment.js`):**
   - Requires `bars.length > 54` (`firstSignal = 54`, i.e., 55 bars so `SMA(50)` at `i - 5` exists).
   - Three-vote state at bar `i` (with floating-point tolerance `1e-10`):
     - Vote 1: `sign(close[i], SMA20[i])`
     - Vote 2: `sign(SMA20[i], SMA50[i])`
     - Vote 3: `sign(SMA50[i], SMA50[i - 5])`
   - `direction`: `'Uptrend'` if `[+1, +1, +1]`, `'Downtrend'` if `[-1, -1, -1]`, else `'Mixed'`.
   - **Non-overlapping historical confidence (`historicalConfidence`):**
     Iterates `i = 54` to `bars.length - 6`:
     - Trade window return: $\Delta = \text{close}[i + 5] - \text{open}[i + 1]$ (signal observed at close `i`; trade entered at next session open `i+1` and exited at 5th session close `i+5`).
     - Hit iff `direction === 'Uptrend' ? Δ > 0 : Δ < 0`.
     - Every `5` bars (`(i - 54) % 5 === 0`) records baseline hit rate across all market regimes.
     - Whenever `i >= nextEligible` and `signal(i).direction === direction`, increments `matches` (and `hits` if hit), then advances `nextEligible = i + 5`.
     - Requires `matches >= 12` (`minimumExamples`). Computes empirical hit rate $\hat{p} = \text{hits} / \text{matches}$ and **95% Wilson Score Confidence Interval** ($z = 1.96$):
       $$\text{midpoint} = \frac{\hat{p} + \frac{z^2}{2n}}{1 + \frac{z^2}{n}}, \qquad \text{margin} = \frac{z \sqrt{\frac{\hat{p}(1 - \hat{p})}{n} + \frac{z^2}{4n^2}}}{1 + \frac{z^2}{n}}$$
       $$\text{CI}_{95\%} = [\max(0, \text{midpoint} - \text{margin}),\; \min(1, \text{midpoint} + \text{margin})]$$
   - **Conditional Long Plan (`scenario`):**
     Generated only when `direction === 'Uptrend'`, 20-day average turnover `>= ₹10 crore` (for non-index equities), `last.close <= prior20High + 0.5 * ATR20`, and `ATR20 > 0`:
     - `entry = Math.max(last.close, prior20High)`
     - `stop = Math.max(Math.min(...last10Lows), entry - 1.5 * ATR20)`
     - `target = entry + 2 * (entry - stop)` (`1:2` R:R)
   - **Cash-Equity Position Size Calculator (`positionSize.ts`):**
     $$\text{risk} = \text{entry} - \text{stop} + \text{costs}, \qquad \text{shares} = \left\lfloor \min\!\left(\frac{\text{budget}}{\text{risk}},\; \frac{\text{cash}}{\text{entry} + \text{costs}}\right) \right\rfloor$$
     Returns `{ shares, lossAtStop: shares * risk, netAtTarget: shares * (target - entry - costs) }`.

### 4.4 Official Exchange Filings & 3-Column News (`/api/research/news/:symbol`)
- **Official Filings (`exchangeFetcher.js`, `5 min` cache, max `256`):**
  - NSE: `https://www.nseindia.com/api/corporate-announcements?index=equities&symbol=<SYM>` (`7s` timeout).
  - BSE: `https://www.bseindia.com/data/xml/announcements.xml` filtered by `scripcode` (`lookupEquity(sym + '.BO')?.code`).
  - Validates `https:` protocol and hostname ending in `nseindia.com`, `nseindia.in`, or `bseindia.com`. Classifies into `ANNUAL_REPORT`, `PRESENTATION`, `TRANSCRIPT`, `QUARTERLY_REPORT`, or `FILING`. Returns top `8` deduplicated by URL (top `3` included in `/brief`).
- **Share News (`shareNews.js`, `60s` cache, max `300`):**
  - Looks up `assetProfile` / `price` on Yahoo (`6h` cache), strips `Limited`/`Ltd.`, fetches Google News RSS (`when:7d`, `hl=en-IN&gl=IN&ceid=IN:en`, `8s` timeout) across 3 buckets:
    1. `Company` (mentions company name or symbol)
    2. `Industry` (matches non-generic words from Yahoo industry/sector)
    3. `Indirect exposure` (sector-mapped regex rules for RBI rates, Brent crude, USD/INR & US IT spend, USFDA pharma inspections, China industrial metals, Indian consumption/inflation, housing credit).
  - Deduplicates headlines globally across all 3 columns (`selectHeadlines`), capping at **5 articles per column**.

### 4.5 Exchange Market Board (`/api/research/market`)
- Polled every `30,000 ms`, `300 ms` search input debounce, `20` items per page (`offset`).
- Filters cached `directory(venue)` by search substring (`ticker`, `symbol`, `name`, `isin`, `code`), optional `pattern` (`Upper range`, `Lower range`, `Inside range`) strictly restricted to the latest active `patternSession` date (`!record.failed && indiaDay(asOf) === patternSession`), prioritizes exact matches, and refreshes the current 20-item slice via `updateQuotes(page, token)`.

---

## 5. Saved Scans — 7-Stage Nightly Swing & Momentum Pipeline

### 5.1 Queue Architecture & In-Process Fallback (`pipelineOrchestrator.js`)

On startup, `pipelineOrchestrator.js` probes Redis (`connection.js`, `2,000 ms` connect timeout, max 3 retries).
- **If Redis is available (`model_version = 'queue-v2'`):** Registers 7 BullMQ `Queue` + `Worker` pairs with exponential backoff (`5,000 ms`, `attempts: 2`; `UniverseQueue` `attempts: 3`). Progress is tracked via Redis hashes `run:<runId>:ingested` and `run:<runId>:outcomes` (30-day TTL).
- **If Redis is unavailable (`model_version = 'local-v1'`):** Disconnects `ioredis` cleanly and invokes the exact same 7 stage handlers sequentially via `setImmediate()` + in-memory `localRuns` map (singleton lock prevents concurrent local runs).
- **Completion Guard (`finishBatch`):** Counts completed batch indices in `outcomes`; when `finished === total`, aggregates `{ priced, momentum, patterns }`. Throws if `priced === 0`; otherwise counts `trade_plans` rows and updates `analysis_runs` to `status = 'COMPLETED'`, `current_stage = 'DONE'`.

### 5.2 Stage 1: Universe Builder & Bond/Debt Exclusion Filters
- **Queue:** `UniverseQueue` (`concurrency = 1`), updates `analysis_runs.current_stage = 'INGESTION'`.
- **Execution:** Calls `UniverseBuilder.buildDailyUniverse()`:
  1. Downloads NSE Nifty 500 CSV (`https://nsearchives.nseindia.com/content/indices/ind_nifty500list.csv`, `5s` timeout) to map `sector` and `industry`.
  2. Downloads `NSE.csv.gz` and `BSE.csv.gz` (`https://assets.upstox.com/market-quote/instruments/exchange/<EXCH>.csv.gz`).
  3. Filters via `classifyInstrument()`: requires `instrument_type === 'EQUITY'`, flags ETFs (`ETF`/`BEES`), and **rejects 11 debt/non-equity patterns**:
     - `%` yield in name; keywords `BOND|NCD|DEBENTURE|DEBT|TBILL|GOVT|GOI|SDL|SGS|GSEC|SOVEREIGN|TREASURY|TAXFREE|PERPETUAL`; suffixes `-PVT|-PTC|-PPD|-PVTPLC`; dated names `\d{1,2}-\d{1,2}-\d{2,4}`; digit-prefixed symbols `^\d`; `GS\d`/`SG\d`; zero-coupon `ZC\d{2}$`/`ZC2`; SDL codes `^\d+[A-Z]{2}\d{2}[A-Z]?$`; `RR` + `RESET`; `MIBOR|LIBOR|SOFR`; long date suffixes `^[A-Z]+\d{4,}$`.
  4. Deduplicates by `symbol` (preferring NSE on dual listings).
- Upserts to `security_master` in chunks of `100` (preserving existing `is_active = false` overrides), loads active symbols, and splits into batches of **`200`** into `IngestionQueue`.

### 5.3 Stage 2: Incremental OHLCV Ingestion
- **Queue:** `IngestionQueue` (`concurrency = 3`).
- For each symbol in the 200-stock batch:
  1. Checks latest `daily_ohlcv.date` against the latest completed IST trading day (if before `15:40 IST`, rolls back 1 day; rolls back over Sat/Sun).
  2. If stale (`existing[0].date < targetDay`), fetches up to 2 years of `1d` bars via `YahooFinanceProvider` (or incremental from `existing[0].date` if `>= 250` rows already exist).
  3. Validates with `completedBars()` and verifies latest bar is `< 5 days` old; upserts to `daily_ohlcv` (`onConflict: 'symbol,date'`).
  4. Sleeps `100–300 ms` per symbol to avoid rate limiting.
- Forwards available symbols to `ComputeQueue`.

### 5.4 Stage 3: Liquidity, Stage 2 Trend & Momentum Gate + Market Regime
- **Queue:** `ComputeQueue` (`concurrency = 3`), `current_stage = 'COMPUTE'`.
- **`^NSEI` Benchmark & Regime Refresh (`getBenchmarks`, 1h cache):**
  Fetches 2-year `^NSEI` daily bars, upserts into `daily_ohlcv`, requires `>= 67` sessions, and runs `regimeEngine.fetchAndClassify(supabase)`:
  $$\text{trend} = 50 + 15\,\text{sign}(\text{close} - \text{EMA}_{20}) + 15\,\text{sign}(\text{close} - \text{EMA}_{50}) + 10\,\text{sign}(\text{EMA}_{20} - \text{EMA}_{50}) + \begin{cases} 10\,\text{sign}(\text{slope}_{10\text{d}}) & |\text{slope}_{10\text{d}}| > 0.005 \\ 0 & \text{otherwise} \end{cases}$$
  - `EMA_20` 10-day slope: $\text{EMA}_{20}(t) / \text{EMA}_{20}(t - 10) - 1$.
  - Volatility percentile: 20-day rolling log-return standard deviation ranked across the remaining history (`~280` bars).
  - `regime_state`: `'RISK_ON'` (`trend >= 75`), `'RISK_OFF'` (`trend <= 25`), else `'NEUTRAL'`.
- **Stage 3 Hard Filter (per symbol, upserts `stock_features`):**
  1. Excludes ETFs/bonds (`ETF`, `BEES`, `LIQUID`, `GOLD`, `SILVER`, `NIFTYBEES`, `*MF`, `BOND`).
  2. `ohlcv.length >= 200` completed sessions.
  3. `close >= ₹20`.
  4. 20-day average traded value `>= ₹10 crore` (`100,000,000 INR`).
  5. `close > SMA50` AND `close > SMA200`.
  6. `SMA50 > SMA200` OR `close > SMA150`.
  7. `SMA50` 20-day slope `> 0` OR `SMA150` 20-day slope `> 0`.
  8. `close > EMA20`.
  9. 66-session Relative Strength vs `^NSEI`: `rs3m > 1.05` (>5% outperformance over ~3 months).
  10. `isOBVRising(ohlcv, 20)` (5-day OBV end avg > start avg AND latest OBV > 20-day OBV SMA) OR `accumRatio > 1.0` (20-day up-day volume / down-day volume).
  11. `40 < RSI(14) < 90`.

### 5.5 Stage 4: Technical Rejection & 10-Pattern Geometric Scanner
- **Queue:** `DeepAnalysisQueue` (`concurrency = 2`), `current_stage = 'DEEP_ANALYSIS'`.
- **Hard Rejections:**
  - Any gap-down `<= -2.0%` in the last 5 sessions (`TechnicalEngine.hasRecentGapDown(ohlcv, 5, 0.02)`).
  - Latest candle intraday return `(close - open) / open < -0.02`.
- **Base Quality Score:**
  - `candleQuality = TechnicalEngine.candleQualityScore(last 10 bars)` (per candle: `100 * |close - open| / (high - low)`, `-30` if `upperWick / range > 0.4`, `-10` if `close < open`, `20` for 0-range doji; clamped `[0, 100]`, averaged).
  - `+15` bonus (capped at `100`) if `FeatureEngine.isVolumeDryingUp(ohlcv, 20)` (recent 20-day avg volume `< 0.70 × prior 20-day avg volume`).
- **10-Pattern Priority Cascade (`PatternEngine.js`, first match wins):**
  1. **`NEAR_RECORDED_HIGH`:** 750-bar high (~3y), `-0.02 <= (ATH - close)/close <= 0.03`.
  2. **`CUP_AND_HANDLE`:** Last 120 bars; highest `(10,10)` swing high lip (`highs.length >= 2`); bowl low at least 20 bars after lip with depth `12%–35%`; close above cup midpoint (`bowlLow + 0.5*(lip - bowlLow)`); `-0.02 <= (lip - close)/close <= 0.05`.
  3. **`VCP_BREAKOUT`:** Last 40 bars; `>= 2` pullbacks dipping `< 0.97 * high40` and recovering `> 0.95 * high40` with strictly decreasing depth (`> 2%`) and right-side avg volume `< 0.80 * avgVol40`; close within `(0.95, 1.05] * high40`.
  4. **`ASCENDING_TRIANGLE`:** Last 40 bars; `(5,5)` swing highs `>= 2` within `1.5%` band; `(5,5)` swing lows `>= 2` strictly ascending; `-0.01 <= (maxHigh - close)/close <= 0.03`.
  5. **`FLAT_BASE`:** Last 25 bars; `(maxHigh - minLow) / maxHigh < 0.15`.
  6. **`INSIDE_BAR`** *(requires `isStage2`)*: `curr.high < prev.high && curr.low > prev.low`, pivot = `prev.high`.
  7. **`NR7_CONTRACTION`** *(requires `isStage2`)*: Latest daily range `<= min` of last 7 ranges, pivot = `max(last 2 highs)`.
  8. **`POCKET_PIVOT`** *(requires `isStage2`)*: `close > open` and `volume > max(down-day volume over prior 10 days)`.
  9. **`HH_HL_TREND`** *(requires `isStage2`)*: Last 60 bars; last 3 `(5,5)` swing highs and last 3 swing lows strictly ascending; pivot = last swing high.
  10. **`52W_HIGH`:** Last 250 bars high, `-0.02 <= (high52 - close)/close <= 0.05`.

### 5.6 Stage 5 & 5b: Fundamentals & Document-First Intelligence (`DocIntel` + PyMuPDF)
- **Stage 5 (`FundamentalQueue`, `concurrency = 1`, `current_stage = 'FUNDAMENTALS'`):**
  Calls `FundamentalEngine.scoreFundamentals()` with a `1,000–1,500 ms` delay between symbols.
  - Base score `50`, clamped `[0, 100]`:
    - `ROE`: `> 0.20` (`+10`), `> 0.12` (`+5`), `< 0` (`-15`)
    - `operatingMargin`: `> 0.15` (`+5`), `> 0.08` (`+2`), `< 0` (`-10`)
    - `profitMargin`: `> 0.05` (`+5`), `< 0` (`-20`)
    - `revenueGrowth`: `> 0.20` (`+10`), `> 0.05` (`+5`), `< 0` (`-15`)
    - `epsGrowth`: `> 0.10` (`+5`), `< 0` (`-15`)
    - `peRatio`: `0 < pe < 30` (`+5`), `pe > 80` (`-10`)
    - `debtToEquity` (`YF value / 100`): `< 0.5` (`+5`), `> 1.5` (`-10`)
    - `currentRatio`: `> 1.2` (`+5`)
- **Stage 5b (`SentimentQueue`, `concurrency = 2`, `current_stage = 'SENTIMENT'`):**
  Calls `docIntelPipeline.getCompanyIntel(symbol, { forceRefresh: true, exchange })`:
  1. **Discovery (`discoverDocuments`):** Combines NSE/BSE exchange filings (`exchangeFetcher.js`) + Yahoo `newsCount: 5` news; sorts by source priority (`FILING/ANNOUNCEMENT: 1`, `ANNUAL_REPORT: 2`, `QUARTERLY_REPORT: 3`, `PRESENTATION: 4`, `TRANSCRIPT: 5`, `NEWS: 6`), then `content_quality DESC`; deduplicates by SHA-256 hash.
  2. **PDF Extraction (`web/python_service/app.py`):** If `is_primary_source` and `.pdf` URL, posts `{ url, symbol }` to `http://127.0.0.1:8000/extract` (`20s` timeout). Python downloads up to `25 MB` (no redirects, strict HTTPS NSE/BSE host check), extracts full text via **PyMuPDF (`fitz`)**, and runs 3 regex extractors:
     - `GUIDANCE_MENTIONED`: `\b(guidance|outlook)\b` (`conf = 0.85`)
     - `CAPEX_MENTIONED`: `\b(capex|capital expenditure|capacity expansion)\b` (`conf = 0.85`)
     - `REVENUE_GROWTH_YOY`: `\brevenue (?:grew|increased|up) (?:by )?(\d+(?:\.\d+)?\s*%) (?:yoy|year-on-year)\b` (`conf = 0.90`)
     Scales confidence by `quality / 100`.
  3. **Retrieval Scoring & Ranking (`computeRetrievalScore`):**
     $$\text{retrievalScore} = 10 \times \text{primaryMultiplier} \times \text{freshness} \times \text{quality} \times \text{duplicatePenalty}$$
     - `primaryMultiplier`: `2.0` if official filing else `1.0`
     - `freshness`: $\text{clamp}(1.5 - \text{ageDays} / 180,\; 0.5,\; 1.5)$
     - `quality`: $\text{clamp}(\text{contentQuality} / 50,\; 0.5,\; 2.0)$
     - `duplicatePenalty`: $\max(0.25,\; 1.0 - 0.2 \times \text{duplicateIndex})$
     - Confidence bucket: `HIGH` (`>= 25`), `MEDIUM` (`>= 15`), `LOW` (`< 15`).
  4. Caches to `company_documents`, `extracted_facts`, and `company_document_features` (`discovery_version = 2`, `6h` TTL). Attaches top `5` HTTPS documents (and extracted facts with `confidence >= 0.7`) to candidate.

### 5.7 Stage 6 (Fusion): Opportunity Score, Readiness, Thesis & Chart Rendering
- **Queue:** `FusionQueue` (`concurrency = 1`), `current_stage = 'FUSION'`.
- **Price Levels:**
  - `entryTrigger = cand.pivotPrice`, `entry_high = entryTrigger * 1.01`
  - `structuralLow = min(low over last 10 sessions)`
  - `stopLoss = max(structuralLow, entryTrigger - 1.5 * ATR20)`
  - `target1 = entryTrigger + 2.0 * (entryTrigger - stopLoss)`
  - `target2 = entryTrigger + 3.5 * (entryTrigger - stopLoss)`
- **Sector Rotation (`SectorRotationEngine.evaluateSector`, requires `>= 60` matched sessions vs `^NSEI`):**
  Constructs cumulative relative strength index `rsLine = stockIdx / marketIdx`, computes 1-month (`20` bars) and 3-month (`60` bars) slopes:
  - `LEADING` (`90`): `rsSlope3M > 0.02 && rsSlope1M > 0.01`
  - `IMPROVING` (`75`): `rsSlope3M < 0 && rsSlope1M > 0.02`
  - `WEAKENING` (`40`): `rsSlope3M > 0 && rsSlope1M < -0.02`
  - `LAGGING` (`20`): `rsSlope3M < -0.02`
  - `NEUTRAL` (`50`): otherwise
- **Composite Opportunity Score (`FusionEngine.generateOpportunityScore`):**
  Dynamically averages observed (finite) factors using weights `[10, 25, 25, 20, 10]`:
  - `regime` (`weight 10`): `{ STRONG_RISK_ON: 100, RISK_ON: 80, SELECTIVE_BULL: 65, NEUTRAL: 50, SELECTIVE_BEAR: 35, RISK_OFF: 0 }`
  - `momentum` (`weight 25`): $\min(100,\; 50 \cdot \text{rs3m} + (\text{relVol} > 1.5 ? 10 : 0))$
  - `technical` (`weight 25`): $\min(100,\; \text{setupQuality} + \text{setupBonus} + (\text{within } 3\%\text{ of pivot} ? 15 : 0))$, where `setupBonus = 15` for `VCP_BREAKOUT`, `NEAR_RECORDED_HIGH`, `CUP_AND_HANDLE`, `NR7_CONTRACTION`, `INSIDE_BAR`, `ASCENDING_TRIANGLE`, `HH_HL_TREND`.
  - `fundamentals` (`weight 20`): `fundamentals.score` (omitted if `null`).
  - `rotation` (`weight 10`): `rotation.score` (omitted if `null`).
  - **Weak Financials Penalty:** If `Number.isFinite(fundamentals.score) && fundamentals.score <= 30`, subtracts **`30`**, clamped `[0, 100]`.
- **Readiness & Rejection Filter (`FusionEngine.evaluateReadiness` + `FusionQueue`):**
  - Rejects if `score < 50`, `riskReward < 1.5`, `currentPrice <= stopLoss`, or `currentPrice >= target1`.
  - Distance $\text{dist} = (\text{entryTrigger} - \text{currentPrice}) / \text{currentPrice}$:
    - `READY`: `-0.02 <= dist <= 0.01` *(downgraded to `DEVELOPING` if `assessTrend().direction !== 'Uptrend'`)*
    - `NEAR_TRIGGER`: `0.01 < dist <= 0.04`
    - `DEVELOPING`: `0.04 < dist <= 0.15`
    - `EXTENDED`: `dist < -0.02`
- **Persistence & Charting:**
  - Deterministic ID: `sha256("${runId}/${symbol}").slice(0, 32)`.
  - Upserts to `trade_plans` with `expected_horizon = '1-3 weeks'`, `confidence = assessment.confidence?.rate ?? null`, and `thesis = { summary, bulletPoints, score, documents, asOf, assessment, earningsDates }`.
  - Frontend `LightweightChart.tsx` (`lightweight-charts` v5) plots candlesticks (`#10b981` / `#ef4444`), overlaid 20%-height volume histogram, dashed price lines for `Entry` (`#10b981`), `Stop` (`#ef4444`), `Target 1` (`#06b6d4`), `Target 2` (`#a855f7`), and dotted support/resistance lines from `chart_annotations`.

---

## 6. Complete Data Contracts, JSON Schemas & SQL DDL

### 6.1 Model Picks Payload (`GET /api/research/picks`)
```json
{
  "running": false,
  "phase": "",
  "error": null,
  "previousSession": false,
  "checkedAt": "2026-11-27T10:00:05.123Z",
  "nextCheckAt": "2026-11-27T10:03:05.123Z",
  "result": {
    "day": "2026-11-27",
    "investmentSession": "2026-11-27",
    "startedAt": "2026-11-27T09:59:10.000Z",
    "completedAt": "2026-11-27T10:00:05.000Z",
    "intradayMode": "Session observations | Closing review | Before regular session",
    "listings": 6268,
    "quotes": 6120,
    "intradayUniverse": 485,
    "investmentUniverse": 200,
    "withValuation": 142,
    "intraday": {
      "bullish": [
        {
          "ticker": "RELIANCE.NS",
          "symbol": "RELIANCE",
          "name": "Reliance Industries Limited",
          "venue": "NSE",
          "isin": "INE002A01018",
          "score": 72.7,
          "price": 2965.0,
          "asOf": "2026-11-27T09:58:42.000Z",
          "source": "Upstox",
          "delay": 0,
          "turnoverCrore": 1420.5,
          "evidence": [
            "From open 1.9%",
            "Previous close 2.2%",
            "Range position 92.3%",
            "Versus liquid-universe median 1.7% pts"
          ]
        }
      ],
      "bearish": []
    },
    "investment": {
      "bullish": [
        {
          "ticker": "...",
          "symbol": "...",
          "name": "...",
          "venue": "NSE",
          "isin": "INE...",
          "score": 61.4,
          "price": 1240.0,
          "asOf": "2026-11-27T09:58:42.000Z",
          "source": "Upstox",
          "delay": 0,
          "turnoverCrore": 310.2,
          "evidence": [
            "Margin of safety 38.4%",
            "ROE 21.5%",
            "Revenue growth 16.2%",
            "Earnings growth 18.9%",
            "Quarter 2026-09-30"
          ]
        }
      ],
      "bearish": []
    }
  }
}
```

### 6.2 Supabase PostgreSQL Schema (`web/server/supabase_research_engine.sql` + DocIntel)
1. **`security_master`**: `symbol` (PK), `company_name`, `exchange`, `instrument_type`, `sector`, `industry`, `market_cap_bucket`, `liquidity_bucket`, `is_fno_eligible`, `listing_date`, `delisting_date`, `is_active`, `instrument_id`.
2. **`daily_ohlcv`**: `id` (UUID PK), `symbol` (FK), `date`, `open`, `high`, `low`, `close`, `volume`, `traded_value`, `delivery_volume`, `delivery_percent`, `split_ratio`, `dividend` (`UNIQUE(symbol, date)`, indexed on `symbol` & `date`).
3. **`market_regime`**: `id` (UUID PK), `date` (`UNIQUE`), `regime_state`, `nifty_trend_score`, `breadth_above_20dma_pct`, `breadth_above_50dma_pct`, `breadth_above_200dma_pct`, `adv_dec_ratio`, `volatility_percentile`.
4. **`stock_features`**: `id` (UUID PK), `symbol` (FK), `date`, `rs_1w`, `rs_1m`, `rs_3m`, `rs_6m`, `residual_momentum`, `atr_20`, `volatility_contraction_score`, `cmf_20`, `trend_quality_score` (`UNIQUE(symbol, date)`).
5. **`analysis_runs`**: `id` (UUID PK), `start_time`, `end_time`, `status`, `current_stage`, `universe_size`, `candidates_remaining`, `model_version`, `errors` (JSONB), `research_summary` (JSONB).
6. **`company_documents`**: `id` (UUID PK), `symbol` (FK), `origin_type`, `source_url`, `published_at`, `retrieval_score` (+ `exchange`, `title`, `url`, `type`, `source_name`, `is_primary_source`, `hash` used by `docintel/pipeline.js`).
7. **`company_document_features`** *(referenced by `docintel/pipeline.js` with resilient missing-column stripping)*: `id`, `symbol`, `document_id`, `document_type`, `filing_date`, `metadata` (JSONB with `discovery_version: 2`, `extracted_facts`), `confidence`, `retrieval_score`, `evidence`, `created_at`.
8. **`extracted_facts`**: `id` (UUID PK), `symbol` (FK), `document_id` (FK), `metric`, `value`, `unit`, `period`, `evidence_date`, `source_url`, `confidence` (`ON CONFLICT (document_id, metric)`).
9. **`chart_annotations`**: `id` (UUID PK), `symbol` (FK), `run_id` (FK), `date`, `annotations` (JSONB).
10. **`trade_plans`**: `id` (UUID/32-hex PK), `run_id` (FK), `symbol` (FK), `date`, `setup_type`, `opportunity_score`, `trade_readiness`, `entry_trigger`, `entry_high`, `stop_loss`, `target_1`, `target_2`, `risk_reward`, `expected_horizon`, `confidence`, `thesis` (JSONB).

---

## 7. HTTP API Reference, Caching Inventory & External Dependencies

### 7.1 Complete HTTP Endpoint Table

| Method & Path | Params / Query | Success Status & Output | Error Statuses |
| :--- | :--- | :--- | :--- |
| `GET /api/research/picks` | — | `200` scheduler status + latest `Report` (`no-store`) | `503` if Supabase unconfigured |
| `GET /api/research/picks/latest.csv` | — | `200` `Equity_picks_<day>.csv` (`text/csv`, `no-store`) | `503` (`Retry-After: 15`) if pending |
| `GET /api/research/suggest` | `q`, `venue` | `200` up to 10 listing matches | `400` bad venue, `503` directory down |
| `GET /api/research/market` | `venue`, `q`, `pattern`, `offset` | `200` paginated board (`20`/page) + coverage | `400` bad venue, `503` sweep/dir unavailable |
| `GET /api/research/snapshot/:symbol` | `:symbol` | `200` live quote + `intradayResearch` | `404` unknown listing, `503` unavailable |
| `GET /api/research/brief/:symbol` | `:symbol` | `200` `priceResearch` + `assessTrend` + `valueResearch` + financials + filings | `400` bad ticker, `404` unknown ISIN/code, `422` `<21` bars, `503` provider down |
| `GET /api/research/news/:symbol` | `:symbol` | `200` 3-bucket Google News (`no-store`) | `503` search/lookup failed |
| `GET /api/research/regime` | — | `200` `{ success, regime }` | `503` DB/data error |
| `GET /api/research/watchlist` | `horizon` (`all`, `next_session`, `next_week`) | `200` `{ success, watchlist (max 30 unique), run }` | `503` DB error |
| `GET /api/research/stock/:symbol` | `:symbol`, `runId` | `200` `{ success, plan, annotations, ohlcv (max 250) }` | `500` DB error |
| `POST /api/research/run` | — | `200` `{ success, runId, message }` | `500` startup failure |
| `GET /api/research/status` | — | `200` `{ success, run }` (detects dead `local-v1` → `INTERRUPTED`) | `503` DB error |

### 7.2 Complete In-Memory & Disk Cache Inventory

| Cache Store | Key | Max Size | TTL | Eviction / Notes |
| :--- | :--- | :---: | :---: | :--- |
| `equity-picks/*.json` (disk) | `YYYY-MM-DD_<ms>.json` | — | Until newer session | Atomic `.tmp` → `rename`, prunes older same-day files |
| `directories` (`equityResearchMarket`) | `NSE` / `BSE` | 2 | `4 hours` | Evicts promise immediately on fetch error |
| `quotes` (`equityResearchMarket`) | `instrument_key` | ~all EQ | `20s` (`1s` selected Upstox) | Rejects older `asOf` timestamps |
| `scans` (`equityResearchMarket`) | `NSE` / `BSE` | 2 | `60s` cooldown | Singleton sweep per venue |
| `brokerCooldown` | global | 1 | `60s` | Trips when Upstox quote API returns non-OK |
| `fundamentals` (`equityPicks`) | `ticker` | `1,200` | `6h` (valued) / `5m` (missing) | FIFO oldest-key eviction |
| `annualAccounts` (`valueResearch`) | `ticker` | `500` | `6 hours` | FIFO oldest-key eviction |
| `intradayResearch` `cache` | `instrument_key` | `300` | `45 seconds` | FIFO oldest-key eviction |
| `researchBrief` `loadSeries` `cache` | `ticker` | `256` | `5 minutes` | FIFO oldest-key eviction |
| `exchangeFetcher` `cache` | `exchange/symbol` | `256` | `5 minutes` | FIFO oldest-key eviction |
| `shareNews` `profiles` / `feeds` | `ticker` / `raw` | `300` | `6 hours` / `60 seconds` | Evicts on promise rejection |
| `pipelineOrchestrator` `benchmarkCache` | `^NSEI` | 1 | `1 hour` | Shared acros and s compute/fusion workers |

### 7.3 External Endpoints & Dependencies
- **Upstox API & CDN:**
  - `https://assets.upstox.com/market-quote/instruments/exchange/{NSE,BSE}.{json,csv}.gz`
  - `https://api.upstox.com/v2/market-quote/quotes` *(requires `UPSTOX_ANALYTICS_TOKEN` or `UPSTOX_ACCESS_TOKEN`)*
  - `https://api.upstox.com/v3/historical-candle/intraday/{key}/minutes/5`
  - `https://api.upstox.com/v3/historical-candle/{key}/days/1/{to}/{from}`
- **Yahoo Finance (`yahoo-finance2`):** `quote`, `chart` (`1d`, `5m`), `quoteSummary` (`financialData`, `defaultKeyStatistics`, `calendarEvents`, `assetProfile`, `price`), `fundamentalsTimeSeries`, `search`, `historical`.
- **NSE & BSE Official Endpoints:**
  - `https://nsearchives.nseindia.com/content/indices/ind_nifty500list.csv`
  - `https://www.nseindia.com/api/corporate-announcements?index=equities&symbol=...`
  - `https://www.bseindia.com/data/xml/announcements.xml`
- **Google News RSS:** `https://news.google.com/rss/search?q=...&hl=en-IN&gl=IN&ceid=IN:en`.
- **Libraries:** `express`, `axios`, `yahoo-finance2`, `rss-parser`, `bullmq`, `ioredis`, `@supabase/supabase-js`, `ml-regression-multivariate-linear`, `csv-parser`, `lightweight-charts` (v5), FastAPI + `PyMuPDF` (`fitz`).

---

## 8. Edge Cases, Failure Modes & Standalone Re-Implementation Blueprint

### 8.1 Built-in Defensive Invariants
1. **Partial Daily Bar Guard (`completedBars`):** Any daily candle for `today` (IST) is discarded prior to `15:40 IST`, preventing intraday partial OHLCV bars from corrupting SMAs, ATRs, or VCPs.
2. **Same-Day Archive Protection on Holidays:** `pickScheduler` checks `result.day === today || current.intradayMode !== 'Closing review'` so weekend/holiday polls never overwrite Friday's closing picks.
3. **Resilient DocIntel Schema Drift (`writeFeatureRow`):** If Supabase rejects an insert/update due to a missing column (`PGRST`/schema mismatch), it iteratively strips the missing column (up to 10 retries) instead of failing the pipeline.
4. **Interrupted Local Scans (`GET /api/research/status`):** Because `local-v1` runs exist only in Node memory (`localRuns` Map), a server restart mid-scan leaves `analysis_runs.status = 'RUNNING'`. `runProgress()` detects `model_version === 'local-v1'` without an active `localRuns` entry and automatically surfaces `status = 'INTERRUPTED'` in the API response.
5. **Cross-Provider Merge Verification (`extendDailyHistory`):** Never blindly concatenates Yahoo and Upstox histories; requires an exact-date anchor whose closes agree within `0.5%` (protecting against unadjusted corporate actions/splits).

### 8.2 Minimal Blueprint to Replicate **Model Picks** Standalone
If an external system wants to implement **only Model Picks** cleanly from scratch in any language (Python, Go, Rust, Node):
1. **Master Loader:** Download Upstox `NSE.json.gz` + `BSE.json.gz`, keep rows where `segment in {'NSE_EQ', 'BSE_EQ'}`, `isin` matches `^INE....01[A-Z0-9]{3}$`, and `trading_symbol` is present.
2. **Sweeper:** Batch 60 instrument keys per HTTP call (`850 ms` pacing) to Upstox v2 Quotes (fallback Yahoo Finance `.NS`/`.BO` validating `currency == 'INR'` and `exchange in {'NSI', 'BSE'}`). Discard ticks with future timestamps (`> now + 60s`) or failed refreshes.
3. **Liquid Universe & Deduplication:** Keep `last >= 10`, `volume > 0`, `last * volume >= 5e7`, `asOf` in active session and `>= min(now, 15:30 IST) - 25m`. Deduplicate by `isin` keeping highest rupee turnover.
4. **Intraday Model:** Compute liquid-universe median return `median`, reject invalid OHLC or bid–ask spread `> 1%`, apply `35*(2*loc - 1) + 30*clamp((last-open)/(high-low)) + 20*clamp(chg/0.04) + 15*clamp((chg-median)/0.04)`, keep `|score| >= 25` with matching sign across `score`, `last - open`, and `last - prior`.
5. **Long-Term Investment Model:** Take top 200 liquid issuers across the full day (`09:15–16:00`), fetch Yahoo `quoteSummary` + 3 consecutive `12M` `dilutedEPS` periods (`330–400` day spacing, `<= 550` days old, `latestQuarter <= 365` days old, `INR`, `EPS_avg > 0`, `BVPS > 0`), compute $\text{ref} = \sqrt{22.5 \cdot \overline{\text{EPS}} \cdot \text{BVPS}}$, apply weighted score (`40` margin-of-safety `/ 0.6`, `30` `(ROE - 0.12) / 0.15`, `20` `(revGrowth - 0.06) / 0.20`, optional `10` `(epsGrowth - 0.06) / 0.25`), keep `|score| >= 15` with `>= 2` sign-aligned factors.
6. **Publish:** Round to `0.1`, emit top `20` bullish / top `10` bearish per horizon, write atomically via `.tmp` → `rename`, and schedule ticks per `nextPickCheck()` (`09:15–16:10 IST`).
