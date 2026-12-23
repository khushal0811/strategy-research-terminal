# Strategy Research Terminal

The web app for the [Strategy Research Platform](https://github.com/khushal0811/strategy-research-platform): a FastAPI backend and a Next.js frontend that run backtests and walk-forward optimizations and stream the results live.

It is a portfolio project. It works end to end, but it is built for learning and demos, not for real trading.

Live demo: https://strategy-research-terminal.vercel.app

## What it does

- Sign in with Google, GitHub, or email and password (Supabase Auth).
- Pick one of the engine's ten built-in strategies and set its parameters by hand. Every field is typed and checked.
- Run the backtest and watch the equity curve, trades, and metrics update live over a WebSocket.
- Run a walk-forward optimization from the Optimizer tab: give each parameter a list or range of values, and see per-fold train and test results, the overfitting gap, and the top combinations.
- Save finished backtests and optimizations to PostgreSQL and reopen them later from one history list.
- Optional AI: describe a stock universe in plain English, and generate a short written review of a finished backtest. The review is given the run's real settings and numbers and told not to go beyond them. AI is not used to choose or configure strategies.
- Set your own commission and slippage defaults.

## How it works

```text
Next.js (Vercel)  --REST / WebSocket-->  FastAPI (Render)  -->  backtesting engine
                                            |        |
                                      PostgreSQL   Parquet market data
```

- **Auth.** Supabase signs the user in. The backend never sees a password: it checks the Supabase access token against the project's public keys (JWKS).
- **Running a backtest.** `POST /api/backtest/run` validates the request, downloads missing data, and returns a run id. The browser then connects to `WS /ws/backtest/{run_id}` and sends its token as the first message (not in the URL). The engine runs in a worker thread and pushes messages to the socket through an `asyncio.Queue`.
- **Optimizing.** `POST /api/optimize/run` validates the grid (names, types, ranges, cross-field rules, size caps), downloads missing data, and returns a run id with the fold and combination counts. The request carries a fold count and a train-to-test ratio; the server derives the train and test days from them so the windows tile the date range, and stores both with the saved run so it reproduces exactly. `WS /ws/optimize/{run_id}` then streams `progress`, `fold` and `complete` messages, and accepts `{"action": "stop"}` to cancel. The walk-forward logic lives in the engine (`engine/walkforward.py`).
- **Limits.** At most 2 backtests run at once (`BACKTEST_MAX_CONCURRENT`). Optimizations have their own limit of 1 (`OPTIMIZE_MAX_CONCURRENT`) so they cannot starve backtests, and a request over `OPTIMIZE_MAX_RUNS` (3000) backtests is refused. Others are told to retry.
- **AI features.** `POST /api/llm/chat` forwards to Groq. It needs a signed-in user and is rate limited per user. The Groq key exists only on the backend.
- **Database.** SQLAlchemy (async) with Alembic migrations, applied on startup.

## Project layout

```text
backend/
  main.py          app setup and the WebSocket endpoint
  api/             backtest and data routes, request schemas
  optimize/        walk-forward optimizer: schemas, parameter rules, POST /api/optimize/run
  auth/            Supabase token verification, /auth/me, /auth/costs
  llm/             Groq proxy
  runs/            saved run history
  db/              models and session setup
  alembic/         database migrations
  pipeline/        downloads missing symbols
  validation/      checks backtest parameters
  websocket/       runs the engine and streams results
frontend/
  app/             pages (landing, login, terminal, optimizer, reset password)
  components/      inputs, optimizer views, charts, metrics, history
  constants/       strategySchema.ts: every strategy's typed parameters and rules
  hooks/           backtest, optimizer, WebSocket, runs
  store/           Zustand state (terminal and optimizer)
  llm/             prompts for the universe picker and the report
```

## API

| Endpoint | Purpose |
| --- | --- |
| `GET /auth/me`, `PUT /auth/costs` | Current user and their commission and slippage defaults |
| `POST /api/backtest/run` | Validate a backtest and get a run id |
| `WS /ws/backtest/{run_id}` | Live progress, trades, metrics. First message: `{"type": "auth", "token": ...}` |
| `GET /api/data/symbols`, `GET /api/data/info/{symbol}` | What data is available |
| `POST /api/optimize/run` | Validate a walk-forward optimization and get a run id |
| `WS /ws/optimize/{run_id}` | Live progress, per-fold results, final summary. Same auth message as the backtest socket |
| `GET /api/runs/`, `GET /api/runs/{id}`, `DELETE /api/runs/{id}` | Saved backtests and optimizations, each with a `kind` of `backtest` or `optimize` |
| `PATCH /api/runs/{id}/report` | Save an AI-written report on your own run |
| `POST /api/llm/chat`, `GET /api/llm/status` | AI universe picker and report writer |
| `GET /health` | Health check |

## Run locally

Requires Python 3.11+, Node 20+, a Supabase project, and a Groq key. Clone the platform repo with submodules first (see its README), then:

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r ../../Backtester-Oriented-Market-Data-Pipeline/requirements.txt
cp .env.example .env      # fill in the values
uvicorn main:app --reload --port 8000
```

```bash
cd frontend
cp .env.example .env.local   # fill in the values
npm install && npm run dev
```

Backend variables: `DATABASE_URL`, `SUPABASE_URL`, `GROQ_API_KEY`, `CORS_ORIGINS`, `DATA_DIR`, `ENGINE_PATH`, `PIPELINE_PATH`. Optional: `GROQ_MODEL`, `LLM_RATE_LIMIT`, `BACKTEST_MAX_CONCURRENT`, `OPTIMIZE_MAX_CONCURRENT`, `OPTIMIZE_MAX_RUNS`.

Frontend variables: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

To change the database schema, edit `db/models.py`, run `alembic revision --autogenerate -m "message"` from `backend/`, review the new file in `alembic/versions/`, and commit it.

## Tests

```bash
cd backend
pip install -r requirements-dev.txt
pytest
```

The tests run offline against synthetic prices. They cover token verification, request validation, and the full path a user takes: POST a backtest or an optimization, open the WebSocket, and read the stream. One test checks that every streamed fill is priced at that bar's open and not at the close of the bar that signalled it. They need the engine and pipeline repos checked out next to this one (the submodules do that).

## Known limitations

- Market data comes from `yfinance` (unofficial) and is cached on local disk, which is wiped on each Render deploy.
- The engine is CPU-bound Python in a thread pool, so concurrent runs slow each other down. That is why the server caps them.
- A run is tied to one WebSocket. Closing the tab stops it, and only finished runs are saved.
- Strategies come only from the engine's built-in set. User-written strategy code is not supported, so no user code runs on the server.
- An optimization is combinations times folds backtests in a row. It is capped and cancellable, and only finished optimizations are saved.
- Rate limiting is in memory, so it resets on restart and would not work across several servers.

## License

MIT
