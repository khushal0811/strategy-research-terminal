"""
optimize/router.py — POST /api/optimize/run

Mirrors POST /api/backtest/run (api/routes.py): validate, fetch missing data, register the
request under a run_id. The work itself starts when the client opens
WS /ws/optimize/{run_id} (see main.py and websocket/manager.py).
"""

import itertools
import math
import os
import uuid
from typing import Dict, List, Optional, Tuple

from fastapi import APIRouter, Header, HTTPException

import config  # noqa: F401 — triggers sys.path setup before any engine/pipeline imports

from engine.metrics import MetricsResult
from engine.strategy import STRATEGY_REGISTRY
from engine.walkforward import make_folds

from optimize.windows import windows_for_folds
from optimize.params import PARAM_SPECS, check_value, cross_field_error, normalise_value
from optimize.schemas import OptimizeRequestSchema, OptimizeRunResponse

router = APIRouter()

# Registry of requests waiting for their WebSocket, consumed once (like the backtest one).
_optimize_registry: Dict[str, OptimizeRequestSchema] = {}

# Upper bound on backtests one request may cost, whatever the grid and fold counts.
MAX_ESTIMATED_RUNS = int(os.environ.get("OPTIMIZE_MAX_RUNS", "3000"))

# Metrics that are not a single comparable number.
_NON_OBJECTIVES = {"skipped_symbols"}
VALID_OBJECTIVES = sorted(set(MetricsResult.__dataclass_fields__) - _NON_OBJECTIVES)


def validate_optimize_request(req: OptimizeRequestSchema) -> Tuple[List[str], int, int]:
    """
    Business-rule checks for an optimize request. Never raises.

    Returns (errors, combos, folds). `combos` and `folds` are only meaningful when
    errors is empty.
    """
    from validation.config_validator import validate_backtest_request

    errors: List[str] = list(validate_backtest_request(req))

    # When the request carries a fold count and ratio, the server derives the windows itself,
    # so a stale or mistaken train_days/test_days from the client cannot change what runs.
    if req.fold_count is not None and req.train_test_ratio is not None:
        derived = windows_for_folds(req.start_date, req.end_date, req.fold_count,
                                    req.train_test_ratio, req.embargo_days)
        if derived is None:
            errors.append(
                f"The range {req.start_date} to {req.end_date} is too short for {req.fold_count} folds "
                f"at {req.train_test_ratio} train days per test day."
            )
        else:
            req.train_days, req.test_days = derived
    stype = req.strategy.type
    if stype not in STRATEGY_REGISTRY or stype not in PARAM_SPECS:
        return errors, 0, 0          # already reported above

    if req.objective not in VALID_OBJECTIVES:
        errors.append(f"Unknown objective '{req.objective}'. Valid objectives: {VALID_OBJECTIVES}.")

    # Fixed parameters and grid values, one by one.
    fixed = {}
    for name, value in req.strategy.parameters.items():
        problem = check_value(stype, name, value)
        if problem:
            errors.append(problem)
        else:
            fixed[name] = normalise_value(stype, name, value)

    grid: Dict[str, list] = {}
    for name, values in req.strategy.grid.items():
        if not values:
            errors.append(f"Grid for '{name}' is empty.")
            continue
        clean = []
        for value in values:
            problem = check_value(stype, name, value)
            if problem:
                errors.append(f"Grid: {problem}")
            else:
                clean.append(normalise_value(stype, name, value))
        if len(set(map(repr, clean))) != len(clean):
            errors.append(f"Grid for '{name}' has duplicate values.")
        grid[name] = clean

    combos = math.prod(len(v) for v in grid.values()) if grid else 1
    if combos > req.max_combos:
        errors.append(
            f"The grid has {combos} combinations, over the limit of {req.max_combos}. "
            "Shrink the grid or raise max_combos."
        )

    # Cross-field rules (short < long and so on). Reported once, with an example.
    if not errors:
        names = list(grid)
        bad, example = 0, None
        for values in itertools.product(*(grid[n] for n in names)):
            problem = cross_field_error(stype, {**fixed, **dict(zip(names, values))})
            if problem:
                bad += 1
                example = example or problem
        if bad:
            errors.append(
                f"{bad} of {combos} parameter combinations are invalid, for example: {example} "
                "Adjust the grid so every combination is valid."
            )

    errors = list(dict.fromkeys(errors))      # the same bad value can be reported once per grid entry

    folds = len(make_folds(req.start_date, req.end_date, req.train_days, req.test_days,
                           req.anchored, req.embargo_days))
    if folds == 0:
        errors.append(
            f"The range {req.start_date} to {req.end_date} is too short for one fold of "
            f"{req.train_days} train days + {req.embargo_days} embargo days + {req.test_days} test days."
        )
    elif not errors and combos * folds + folds > MAX_ESTIMATED_RUNS:
        errors.append(
            f"This would run {combos * folds + folds} backtests, over the limit of "
            f"{MAX_ESTIMATED_RUNS}. Shrink the grid or use fewer folds."
        )
    return errors, combos, folds


@router.post(
    "/optimize/run",
    response_model=OptimizeRunResponse,
    status_code=202,
    summary="Launch a walk-forward optimization",
    tags=["optimize"],
)
async def launch_optimize(
    req: OptimizeRequestSchema,
    authorization: Optional[str] = Header(None),
) -> OptimizeRunResponse:
    """
    Validate, fetch missing data, and register a walk-forward optimization. Returns a run_id.

    The computation starts when the client connects to WS /ws/optimize/{run_id}.

    Raises:
        422: Schema validation failure, a bad grid, or a data fetch failure.
    """
    from pipeline.fetcher import ensure_symbols_available

    # Resolve user cost settings if a token is provided (same rule as a backtest).
    user = None
    if authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ")[1]
        try:
            from auth.utils import get_current_user_from_token
            from db.database import AsyncSessionLocal
            async with AsyncSessionLocal() as db:
                user = await get_current_user_from_token(token, db)
        except Exception:
            pass

    if user:
        if req.commission_model == "flat" and req.commission_value == 0.0:
            req.commission_model = user.commission_model
            req.commission_value = user.commission_value
        if req.slippage_bps == 0.0:
            req.slippage_bps = user.slippage_bps

    errors, combos, folds = validate_optimize_request(req)
    if errors:
        raise HTTPException(status_code=422, detail={"valid": False, "errors": errors})

    try:
        symbols_to_fetch = list(req.symbols)
        if req.benchmark_symbol and req.benchmark_symbol not in symbols_to_fetch:
            symbols_to_fetch.append(req.benchmark_symbol)
        newly_fetched = ensure_symbols_available(
            symbols           = symbols_to_fetch,
            start_date        = req.start_date,
            end_date          = req.end_date,
            interval          = req.interval,
            data_dir          = config.DATA_DIR,
            include_dividends = req.include_dividends,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={"valid": False, "errors": [str(exc)]})

    run_id = str(uuid.uuid4())
    _optimize_registry[run_id] = req
    return OptimizeRunResponse(
        run_id=run_id, status="queued", folds=folds, combos=combos,
        estimated_runs=combos * folds + folds, fetched_symbols=newly_fetched,
    )


def get_optimize_config(run_id: str) -> OptimizeRequestSchema:
    """Retrieve and consume a registered optimize request. 404 if unknown or already used."""
    if run_id not in _optimize_registry:
        raise HTTPException(
            status_code=404,
            detail=f"Run '{run_id}' not found. POST /api/optimize/run first.",
        )
    return _optimize_registry.pop(run_id)
