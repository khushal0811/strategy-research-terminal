"""
optimize/schemas.py — Request and response models for the walk-forward optimizer.

The request is a backtest request plus a parameter grid and the walk-forward window
settings, so it inherits every field and validator of BacktestRequestSchema (dates,
sizing rules, intervals, costs). Grid contents are checked against the per-strategy
rules in optimize/params.py by validate_optimize_request().
"""

from datetime import date
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, field_validator

from api.schemas import BacktestRequestSchema, VALID_STRATEGY_TYPES


class OptimizeStrategySchema(BaseModel):
    """Which strategy to tune and the values to try for each parameter."""
    type: str = Field(..., description="Strategy type key from STRATEGY_REGISTRY.")
    grid: Dict[str, List[Any]] = Field(
        default_factory=dict,
        description="Parameter name -> values to try, e.g. {'period': [7, 14, 21]}.",
    )
    parameters: Dict[str, Any] = Field(
        default_factory=dict,
        description="Parameters held fixed for every combination (a grid entry overrides these).",
    )

    @field_validator("type")
    @classmethod
    def type_must_be_known(cls, v: str) -> str:
        if v not in VALID_STRATEGY_TYPES:
            raise ValueError(
                f"Unknown strategy type '{v}'. Valid types: {sorted(VALID_STRATEGY_TYPES)}"
            )
        return v


class OptimizeRequestSchema(BacktestRequestSchema):
    """POST /api/optimize/run body."""
    strategy: OptimizeStrategySchema  # type: ignore[assignment]

    fold_count: Optional[int] = Field(
        default=None, ge=1, le=30,
        description="Number of folds. With train_test_ratio, the server derives train_days and test_days from the range.",
    )
    train_test_ratio: Optional[float] = Field(
        default=None, gt=0, le=20,
        description="Train days for every test day. Used with fold_count.",
    )
    train_days: int = Field(default=730, ge=1, le=5000, description="Calendar days in each train window. Ignored when fold_count and train_test_ratio are given.")
    test_days: int = Field(default=182, ge=1, le=5000, description="Calendar days in each test window.")
    objective: str = Field(default="sharpe_ratio", description="MetricsResult field to maximise.")
    anchored: bool = Field(default=False, description="Grow the train window from the start instead of sliding it.")
    embargo_days: int = Field(default=0, ge=0, le=365, description="Calendar days left empty between train and test.")
    top_n: int = Field(default=10, ge=1, le=100, description="How many parameter combinations to report.")
    max_combos: int = Field(default=200, ge=1, le=500, description="Refuse grids with more combinations than this.")


class OptimizeRunResponse(BaseModel):
    """Response from POST /api/optimize/run."""
    run_id: str
    status: str = "queued"
    folds: int = Field(..., description="Number of train/test folds the date range yields.")
    combos: int = Field(..., description="Parameter combinations in the grid.")
    estimated_runs: int = Field(..., description="Backtests the optimizer will run: combos * folds + folds.")
    fetched_symbols: List[str] = Field(default_factory=list)


class FoldSchema(BaseModel):
    fold: int
    train_start: date
    train_end: date
    test_start: date
    test_end: date
    best_parameters: Dict[str, Any]
    train_objective: Optional[float]
    test_objective: Optional[float]
    train_return: float
    test_return: float
    test_trades: int
    combinations_tried: int
    combinations_ran: int


class OptimizeResultSchema(BaseModel):
    """Shape of the `complete` WebSocket message and of a stored optimization run."""
    summary: Dict[str, Any]
    folds: List[FoldSchema]
    warnings: List[str] = Field(default_factory=list)
    unused_tail_days: int = 0
