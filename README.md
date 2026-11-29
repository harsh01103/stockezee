# Stockezee: Options Analytics, Quant Engine & Trading Classroom

[![CI](https://github.com/harsh01103/stockezee/actions/workflows/ci.yml/badge.svg)](https://github.com/harsh01103/stockezee/actions/workflows/ci.yml)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776ab?logo=python&logoColor=white)

An end-to-end platform for Indian index options (NIFTY / BANKNIFTY): a Python microstructure and Greeks engine, a
Node/Express gateway, and a React web app, plus a **no-login Demo Lab** where anyone can replay a real recorded
market day, paper-trade it, and learn to read candlesticks and the option chain.

![Demo Lab trading floor](docs/screenshots/demo-lab.png)

## Try it in 60 seconds (no broker login)

```bash
docker compose up --build        # then open http://localhost:8080  -> "Demo Lab"
```

or without Docker:

```bash
cd web/app && npm ci && npm run dev      # http://localhost:5173/#/demo-lab
```

The Demo Lab needs **no API keys, no Upstox account and no backend**. It runs entirely in the browser.

## Demo mode

| | |
|---|---|
| **Replay** | Play / pause / step through a recorded NIFTY options session (23 Jun 2026, weekly expiry 30 Jun) at 1x to 15x speed, on 1, 5 or 15 minute candles. |
| **Real prices** | Every option price is a recorded Upstox tick from this project's own capture pipeline (21 strikes x CE/PE, ~250 minutes). The index candles are reconstructed from put-call parity on those prices, because the pipeline stores option ticks only. The data is labelled as such in the UI. |
| **Paper trading** | Buy or write Calls and Puts at the recorded price with virtual Rs 5,00,000: lots, margin for short positions, STT / brokerage / GST charges, positions, order log, equity curve, end-of-day summary. |
| **Greeks** | Delta, gamma, theta (per day) and vega (per vol point) are computed for every contract using the same Black-Scholes conventions as the Python engine, with implied volatility solved from the recorded price. |
| **Candle reading** | Click any candle for a plain-English reading; classic patterns (doji, hammer, shooting star, engulfing, marubozu) are detected and labelled on the chart. |
| **Academy** | Seven interactive lessons: payoff diagrams, reading the option chain, building a candle, a pattern gallery that jumps to real examples in the replay, a Greeks what-if simulator, position sizing / theta decay / charges, and a searchable glossary. |
| **Coach & missions** | Contextual tips (time decay, stop-loss, pattern alerts) and a checklist that takes a beginner from the first order to finishing the day flat. |

Everything lives under [`web/app/src/features/demo`](web/app/src/features/demo): pure, unit-tested logic in `lib/`
(Black-Scholes, candle patterns, the paper account) and the UI in `components/` and `academy/`.

## Repository layout

```
stockezee/
├── OPTIONS/                  Python quant engine (market ingestion, Greeks, signals, runner)
├── stockezee/                Installable Python package (screener, indicators, backtest, API)
├── tests/                    pytest suites (package tests + engine pricing/Greeks/label tests)
├── web/
│   ├── app/                  React 19 + Vite + TypeScript (strict) + Tailwind frontend
│   │   ├── src/features/demo Demo Lab: replay data, pricing, paper account, lessons
│   │   └── e2e/              Playwright end-to-end tests
│   ├── server/               Express gateway (Upstox auth, options routes, Redis queue)
│   └── api/                  Vercel serverless handlers (TypeScript, strict)
├── docker-compose.yml        web + api + redis (+ optional engine profile)
├── .env.example              every environment variable, placeholders only
└── .github/workflows/ci.yml  lint, types, tests, build on every push
```

## Development

| Task | Command |
|---|---|
| Install everything | `make install web-install` |
| Python tests (+90 % coverage gate) | `make cov` |
| Lint / strict types / unit tests / build | `make web-lint web-types web-test web-build` |
| Playwright end-to-end tests | `cd web/app && npx playwright install chromium && npm run e2e` |
| Everything CI runs | `make check` |

**CI** ([`ci.yml`](.github/workflows/ci.yml)) runs on every push and pull request: Python tests with a coverage gate and
package build; web ESLint, strict `tsc`, Vitest and production build; strict type-check of the serverless API;
Playwright tests against the production build; and a Docker Compose validation + image build.

**Tests**: pricing, Greeks, implied volatility and forward-return labelling are covered in
[`tests/engine`](tests/engine) (they exercise the real engine source in `OPTIONS/runner.py` and
`OPTIONS/research/labels.py`); the Demo Lab's TypeScript logic has its own Vitest suites next to the code.

## Configuration

Copy [`.env.example`](.env.example) to `.env` and fill in only what you need. Real secrets live in `.env` (git-ignored);
the repository only ever contains placeholders. The Demo Lab works without any of them.

## Docker

```bash
docker compose up --build                    # web (8080) + api (4000) + redis
docker compose --profile engine up --build   # + live Python quant engine (needs Upstox keys in .env)
```

## Python engine quickstart

```bash
cd OPTIONS
python -m venv venv && source venv/bin/activate      # Windows: .\venv\Scripts\activate
pip install -r requirements.txt
cp ../.env.example .env                              # add your Upstox credentials
python runner.py
```

## Key engine capabilities

1. **Microstructure & order-book ingestion** (`OPTIONS/market`): binary L2 Protobuf decoding from Upstox, direct NSE option-chain ingestion, spread filters and toxic-flow detection.
2. **Greeks & ML execution gating** (`OPTIONS/opportunities`): Black-Scholes with Vanna, Volga and Charm; half-Kelly sizing, ATR trailing stops, time-of-day risk blocks; 14 benchmark ML models evaluated in R.
3. **Web dashboard & gateway** (`web`): live options chain, charts, signal leaderboards, paper ledger, Express + Supabase + Redis.

> **Disclaimer.** This is an educational project. Paper trades use virtual money and place no real orders. Nothing here is investment advice; options trading involves substantial risk of loss.

---

## 📄 Academic Research & Reports
- [Master Project Submission Portfolio](MASTER_PROJECT_SUBMISSION_PORTFOLIO.md)
- [IEEE Research Paper: Options Quantitative Engine](IEEE_RESEARCH_PAPER_OPTIONS_QUANT_ENGINE.md)
- [Testing & Development Report](DOCUMENT_A_TESTING_AND_DEVELOPMENT_REPORT.md)
- [Project Demo Walkthrough](DOCUMENT_B_PROJECT_DEMO_WALKTHROUGH.md)
- [Mathematical Models & Technical Appendix](DOCUMENT_C_PROJECT_REPORT_AND_APPENDIX.md)
