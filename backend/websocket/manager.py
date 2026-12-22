"""
websocket/manager.py — WebSocket streaming handler for the Strategy Research Terminal.

Bridges the synchronous, blocking engine with FastAPI's async WebSocket layer using:
  - asyncio.Queue for message passing from thread → event loop
  - loop.run_in_executor() to run the engine in a thread pool (non-blocking)
  - asyncio.run_coroutine_threadsafe() to put messages onto the queue from the thread
  - threading.Event for disconnect signaling (thread-safe, unlike asyncio.Event)

Message flow:
    Engine thread → emit() → asyncio.run_coroutine_threadsafe → asyncio.Queue
    Event loop   → queue.get() → websocket.send_json()

Disconnect handling (deliberate design decision):
    When a client disconnects mid-run:
      1. The `disconnected` threading.Event is set.
      2. All subsequent emit() calls become no-ops (fast path, no queue put).
      3. The engine continues to completion in the thread pool.
      4. The asyncio.Queue and future are garbage collected after the coroutine exits.

    Rationale: The engine's run() loop is synchronous — there is no cooperative
    cancellation point. Calling future.cancel() after run_in_executor() does NOT
    interrupt a running synchronous function. The cleanest option is to let it
    finish silently. CPU cost is paid once either way.

emit_callback message types (from engine.py, forwarded unchanged):
    { "type": "progress", "bar": int, "total": int, "percent": float,
      "equity": float, "timestamp": str }
    { "type": "trade", "symbol": str, "side": str, "quantity": int,
      "fill_price": float, "timestamp": str }
    { "type": "dividend", "symbol": str, "dividend_per_share": float,
      "timestamp": str }

Messages added by this layer:
    { "type": "complete", "metrics": { ...MetricsResult fields... } }
    { "type": "error", "message": str }

The walk-forward optimizer (run_and_stream_optimize, at the bottom) uses the same thread-to-queue
bridge with its own messages: progress, fold, complete, error. Unlike a backtest it is cancelled
when the client disconnects or sends {"action": "stop"}, because it can run for minutes.
"""

import asyncio
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

from fastapi import WebSocket

import config  # noqa: F401 — triggers sys.path setup before engine imports

from engine.config import BacktestConfig, StrategyConfig
from engine.walkforward import WalkForwardCancelled, WalkForwardResult, walk_forward
from run_backtest import run_backtest_from_config


# ---------------------------------------------------------------------------
# Config conversion
# ---------------------------------------------------------------------------

def _build_engine_config(req) -> BacktestConfig:
    """
    Convert a BacktestRequestSchema (Pydantic) to the engine's BacktestConfig.

    This is the bridge between the API layer and the engine contract.
    All field names and units must match engine/config.py exactly.
    """
    return BacktestConfig(
        symbols          = req.symbols,
        strategy         = StrategyConfig(
            type         = req.strategy.type,
            parameters   = req.strategy.parameters,
        ),
        start_date       = req.start_date,
        end_date         = req.end_date,
        interval         = req.interval,
        initial_capital  = req.initial_capital,
        position_sizing  = req.position_sizing,
        position_size    = req.position_size,    # percentage mode: 10.0 = 10%, /100 inside run_backtest_from_config
        risk_per_trade   = req.risk_per_trade,   # fraction: 0.02 = 2%
        stop_fraction    = req.stop_fraction,
        max_position_pct = req.max_position_pct,
        liquidate_at_end = req.liquidate_at_end,
        benchmark_symbol = req.benchmark_symbol,
        include_dividends= req.include_dividends,
        commission_model = req.commission_model,
        commission_value = req.commission_value,
        slippage_bps     = req.slippage_bps,
    )


def _serialize_metrics(result) -> dict:
    """
    Serialize a MetricsResult dataclass to a JSON-safe dict.

    All fields verified against engine/metrics.py MetricsResult definition.
    Optional fields (sharpe_ratio, cagr, etc.) may be None — JSON null is fine.
    """
    return {
        "total_return":               result.total_return,
        "price_return":               result.price_return,
        "total_return_with_dividends":result.total_return_with_dividends,
        "cagr":                       result.cagr,
        "sharpe_ratio":               result.sharpe_ratio,
        "max_drawdown":               result.max_drawdown,
        "volatility":                 result.volatility,
        "win_rate":                   result.win_rate,
        "total_trades":               result.total_trades,
        "avg_trade_return":           result.avg_trade_return,
        "total_dividend_income":      result.total_dividend_income,
        "initial_value":              result.initial_value,
        "final_value":                result.final_value,
        "benchmark_return":           result.benchmark_return,
        "alpha":                      result.alpha,
        "total_commission_paid":      result.total_commission_paid,
        # Added fields. getattr keeps this working against an older engine.
        "excess_return":              getattr(result, "excess_return", result.alpha),
        "beta":                       getattr(result, "beta", None),
        "jensens_alpha":              getattr(result, "jensens_alpha", None),
        "sortino_ratio":              getattr(result, "sortino_ratio", None),
        "calmar_ratio":               getattr(result, "calmar_ratio", None),
        "profit_factor":              getattr(result, "profit_factor", None),
        "avg_win":                    getattr(result, "avg_win", None),
        "avg_loss":                   getattr(result, "avg_loss", None),
        "exposure":                   getattr(result, "exposure", None),
        "turnover":                   getattr(result, "turnover", None),
        "open_positions":             getattr(result, "open_positions", 0),
        "unrealized_pnl":             getattr(result, "unrealized_pnl", 0.0),
        "rejected_orders":            getattr(result, "rejected_orders", 0),
        "partial_fills":              getattr(result, "partial_fills", 0),
        "dropped_signals":            getattr(result, "dropped_signals", 0),
        "unfilled_orders":            getattr(result, "unfilled_orders", 0),
        "skipped_symbols":            getattr(result, "skipped_symbols", []),
    }


# ---------------------------------------------------------------------------
# Engine thread function
# ---------------------------------------------------------------------------

def _run_engine_in_thread(req, emit_fn, shutdown_event: threading.Event) -> dict:
    """
    Blocking engine execution — runs in thread pool executor.

    Returns a dict with:
      { "ok": True,  "metrics": {...} }   on success
      { "ok": False, "error": "..." }     on failure
    """
    try:
        engine_config = _build_engine_config(req)
        result = run_backtest_from_config(
            config        = engine_config,
            emit_callback = emit_fn,
            data_dir      = config.DATA_DIR,
            shutdown_event= shutdown_event,
        )
        return {"ok": True, "metrics": _serialize_metrics(result)}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


# ---------------------------------------------------------------------------
# Main streaming coroutine
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Concurrency limit
# ---------------------------------------------------------------------------
# The engine is CPU-bound pure Python, so threads share one core's worth of work
# (the GIL) and every extra concurrent run slows the others and the event loop
# that serves WebSocket traffic. Rather than let that degrade silently, runs get a
# small dedicated pool and anything beyond it is told to try again shortly.
# Raise BACKTEST_MAX_CONCURRENT only if the host has cores to spare.
MAX_CONCURRENT_RUNS = max(1, int(os.environ.get("BACKTEST_MAX_CONCURRENT", "2")))
_EXECUTOR = ThreadPoolExecutor(max_workers=MAX_CONCURRENT_RUNS, thread_name_prefix="backtest")
_active_runs = 0


async def run_and_stream(
    websocket: WebSocket,
    req,
    user_id: Optional[str] = None,
) -> None:
    """Admission control around the real run: refuse politely when the server is full."""
    global _active_runs
    if _active_runs >= MAX_CONCURRENT_RUNS:
        await websocket.send_json({
            "type": "error",
            "message": (
                f"The server is running {MAX_CONCURRENT_RUNS} backtests already. "
                "Please try again in a few seconds."
            ),
        })
        return
    _active_runs += 1
    try:
        await _run_and_stream(websocket, req, user_id)
    finally:
        _active_runs -= 1


async def _run_and_stream(
    websocket: WebSocket,
    req,
    user_id: Optional[str] = None,
) -> None:
    """
    Run the backtest engine in a thread pool and stream all results live.

    Lifecycle:
        1. Create asyncio.Queue, threading.Event (disconnected flag), and paused_event.
        2. Define emit() — called from engine thread, bridges to the async queue.
           Cooperatively blocks/sleeps if paused_event is set.
        3. Launch engine via loop.run_in_executor() — non-blocking.
        4. Launch background task to listen for client WS actions (pause/resume/stop).
        5. Drain queue in a loop, forwarding each message to the WebSocket.
        6. When future is done AND queue is empty → send 'complete' or 'error'.
        7. On any disconnect/send error → set disconnected flag, exit cleanly.
    """
    queue: asyncio.Queue = asyncio.Queue()
    loop  = asyncio.get_running_loop()

    # threading.Events for thread-safe cross-loop signaling
    disconnected = threading.Event()
    paused_event = threading.Event()
    
    # Store equity curve data points
    equity_curve = []
    trades = []

    # ------------------------------------------------------------------
    # emit() — the engine's callback, called synchronously from thread pool
    # ------------------------------------------------------------------
    def emit(message: dict) -> None:
        """
        Bridge synchronous engine thread → async event loop queue.

        Fast-path: if client has disconnected, drop the message immediately.
        """
        if disconnected.is_set():
            return  # deliberate no-op: client gone, engine still running

        # Cooperative pausing check — block the thread if paused
        import time
        while paused_event.is_set() and not disconnected.is_set():
            time.sleep(0.05)

        if disconnected.is_set():
            return

        # Schedule queue.put() on the event loop from this thread
        asyncio.run_coroutine_threadsafe(queue.put(message), loop)

    # ------------------------------------------------------------------
    # Launch engine — non-blocking (runs in the dedicated, size-limited executor)
    # ------------------------------------------------------------------
    future = loop.run_in_executor(_EXECUTOR, _run_engine_in_thread, req, emit, disconnected)

    # ------------------------------------------------------------------
    # Background task to read incoming client control messages
    # ------------------------------------------------------------------
    async def read_client_messages():
        try:
            while not disconnected.is_set():
                data = await websocket.receive_json()
                action = data.get("action")
                if action == "pause":
                    paused_event.set()
                    # Broadcast status update
                    await websocket.send_json({"type": "status_update", "status": "paused"})
                elif action == "resume":
                    paused_event.clear()
                    # Broadcast status update
                    await websocket.send_json({"type": "status_update", "status": "running"})
                elif action == "stop":
                    disconnected.set()
                    paused_event.clear()  # break any pausing locks
                    break
        except Exception:
            pass

    reader_task = asyncio.create_task(read_client_messages())

    # ------------------------------------------------------------------
    # Stream loop — drain queue and forward to WebSocket
    # ------------------------------------------------------------------
    try:
        while True:
            try:
                # Wait up to 100ms for next message.
                message = await asyncio.wait_for(queue.get(), timeout=0.1)
                
                # Accumulate equity curve points if progress update
                if message.get("type") == "progress":
                    equity_curve.append({
                        "timestamp": message.get("timestamp"),
                        "equity": message.get("equity")
                    })
                elif message.get("type") == "trade":
                    trades.append({
                        "symbol": message.get("symbol"),
                        "side": message.get("side"),
                        "quantity": message.get("quantity"),
                        "fill_price": message.get("fill_price"),
                        "timestamp": message.get("timestamp")
                    })
                
                await websocket.send_json(message)

            except asyncio.TimeoutError:
                # No message arrived within timeout window.
                # Check if engine is finished AND queue is fully drained.
                if future.done() and queue.empty():
                    result = future.result()

                    if result["ok"]:
                        db_run_id = None
                        if user_id:
                            try:
                                from db.database import AsyncSessionLocal
                                from db.models import BacktestRun
                                async with AsyncSessionLocal() as db:
                                    metrics = result["metrics"]
                                    run = BacktestRun(
                                        user_id         = user_id,
                                        symbols         = req.symbols,
                                        strategy_type   = req.strategy.type,
                                        strategy_params = req.strategy.parameters or {},
                                        start_date      = req.start_date,
                                        end_date        = req.end_date,
                                        interval        = req.interval,
                                        initial_capital = req.initial_capital,
                                        position_sizing = req.position_sizing,
                                        risk_per_trade  = req.risk_per_trade,
                                        benchmark_symbol= req.benchmark_symbol,
                                        status          = "complete",
                                        equity_curve    = equity_curve,
                                        trades          = trades,
                                        total_return    = metrics.get("total_return"),
                                        price_return    = metrics.get("price_return"),
                                        cagr            = metrics.get("cagr"),
                                        sharpe_ratio    = metrics.get("sharpe_ratio"),
                                        max_drawdown    = metrics.get("max_drawdown"),
                                        volatility      = metrics.get("volatility"),
                                        win_rate        = metrics.get("win_rate"),
                                        total_trades    = metrics.get("total_trades"),
                                        final_value     = metrics.get("final_value"),
                                        dividend_income = metrics.get("total_dividend_income"),
                                        benchmark_return = metrics.get("benchmark_return"),
                                        alpha           = metrics.get("alpha"),
                                    )
                                    db.add(run)
                                    await db.commit()
                                    await db.refresh(run)
                                    db_run_id = str(run.id)
                            except Exception as e:
                                print(f"[manager] Warning: could not save run to DB: {e}")

                        await websocket.send_json({
                            "type":    "complete",
                            "metrics": result["metrics"],
                            "db_run_id": db_run_id,
                        })
                    else:
                        await websocket.send_json({
                            "type":    "error",
                            "message": result["error"],
                        })
                    break  # normal exit — both sides done

    except Exception as send_error:
        disconnected.set()
        paused_event.clear()

        try:
            await websocket.send_json({
                "type":    "error",
                "message": f"Connection error: {send_error}",
            })
        except Exception:
            pass  # client already disconnected — nothing to send

    finally:
        # Always set flags and cancel client WS reader on exit
        disconnected.set()
        paused_event.clear()
        try:
            reader_task.cancel()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Walk-forward optimizer
# ---------------------------------------------------------------------------
# An optimization is hundreds of backtests back to back, so it gets its own executor and its
# own admission counter: optimizer jobs can never use up the slots that normal backtests need.
MAX_CONCURRENT_OPTIMIZE = max(1, int(os.environ.get("OPTIMIZE_MAX_CONCURRENT", "1")))
_OPTIMIZE_EXECUTOR = ThreadPoolExecutor(max_workers=MAX_CONCURRENT_OPTIMIZE, thread_name_prefix="optimize")
_active_optimize = 0


def _iso(d) -> str:
    return d.isoformat() if hasattr(d, "isoformat") else str(d)


def _serialize_fold(f) -> dict:
    return {
        "fold":               f.fold,
        "train_start":        _iso(f.train_start),
        "train_end":          _iso(f.train_end),
        "test_start":         _iso(f.test_start),
        "test_end":           _iso(f.test_end),
        "best_parameters":    f.best_parameters,
        "train_objective":    f.train_objective,
        "test_objective":     f.test_objective,
        "train_return":       f.train_return,
        "test_return":        f.test_return,
        "test_trades":        f.test_trades,
        "combinations_tried": f.combinations_tried,
        "combinations_ran":   f.combinations_ran,
    }


def _serialize_walk_forward(result: WalkForwardResult, top_n: int) -> dict:
    """The `complete` payload (minus db_run_id). Everything in it is JSON-safe."""
    return {
        "summary": {
            "objective":              result.objective,
            "anchored":               result.anchored,
            "n_folds":                len(result.folds),
            "combos_per_fold":        result.combos_per_fold,
            "mean_train_objective":   result.mean_train_objective,
            "mean_test_objective":    result.mean_test_objective,
            "objective_degradation":  result.objective_degradation,
            "stitched_test_return":   result.stitched_test_return,
            "profitable_test_folds":  result.profitable_test_folds,
            # Every combination has an in-sample number, so the ranking uses it; mean_test is
            # filled in for the combinations that were chosen on some fold and then tested.
            "top_combinations":       result.top_combinations(top_n, key="mean_train"),
        },
        "folds":            [_serialize_fold(f) for f in result.folds],
        "warnings":         list(result.warnings),
        "unused_tail_days": result.unused_tail_days,
    }


def _build_optimize_base_config(req) -> BacktestConfig:
    """BacktestConfig for the whole date range; the grid values override its parameters."""
    return _build_engine_config(req)


def _run_optimize_in_thread(req, emit_fn, shutdown_event: threading.Event) -> dict:
    """
    Blocking walk-forward run — executes in the optimizer executor.

    Returns { "ok": True, "result": {...} } or { "ok": False, "error": "..." }.
    """
    try:
        base = _build_optimize_base_config(req)
        result = walk_forward(
            base,
            req.strategy.grid,
            data_dir       = config.DATA_DIR,
            train_days     = req.train_days,
            test_days      = req.test_days,
            objective      = req.objective,
            anchored       = req.anchored,
            embargo_days   = req.embargo_days,
            # quiet swaps sys.stdout for the whole process, which is not safe next to the
            # event loop and other threads. from_config runners print nothing anyway.
            quiet          = False,
            max_combos     = req.max_combos,
            on_progress    = lambda p: emit_fn({"type": "progress", **p}),
            on_fold        = lambda f: emit_fn({"type": "fold", **_serialize_fold(f)}),
            shutdown_event = shutdown_event,
        )
        return {"ok": True, "result": _serialize_walk_forward(result, req.top_n)}
    except WalkForwardCancelled:
        return {"ok": False, "error": "Optimization cancelled."}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


async def run_and_stream_optimize(
    websocket: WebSocket,
    req,
    user_id: Optional[str] = None,
) -> None:
    """Admission control around the optimizer run: refuse politely when it is busy."""
    global _active_optimize
    if _active_optimize >= MAX_CONCURRENT_OPTIMIZE:
        await websocket.send_json({
            "type": "error",
            "message": (
                f"The server is running {MAX_CONCURRENT_OPTIMIZE} optimization(s) already. "
                "Please try again in a minute."
            ),
        })
        return
    _active_optimize += 1
    try:
        await _run_and_stream_optimize(websocket, req, user_id)
    finally:
        _active_optimize -= 1


async def _save_optimization(req, user_id: str, payload: dict) -> Optional[str]:
    """Persist a finished optimization for a signed-in user. Returns the row id or None."""
    try:
        from db.database import AsyncSessionLocal
        from db.models import OptimizationRun
        async with AsyncSessionLocal() as db:
            run = OptimizationRun(
                user_id         = user_id,
                symbols         = req.symbols,
                strategy_type   = req.strategy.type,
                grid            = req.strategy.grid,
                strategy_params = req.strategy.parameters or {},
                start_date      = req.start_date,
                end_date        = req.end_date,
                interval        = req.interval,
                initial_capital = req.initial_capital,
                position_sizing = req.position_sizing,
                position_size   = req.position_size,
                risk_per_trade  = req.risk_per_trade,
                benchmark_symbol= req.benchmark_symbol,
                train_days      = req.train_days,
                test_days       = req.test_days,
                objective       = req.objective,
                anchored        = req.anchored,
                embargo_days    = req.embargo_days,
                max_combos      = req.max_combos,
                status          = "complete",
                summary         = payload["summary"],
                folds           = payload["folds"],
                warnings        = {"warnings": payload["warnings"],
                                   "unused_tail_days": payload["unused_tail_days"]},
            )
            db.add(run)
            await db.commit()
            await db.refresh(run)
            return str(run.id)
    except Exception as e:
        print(f"[manager] Warning: could not save optimization to DB: {e}")
        return None


async def _run_and_stream_optimize(
    websocket: WebSocket,
    req,
    user_id: Optional[str] = None,
) -> None:
    """
    Run the walk-forward optimizer in its executor and stream progress, fold and
    complete messages. Sets `cancel` (and so stops the run at the next combination)
    when the client sends {"action": "stop"}, disconnects, or a send fails.
    """
    queue: asyncio.Queue = asyncio.Queue()
    loop = asyncio.get_running_loop()
    cancel = threading.Event()

    def emit(message: dict) -> None:
        if cancel.is_set():
            return
        asyncio.run_coroutine_threadsafe(queue.put(message), loop)

    future = loop.run_in_executor(_OPTIMIZE_EXECUTOR, _run_optimize_in_thread, req, emit, cancel)

    async def read_client_messages():
        try:
            while not cancel.is_set():
                data = await websocket.receive_json()
                if isinstance(data, dict) and data.get("action") == "stop":
                    cancel.set()
                    break
        except Exception:
            cancel.set()        # the client went away

    reader_task = asyncio.create_task(read_client_messages())

    try:
        while True:
            try:
                message = await asyncio.wait_for(queue.get(), timeout=0.1)
                await websocket.send_json(message)
            except asyncio.TimeoutError:
                if future.done() and queue.empty():
                    result = future.result()
                    if result["ok"]:
                        db_run_id = await _save_optimization(req, user_id, result["result"]) if user_id else None
                        await websocket.send_json({"type": "complete", **result["result"], "db_run_id": db_run_id})
                    else:
                        await websocket.send_json({"type": "error", "message": result["error"]})
                    break
    except Exception as send_error:
        cancel.set()
        try:
            await websocket.send_json({"type": "error", "message": f"Connection error: {send_error}"})
        except Exception:
            pass
    finally:
        cancel.set()
        try:
            reader_task.cancel()
        except Exception:
            pass
