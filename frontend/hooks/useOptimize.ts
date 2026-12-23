import type { OptimizeRunResponse, OptimizeWsMessage } from '@/types'
import { useAuthStore } from '@/store/authStore'
import { useOptimizerStore } from '@/store/optimizerStore'
import { readApiError } from '@/lib/api'
import type { ParamValue } from '@/constants/strategySchema'
import { summariseGrid, windowsForFolds } from '@/lib/walkForward'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000'
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://127.0.0.1:8000'

export interface OptimizePayload {
  symbols: string[]
  strategy: { type: string; grid: Record<string, ParamValue[]> }
  start_date: string
  end_date: string
  interval: string
  initial_capital: number
  position_sizing: string
  position_size: number
  risk_per_trade: number
  stop_fraction: number
  benchmark_symbol: string | null
  include_dividends: boolean
  /** The inputs the windows come from. The server derives train and test days from them. */
  fold_count: number
  train_test_ratio: number
  train_days: number
  test_days: number
  objective: string
  anchored: boolean
  embargo_days: number
  top_n: number
  max_combos: number
}

/** Settings the optimizer shares with the terminal: universe, dates, capital, sizing. */
interface SharedInputs {
  symbols: { symbol: string; status: 'loading' | 'ok' | 'partial' | 'error' }[]
  startDate: string
  endDate: string
  interval: string
  capital: number
  riskPerTrade: number
  positionSizing: string
  positionSize: number
  stopFraction: number
  benchmarkSymbol: string
  includeDividends: boolean
}

interface OptimizerInputs {
  strategyType: string
  gridText: Record<string, string>
  foldCount: number
  trainRatio: number
  anchored: boolean
  embargoDays: number
  objective: string
}

// Fixed server-side limits the UI no longer exposes.
const TOP_N = 10
const MAX_COMBOS = 200

/**
 * Build POST /api/optimize/run from the terminal's shared inputs and the optimizer's own.
 * The user picks a number of folds; the train and test lengths are derived from it so the
 * windows tile the date range with no unused tail.
 */
export function buildOptimizePayload(shared: SharedInputs, opt: OptimizerInputs): OptimizePayload {
  const { grids } = summariseGrid(opt.strategyType, opt.gridText)
  const windows = windowsForFolds(shared.startDate, shared.endDate, opt.foldCount, opt.trainRatio, opt.embargoDays)
  if (!windows) throw new Error('The date range is too short for that many folds.')
  return {
    symbols: shared.symbols
      .filter((s) => s.status === 'ok' || s.status === 'partial')
      .map((s) => s.symbol.toUpperCase()),
    strategy: { type: opt.strategyType, grid: grids },
    start_date: shared.startDate,
    end_date: shared.endDate,
    interval: shared.interval,
    initial_capital: shared.capital,
    position_sizing: shared.positionSizing,
    position_size: shared.positionSize,
    risk_per_trade: shared.riskPerTrade,
    stop_fraction: shared.stopFraction,
    benchmark_symbol: shared.benchmarkSymbol || null,
    include_dividends: shared.includeDividends,
    fold_count: opt.foldCount,
    train_test_ratio: opt.trainRatio,
    train_days: windows.trainDays,
    test_days: windows.testDays,
    objective: opt.objective,
    anchored: opt.anchored,
    embargo_days: opt.embargoDays,
    top_n: TOP_N,
    max_combos: MAX_COMBOS,
  }
}

/** POST /api/optimize/run. Returns the run id and the size of the job. */
export async function launchOptimize(payload: OptimizePayload): Promise<OptimizeRunResponse> {
  const token = useAuthStore.getState().accessToken
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(`${API_URL}/api/optimize/run`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(await readApiError(res, 'Failed to launch optimization'))
  return res.json()
}

/**
 * Connect to WS /ws/optimize/{runId} and map its messages onto the optimizer store.
 * The token goes in the first message, not the URL, as on the backtest socket.
 */
export function connectOptimize(runId: string): WebSocket {
  const store = useOptimizerStore.getState()
  const token = useAuthStore.getState().accessToken
  const ws = new WebSocket(`${WS_URL}/ws/optimize/${runId}`)
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'auth', token: token ?? null }))
  }
  store.setWsRef(ws)

  ws.onmessage = (event) => {
    const s = useOptimizerStore.getState()
    try {
      const msg = JSON.parse(event.data) as OptimizeWsMessage
      if (msg.type === 'progress') {
        s.setProgress({
          phase: msg.phase,
          fold: msg.fold,
          totalFolds: msg.total_folds,
          combo: msg.combo,
          totalCombos: msg.total_combos,
        })
      } else if (msg.type === 'fold') {
        const { type: _t, ...fold } = msg
        s.appendFold(fold)
      } else if (msg.type === 'complete') {
        s.setResult({
          summary: msg.summary,
          folds: msg.folds,
          warnings: msg.warnings ?? [],
          unusedTailDays: msg.unused_tail_days ?? 0,
        })
        if (msg.db_run_id) s.setDbRunId(msg.db_run_id)
        s.setProgress(null)
        s.setStatus('complete')
        ws.close()
      } else if (msg.type === 'error') {
        s.setError(msg.message)
        ws.close()
      }
    } catch (err) {
      console.error('Failed to parse optimizer WebSocket message:', err)
      s.setError('Invalid data received from WebSocket.')
      ws.close()
    }
  }

  ws.onerror = () => {
    useOptimizerStore.getState().setError('WebSocket connection error.')
  }

  ws.onclose = () => {
    const s = useOptimizerStore.getState()
    s.setWsRef(null)
    if (s.status === 'running') s.setError('Connection closed unexpectedly.')
  }

  return ws
}
