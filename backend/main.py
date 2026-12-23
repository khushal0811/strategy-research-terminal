"""
main.py — FastAPI application entry point for the Strategy Research Terminal backend.

Start with:
    cd backend && uvicorn main:app --reload --port 8000

Routes:
    GET  /health                    — Health check
    GET  /api/data/info/{symbol}    — Symbol data availability
    GET  /api/data/symbols          — List all available symbols
    POST /api/backtest/run          — Launch a backtest, receive run_id
    WS   /ws/backtest/{run_id}      — Stream live results
    POST /api/optimize/run          — Launch a walk-forward optimization, receive run_id
    WS   /ws/optimize/{run_id}      — Stream optimizer progress, folds and the final result
"""

# config.py import MUST come first — adds engine and pipeline to sys.path
import config  # noqa: F401
import asyncio
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from api.routes import router

from db.database import create_tables
from auth.router import router as auth_router
from runs.router import router as runs_router
from llm.router import router as llm_router
from optimize.router import router as optimize_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Modern lifespan handler — replaces deprecated @app.on_event('startup')."""
    await create_tables()
    yield


# Seconds a new WebSocket client has to send its auth message before it is treated as a guest.
AUTH_TIMEOUT_S = 5.0

# CORS origins — configurable via env var for production lockdown.
# Default '*' is dev-only; production should set e.g. "https://app.example.com"
_cors_origins_raw = os.environ.get("CORS_ORIGINS", "*")
CORS_ORIGINS = [o.strip() for o in _cors_origins_raw.split(",")]

app = FastAPI(
    title="Strategy Research Terminal",
    description=(
        "FastAPI backend for the Strategy Research Terminal: deterministic event-driven "
        "backtests and a walk-forward optimizer. AI is used only for universe selection "
        "and the performance report."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=CORS_ORIGINS != ["*"],  # True when origins are pinned
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api")
app.include_router(auth_router)           # /auth/me, /auth/costs (sign-in itself is Supabase Auth)
app.include_router(runs_router, prefix="/api")  # /api/runs/
app.include_router(llm_router, prefix="/api")   # /api/llm/chat, /api/llm/status
app.include_router(optimize_router, prefix="/api")  # /api/optimize/run


@app.get("/health", tags=["health"])
def health():
    """Health check — confirms the server is running and paths are valid."""
    return {"status": "ok"}


@app.websocket("/ws/backtest/{run_id}")
async def websocket_backtest(websocket: WebSocket, run_id: str):
    """
    WebSocket endpoint - streams live backtest results.

    Flow:
      1. Client POSTs /api/backtest/run to receive a run_id.
      2. Client connects here with that run_id and sends its first message:
             {"type": "auth", "token": "<supabase access token>" | null}
         The token travels in that message, never in the URL, because URLs are
         written to proxy, load balancer and browser logs.
      3. Engine runs in a thread pool; messages are forwarded via asyncio.Queue.
      4. Connection closes automatically on 'complete' or 'error' message.

    A client that sends no auth message within a few seconds is treated as a guest:
    the run still executes but is not saved.

    Note: get_run_config and run_and_stream are imported here (not at module top)
    so the app starts cleanly even if these modules have not been loaded yet.
    """
    # Lazy imports - avoid circular import at module load time
    from api.routes import get_run_config
    from websocket.manager import run_and_stream

    await websocket.accept()
    try:
        req = get_run_config(run_id)

        # Resolve the authenticated user from the first message, if a token was sent.
        user = None
        try:
            first = await asyncio.wait_for(websocket.receive_json(), timeout=AUTH_TIMEOUT_S)
            token = first.get("token") if isinstance(first, dict) and first.get("type") == "auth" else None
            if token:
                from auth.utils import get_current_user_from_token
                from db.database import AsyncSessionLocal
                async with AsyncSessionLocal() as db:
                    user = await get_current_user_from_token(token, db)
        except Exception:
            pass  # unauthenticated run - still execute, just don't save

        await run_and_stream(websocket, req, user_id=str(user.id) if user else None)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        # Catch any HTTPExceptions or general execution errors
        detail = getattr(exc, "detail", str(exc))
        try:
            await websocket.send_json({"type": "error", "message": detail})
        except Exception:
            pass
    finally:
        try:
            await websocket.close()
        except RuntimeError:
            pass  # already closed


@app.websocket("/ws/optimize/{run_id}")
async def websocket_optimize(websocket: WebSocket, run_id: str):
    """
    WebSocket endpoint - streams a walk-forward optimization.

    Same handshake as /ws/backtest: POST /api/optimize/run for a run_id, connect here, and
    send {"type": "auth", "token": "<supabase access token>" | null} as the first message.
    The server then sends progress, fold, and finally complete or error messages. Send
    {"action": "stop"} to cancel. A signed-in user's finished run is saved; a guest's is not.
    """
    from optimize.router import get_optimize_config
    from websocket.manager import run_and_stream_optimize

    await websocket.accept()
    try:
        req = get_optimize_config(run_id)

        user = None
        try:
            first = await asyncio.wait_for(websocket.receive_json(), timeout=AUTH_TIMEOUT_S)
            token = first.get("token") if isinstance(first, dict) and first.get("type") == "auth" else None
            if token:
                from auth.utils import get_current_user_from_token
                from db.database import AsyncSessionLocal
                async with AsyncSessionLocal() as db:
                    user = await get_current_user_from_token(token, db)
        except Exception:
            pass  # unauthenticated run - still execute, just don't save

        await run_and_stream_optimize(websocket, req, user_id=str(user.id) if user else None)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        detail = getattr(exc, "detail", str(exc))
        try:
            await websocket.send_json({"type": "error", "message": detail})
        except Exception:
            pass
    finally:
        try:
            await websocket.close()
        except RuntimeError:
            pass  # already closed
