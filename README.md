# Strategy Research Terminal

The web app for the [Strategy Research Platform](https://github.com/khushal0811/strategy-research-platform): a FastAPI backend and a Next.js frontend that run backtests and stream the results live.

It is a portfolio project. It works end to end, but it is built for learning and demos, not for real trading.

Live demo: https://strategy-research-terminal.vercel.app

## What it does

- Sign in with Google, GitHub, or email and password (Supabase Auth).
- Describe a strategy in plain English. The backend calls Groq to turn it into one of the engine's built-in strategies.
- Run the backtest and watch the equity curve, trades, and metrics update live over a WebSocket.
- Save finished runs to PostgreSQL and reopen them later from the history panel.
- Set your own commission and slippage defaults.

## How it works

```text
Next.js (Vercel)  --REST / WebSocket-->  FastAPI (Render)  -->  backtesting engine
                                            |        |
                                      PostgreSQL   Parquet market data
```

- **Auth.** Supabase signs the user in. The backend never sees a password: it checks the Supabase access token against the project's public keys (JWKS).
- **Running a backtest.** `POST /api/backtest/run` validates the request, downloads missing data, and returns a run id. The browser then connects to `WS /ws/backtest/{run_id}` and sends its token as the first message (not in the URL). The engine runs in a worker thread and pushes messages to the socket through an `asyncio.Queue`.
- **Limits.** At most 2 backtests run at once (`BACKTEST_MAX_CONCURRENT`). Others are told to retry.
- **Copilot.** `POST /api/llm/chat` forwards to Groq. It needs a signed-in user and is rate limited per user. The Groq key exists only on the backend.
- **Database.** SQLAlchemy (async) with Alembic migrations, applied on startup.

## Project layout

```text
backend/
  main.py          app setup and the WebSocket endpoint
  api/             backtest and data routes, request schemas
  auth/            Supabase token verification, /auth/me, /auth/costs
  llm/             Groq proxy
  runs/            saved run history
  db/              models and session setup
  alembic/         database migrations
  pipeline/        downloads missing symbols
  validation/      checks backtest parameters
  websocket/       runs the engine and streams results
frontend/
  app/             pages (landing, login, terminal, reset password)
  components/      inputs, charts, metrics, history
  hooks/           backtest, WebSocket, runs
  store/           Zustand state
  llm/             prompts that turn text into a strategy config
```

## API

| Endpoint | Purpose |
| --- | --- |
| `GET /auth/me`, `PUT /auth/costs` | Current user and their commission and slippage defaults |
| `POST /api/backtest/run` | Validate a backtest and get a run id |
| `WS /ws/backtest/{run_id}` | Live progress, trades, metrics. First message: `{"type": "auth", "token": ...}` |
| `GET /api/data/symbols`, `GET /api/data/info/{symbol}` | What data is available |
| `GET /api/runs/`, `GET /api/runs/{id}`, `DELETE /api/runs/{id}` | Saved runs |
| `PATCH /api/runs/{id}/report` | Save an AI-written report on your own run |
| `POST /api/llm/chat`, `GET /api/llm/status` | Strategy copilot |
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

Backend variables: `DATABASE_URL`, `SUPABASE_URL`, `GROQ_API_KEY`, `CORS_ORIGINS`, `DATA_DIR`, `ENGINE_PATH`, `PIPELINE_PATH`. Optional: `GROQ_MODEL`, `LLM_RATE_LIMIT`, `BACKTEST_MAX_CONCURRENT`, `ALLOW_CUSTOM_STRATEGIES` (default off).

Frontend variables: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

To change the database schema, edit `db/models.py`, run `alembic revision --autogenerate -m "message"` from `backend/`, review the new file in `alembic/versions/`, and commit it.

## Tests

```bash
cd backend
pip install -r requirements-dev.txt
pytest
```

The tests run offline against synthetic prices. They cover token verification, request validation, and the full path a user takes: POST a backtest, open the WebSocket, and read the stream. One test checks that every streamed fill is priced at that bar's open and not at the close of the bar that signalled it. They need the engine and pipeline repos checked out next to this one (the submodules do that).

## Known limitations

- Market data comes from `yfinance` (unofficial) and is cached on local disk, which is wiped on each Render deploy.
- The engine is CPU-bound Python in a thread pool, so concurrent runs slow each other down. That is why the server caps them.
- A run is tied to one WebSocket. Closing the tab stops it, and only finished runs are saved.
- Custom Python strategies run with `exec` and no sandbox, so they are off unless `ALLOW_CUSTOM_STRATEGIES=true` is set on the backend (local use only). When off, the API refuses them and the Python Code tab is disabled.
- Rate limiting is in memory, so it resets on restart and would not work across several servers.

## License

MIT
