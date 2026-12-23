// Shared TypeScript types for the Strategy Research Terminal frontend
// Most types are co-located with the Zustand store (store/terminalStore.ts)
// This file holds API response shapes and utility types.

export interface SymbolInfoResponse {
  symbol: string
  exists: boolean
  fetchable: boolean
  start: string | null
  end: string | null
  row_count: number
  has_dividends: boolean
  dividend_start: string | null
  dividend_end: string | null
}

export interface BacktestRunResponse {
  run_id: string
  status: string
}

// WebSocket message union type
export type WsMessage =
  | { type: 'progress'; bar: number; total: number; percent: number; equity: number; timestamp: string }
  | { type: 'trade'; symbol: string; side: 'BUY' | 'SELL'; quantity: number; fill_price: number; timestamp: string }
  | { type: 'dividend'; symbol: string; dividend_per_share: number; timestamp: string }
  | { type: 'complete'; metrics: import('../store/terminalStore').BacktestMetrics; db_run_id?: string | null }
  | { type: 'error'; message: string }
  | { type: 'status_update'; status: 'paused' | 'running' }

// ---------------------------------------------------------------------------
// Walk-forward optimizer
// ---------------------------------------------------------------------------

export type ParamRecord = Record<string, number | string>

export interface OptimizeFold {
  fold: number
  train_start: string
  train_end: string
  test_start: string
  test_end: string
  best_parameters: ParamRecord
  train_objective: number | null
  test_objective: number | null
  train_return: number
  test_return: number
  test_trades: number
  combinations_tried?: number
  combinations_ran?: number
}

export interface TopCombination {
  parameters: ParamRecord
  /** Mean in-sample objective over every fold. */
  mean_train: number | null
  /** Mean out-of-sample objective, over the folds where this combination was chosen. */
  mean_test: number | null
  folds_chosen: number
}

export interface OptimizeSummary {
  objective: string
  anchored: boolean
  n_folds: number
  combos_per_fold: number
  mean_train_objective: number | null
  mean_test_objective: number | null
  objective_degradation: number | null
  stitched_test_return: number
  profitable_test_folds: number
  top_combinations: TopCombination[]
}

export interface OptimizeRunResponse {
  run_id: string
  status: string
  folds: number
  combos: number
  estimated_runs: number
  fetched_symbols: string[]
}

// WS /ws/optimize/{run_id}. Kept apart from WsMessage because `progress` and `complete`
// carry different fields on the two sockets.
export type OptimizeWsMessage =
  | { type: 'progress'; phase: 'train' | 'test'; fold: number; total_folds: number; combo: number; total_combos: number }
  | ({ type: 'fold' } & OptimizeFold)
  | {
      type: 'complete'
      summary: OptimizeSummary
      folds: OptimizeFold[]
      warnings: string[]
      unused_tail_days: number
      db_run_id?: string | null
    }
  | { type: 'error'; message: string }
