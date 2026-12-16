# Strategy Research Terminal

**The web app and API for the Strategy Research Platform, made for people who are interested in trading. A Next.js frontend and a FastAPI backend with PostgreSQL persistence, Supabase sign-in, live WebSocket streaming, and an LLM copilot that turns plain-English ideas into backtests. It is a learning and hobby project, not production trading software.**

Part of the three-component Strategy Research Platform:
- [Market Data Pipeline](https://github.com/khushal0811/Backtester-Oriented-Market-Data-Pipeline) — Data ingestion & storage
- [Event-Driven Backtesting Engine](https://github.com/khushal0811/Event-Driven-Backtesting-Engine) — Core event simulation engine
- **Strategy Research Terminal** — Full-stack UI & REST/WS APIs (this component)

---

## Technical Architecture

The terminal connects the user interface to the backtesting engine and manages persistence and authentication:

```
                  ┌──────────────────────────────┐
                  │       Next.js Frontend       │
                  │   (React 19 / TypeScript)    │
                  └──────────────┬───────────────┘
                                 │
             HTTP Requests       │       WebSocket Connection
          (Supabase token)       │       (Real-time Streams)
                                 ▼
                  ┌──────────────────────────────┐
                  │       FastAPI Backend        │
                  │       (REST & WS APIs)       │
                  └──────────────┬───────────────┘
                                 │
             SQLAlchemy          │       Engine Thread Pool
             (Asyncpg)           │       (Queued Forwarding)
                                 ▼
   ┌───────────────────┐  ┌──────────────┐  ┌──────────────────┐
   │    PostgreSQL     │  │  yfinance    │  │  Backtesting     │
   │ (Runs/Trades/User)│  │ (On-demand)  │  │  Engine Sub-repo │
   └───────────────────┘  └──────────────┘  └──────────────────┘
```

---

## Core Features

* **Supabase Auth**: Google, GitHub, or email and password. Sign-in happens in the browser with Supabase; the backend has no login or register endpoints and never handles passwords. It only verifies Supabase's signed access tokens against the project's public keys.
* **Server-side copilot**: The Groq key lives only on the backend. The browser calls `POST /api/llm/chat` with its Supabase token, and the backend checks it, rate-limits per user, and forwards the request.
* **Capped concurrency**: Backtests run in a small fixed thread pool (`BACKTEST_MAX_CONCURRENT`, default 2); extra requests are asked to retry.
* **Persistent User Profiles & Transaction Costs**: Saves custom execution metrics per user account. When launching a backtest, user profile parameters (commission model type, fee values, and basis point slippage constraints) are retrieved and injected into the engine.
* **PostgreSQL Session Persistence**: Simulating backtests persists the complete execution profile, portfolio metrics, AI-generated reports, and the full round-trip trade history in the database.
* **Historical Run Restoration**: Restores past runs from the Run History side panel. Hydrating a run loads the complete historical record, re-drawing charts and populating the **Execution Blotter** with exact entries and exits.
* **Real-time Streaming Pipeline**: A custom asyncio queue bridge monitors execution threads, converting backtest snapshots into WebSocket events to update progress bars, trade logs, and charts bar-by-bar.
* **Aesthetic and Precision Upgrades**:
  * Date labels display the full date including the year (e.g. `2024-03-12`) rather than truncated month-day indices.
  * The benchmark comparison is labelled "Excess vs SPY" (strategy return minus benchmark return), with beta shown separately, so it is not mistaken for Jensen's alpha.

---

## Repository Layout

```
strategy-research-terminal/
├── backend/
│   ├── main.py                 # FastAPI setup and WebSocket router
│   ├── config.py               # Path configurations & env safety checks
│   ├── alembic/                # Versioned database migrations (run on startup)
│   ├── api/
│   │   ├── routes.py           # REST routes (data query & backtest launch)
│   │   └── schemas.py          # Request and response schemas (Pydantic)
│   ├── auth/
│   │   ├── router.py           # /auth/me and /auth/costs (user profile)
│   │   ├── schemas.py          # Authentication contracts
│   │   └── utils.py            # Supabase access-token verification (JWKS)
│   ├── llm/
│   │   └── router.py           # Groq proxy: signed-in only, rate-limited
│   ├── db/
│   │   ├── database.py         # SQLAlchemy engine & async session pools
│   │   └── models.py           # User & BacktestRun relational tables
│   ├── runs/
│   │   ├── router.py           # Run retrieval, deletion, and patch routes
│   │   └── schemas.py          # Persistence serialization schemas
│   ├── pipeline/
│   │   └── fetcher.py          # Downloads missing symbols at runtime
│   ├── validation/
│   │   └── config_validator.py # Engine parameter bounds checking
│   └── websocket/
│       └── manager.py          # Streams live events & saves complete runs to DB
│
└── frontend/
    ├── app/
    │   └── page.tsx            # Interactive layout & Zustand bindings
    ├── components/
    │   ├── input/              # Universe chips & parameter forms
    │   ├── charts/             # Equity, Drawdown, and Sharpe charts
    │   ├── analytics/          # Metrics cards & Execution Blotter log
    │   └── history/            # Side panel run history & modal summaries
    ├── hooks/
    │   ├── useBacktest.ts      # Launches runs & handles auth headers
    │   └── useWebSocket.ts     # WebSocket connect, message parser & disconnect hooks
    └── store/
        └── terminalStore.ts    # Zustand global store managing app state
```

---

## Configuration Settings

### Backend Environment Configuration
Create a `.env` file inside `strategy-research-terminal/backend/.env`:
```env
# Module Paths
DATA_DIR=/path/to/Backtester-Oriented-Market-Data-Pipeline/data
ENGINE_PATH=/path/to/Event-Driven-Backtesting-Engine
PIPELINE_PATH=/path/to/Backtester-Oriented-Market-Data-Pipeline

# Database and sign-in verification
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/strategy_terminal
SUPABASE_URL=https://<project-ref>.supabase.co

# Strategy copilot (backend only; the browser never sees this key)
GROQ_API_KEY=gsk_your_groq_api_key_here
# GROQ_MODEL=openai/gpt-oss-120b
# LLM_RATE_LIMIT=20             # requests per user per window
# BACKTEST_MAX_CONCURRENT=2     # simultaneous backtests
```

There is no JWT secret to generate. Supabase signs the access tokens, and the backend
verifies them with the project's public keys.

### Database migrations
The schema is versioned with Alembic. On startup the backend applies any pending
migrations, so there is nothing to run by hand. The first revision (`0001`) is safe on
a database that already has the tables. To change the schema:

```bash
cd backend
# edit db/models.py, then:
alembic revision --autogenerate -m "describe the change"
# review the file it creates in alembic/versions/, then commit it
alembic upgrade head      # optional: apply now instead of on next startup
```

### Frontend Environment Configuration
Create a `.env.local` file inside `strategy-research-terminal/frontend/.env.local`:
```env
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
NEXT_PUBLIC_WS_URL=ws://127.0.0.1:8000
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
```

The Groq key is not set here; the copilot runs on the backend.

---

## API Documentation

### User Account Endpoints
Sign-up and sign-in are done by Supabase in the browser, so there are no register or
login endpoints here. Send the Supabase access token as `Authorization: Bearer <token>`.

* `GET /auth/me` — Fetches current user information.
* `PUT /auth/costs` — Updates the user's default transaction settings (`commission_model`, `commission_value`, `slippage_bps`).

### Strategy Copilot Endpoints
* `POST /api/llm/chat` — Groq chat completion. Signed-in users only, rate-limited per user.
* `GET /api/llm/status` — Whether the server has a Groq key configured.

### Historical Runs Endpoints
* `GET /api/runs` — Lists the user's completed simulation runs.
* `GET /api/runs/{run_id}` — Fetches details of a specific run including complete trades list and metrics.
* `DELETE /api/runs/{run_id}` — Deletes a simulation run from the history database.
* `PATCH /api/runs/{run_id}/report` — Saves the AI-generated markdown report to the database record.

### Ingestion & Launch Endpoints
* `GET /api/data/symbols` — Lists symbols currently available in local Parquet storage.
* `GET /api/data/info/{symbol}` — Probes symbol availability, checking if it is stored locally or fetchable via yfinance.
* `POST /api/backtest/run` — Validates configurations, fetches missing asset records, registers the simulation session, and outputs a `run_id`.

### Live WebSocket Connection
* `WS /ws/backtest/{run_id}` — Streams progress, trades and final metrics. The first message the client sends must be `{"type": "auth", "token": "<access token>"}`, or a `null` token to run as an unsaved guest. The token is never put in the URL, because URLs are written to proxy and browser logs.

---

## Known limitations

* Market data comes from `yfinance`, an unofficial source that can rate-limit or block cloud IPs. Prices are stored split-adjusted but not dividend-adjusted, and dividends are credited as cash by the engine, so they are counted once.
* The engine is CPU-bound Python in a small thread pool, so concurrent runs share one core's worth of work. The server caps concurrent runs rather than slowing everyone down.
* A run lives on one server and one WebSocket. Closing or refreshing the tab mid-run stops it, and only finished runs are saved.
* Market data is a local-disk cache. It is wiped on each Render redeploy and re-downloaded. Parquet writes are locked and atomic.
* Fills happen at the next bar's open plus your slippage, with no volume limit or market impact, so very illiquid stocks are not modelled realistically.

---

## Development Guide

### 1. Launch the Backend REST Server
```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 2. Launch the Next.js Client
```bash
cd frontend
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to access the research workspace dashboard.

---

## License

MIT — see [LICENSE](LICENSE).
