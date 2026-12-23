import type { BacktestPayload } from '@/hooks/useBacktest'
import type { RunContext } from '@/store/terminalStore'

/** The context of a run that is about to start, taken from the request that launches it. */
export function runContextFromPayload(p: BacktestPayload): RunContext {
  return {
    strategyType: p.strategy.type,
    strategyParameters: p.strategy.parameters as Record<string, number | string>,
    symbols: p.symbols,
    startDate: p.start_date,
    endDate: p.end_date,
    interval: p.interval,
    positionSizing: p.position_sizing,
    positionSize: p.position_size,
    riskPerTrade: p.risk_per_trade,
    benchmarkSymbol: p.benchmark_symbol ?? null,
    includeDividends: p.include_dividends ?? true,
  }
}

/** The context of a saved run, from GET /api/runs/{id}. */
export function runContextFromSavedRun(run: any): RunContext {
  return {
    strategyType: run.strategy_type,
    strategyParameters: run.strategy_params ?? {},
    symbols: run.symbols ?? [],
    startDate: run.start_date,
    endDate: run.end_date,
    interval: run.interval,
    positionSizing: run.position_sizing,
    positionSize: run.position_size ?? 0,
    riskPerTrade: run.risk_per_trade ?? 0,
    benchmarkSymbol: run.benchmark_symbol ?? null,
    includeDividends: true,
  }
}
