from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List
from db.database import get_db
from db.models import User, BacktestRun, OptimizationRun
from runs.schemas import RunListItem, RunDetail
from auth.utils import get_current_user
import uuid

router = APIRouter(prefix="/runs", tags=["runs"])


def _optimize_list_item(row: OptimizationRun) -> RunListItem:
    """Map an optimization row onto the shared history row shape."""
    s = row.summary or {}
    folds = row.folds or []
    return RunListItem(
        id=row.id, kind="optimize", created_at=row.created_at, symbols=row.symbols,
        strategy_type=row.strategy_type, start_date=row.start_date, end_date=row.end_date,
        interval=row.interval, initial_capital=row.initial_capital,
        total_return=s.get("stitched_test_return"), sharpe_ratio=None, max_drawdown=None,
        total_trades=sum(f.get("test_trades", 0) for f in folds), final_value=None,
        status=row.status or "complete", objective=row.objective,
        mean_test_objective=s.get("mean_test_objective"),
        objective_degradation=s.get("objective_degradation"),
    )


def _optimize_detail(row: OptimizationRun) -> RunDetail:
    item = _optimize_list_item(row)
    extra = row.warnings or {}
    return RunDetail(
        **item.model_dump(),
        strategy_params=row.strategy_params or {}, position_sizing=row.position_sizing,
        risk_per_trade=row.risk_per_trade, benchmark_symbol=row.benchmark_symbol,
        position_size=row.position_size, grid=row.grid, train_days=row.train_days,
        test_days=row.test_days,
        fold_count=row.fold_count, train_test_ratio=row.train_test_ratio, anchored=row.anchored, embargo_days=row.embargo_days,
        max_combos=row.max_combos, summary=row.summary, folds=row.folds,
        warnings=extra.get("warnings", []), unused_tail_days=extra.get("unused_tail_days", 0),
    )


@router.get("/", response_model=List[RunListItem])
async def list_runs(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    limit: int = 50,
    offset: int = 0,
):
    """Backtests and optimizations on one list, newest first."""
    # Each table is asked for its newest offset+limit rows, so the merged page is exact.
    take = limit + offset
    backtests = (await db.execute(
        select(BacktestRun)
        .where(BacktestRun.user_id == current_user.id)
        .order_by(BacktestRun.created_at.desc())
        .limit(take)
    )).scalars().all()
    optimizations = (await db.execute(
        select(OptimizationRun)
        .where(OptimizationRun.user_id == current_user.id)
        .order_by(OptimizationRun.created_at.desc())
        .limit(take)
    )).scalars().all()

    items = [RunListItem.model_validate(r) for r in backtests]
    items += [_optimize_list_item(r) for r in optimizations]
    items.sort(key=lambda i: i.created_at, reverse=True)
    return items[offset:offset + limit]


@router.get("/{run_id}", response_model=RunDetail)
async def get_run(
    run_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(BacktestRun).where(
            BacktestRun.id == run_id,
            BacktestRun.user_id == current_user.id,
        )
    )
    run = result.scalar_one_or_none()
    if run:
        return run
    result = await db.execute(
        select(OptimizationRun).where(
            OptimizationRun.id == run_id,
            OptimizationRun.user_id == current_user.id,
        )
    )
    opt = result.scalar_one_or_none()
    if not opt:
        raise HTTPException(404, "Run not found")
    return _optimize_detail(opt)


@router.delete("/{run_id}", status_code=204)
async def delete_run(
    run_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(BacktestRun).where(
            BacktestRun.id == run_id,
            BacktestRun.user_id == current_user.id,
        )
    )
    run = result.scalar_one_or_none()
    if not run:
        result = await db.execute(
            select(OptimizationRun).where(
                OptimizationRun.id == run_id,
                OptimizationRun.user_id == current_user.id,
            )
        )
        run = result.scalar_one_or_none()
    if not run:
        raise HTTPException(404, "Run not found")
    await db.delete(run)
    await db.commit()


@router.patch("/{run_id}/report", response_model=RunDetail)
async def save_report(
    run_id: uuid.UUID,
    body: dict,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Save the AI-generated report to a completed run."""
    result = await db.execute(
        select(BacktestRun).where(
            BacktestRun.id == run_id,
            BacktestRun.user_id == current_user.id,
        )
    )
    run = result.scalar_one_or_none()
    if not run:
        raise HTTPException(404, "Run not found")
    run.ai_report = body.get("report", "")
    db.add(run)
    await db.commit()
    await db.refresh(run)
    return run
