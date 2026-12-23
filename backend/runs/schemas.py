from pydantic import BaseModel, ConfigDict
from typing import List, Optional, Any
from datetime import date, datetime
import uuid

class RunListItem(BaseModel):
    """
    One row of Run History. `kind` says which table it came from:
    "backtest" or "optimize" (a walk-forward optimization).

    For an optimization, total_return is the stitched out-of-sample return and the
    backtest-only fields (sharpe_ratio, max_drawdown, final_value) are null; the
    optimizer's own numbers are objective, mean_test_objective and objective_degradation.
    """
    id: uuid.UUID
    kind: str = "backtest"
    created_at: datetime
    symbols: List[str]
    strategy_type: str
    start_date: date
    end_date: date
    interval: str
    initial_capital: float
    total_return: Optional[float]
    sharpe_ratio: Optional[float]
    max_drawdown: Optional[float]
    total_trades: Optional[int]
    final_value: Optional[float]
    status: str
    objective: Optional[str] = None
    mean_test_objective: Optional[float] = None
    objective_degradation: Optional[float] = None

    model_config = ConfigDict(from_attributes=True)

class RunDetail(RunListItem):
    strategy_params: dict
    position_sizing: str
    risk_per_trade: Optional[float]
    benchmark_symbol: Optional[str]
    price_return: Optional[float] = None
    cagr: Optional[float] = None
    volatility: Optional[float] = None
    win_rate: Optional[float] = None
    dividend_income: Optional[float] = None
    benchmark_return: Optional[float] = None
    alpha: Optional[float] = None
    equity_curve: Optional[Any] = None
    ai_report: Optional[str] = None
    trades: Optional[Any] = None

    # Optimization runs only (null for a backtest)
    position_size: Optional[float] = None
    grid: Optional[dict] = None
    train_days: Optional[int] = None
    fold_count: Optional[int] = None
    train_test_ratio: Optional[float] = None
    test_days: Optional[int] = None
    anchored: Optional[bool] = None
    embargo_days: Optional[int] = None
    max_combos: Optional[int] = None
    summary: Optional[dict] = None
    folds: Optional[List[Any]] = None
    warnings: Optional[List[str]] = None
    unused_tail_days: Optional[int] = None
