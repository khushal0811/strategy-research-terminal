import { SymbolInfoResponse } from '@/types'
import { useAuthStore } from '@/store/authStore'
import { readApiError } from '@/lib/api'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000'

export interface BacktestPayload {
  symbols: string[]
  strategy: {
    type: string
    parameters: Record<string, any>
  }
  start_date: string
  end_date: string
  interval: string
  initial_capital: number
  position_sizing: string
  position_size: number
  risk_per_trade: number
  stop_fraction?: number
  benchmark_symbol?: string | null
  include_dividends?: boolean
}

/**
 * Builds the BacktestRequestSchema payload from the Zustand store state.
 * The strategy is always one of the built-in types with typed parameters.
 */
export function buildBacktestPayload(storeState: {
  symbols: { symbol: string; status: 'loading' | 'ok' | 'partial' | 'error' }[]
  strategyType: string
  strategyParameters: Record<string, number | string>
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
}): BacktestPayload {
  const symbols = storeState.symbols
    .filter((s) => s.status === 'ok' || s.status === 'partial')
    .map((s) => s.symbol.toUpperCase())

  return {
    symbols,
    strategy: {
      type: storeState.strategyType,
      parameters: { ...storeState.strategyParameters },
    },
    start_date: storeState.startDate,
    end_date: storeState.endDate,
    interval: storeState.interval,
    initial_capital: storeState.capital,
    position_sizing: storeState.positionSizing,
    position_size: storeState.positionSize,
    risk_per_trade: storeState.riskPerTrade,
    stop_fraction: storeState.stopFraction,
    benchmark_symbol: storeState.benchmarkSymbol || null,
    include_dividends: storeState.includeDividends,
  }
}

/**
 * Sends a POST /api/backtest/run request to the backend.
 * Returns the run_id on success, or throws an error with backend validation details.
 */
export async function launchBacktest(payload: BacktestPayload): Promise<string> {
  const token = useAuthStore.getState().accessToken
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const res = await fetch(`${API_URL}/api/backtest/run`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })

  if (!res.ok) throw new Error(await readApiError(res, 'Failed to launch backtest'))

  const data = await res.json()
  return data.run_id
}

/**
 * Fetches symbol information from the backend.
 */
export async function getSymbolInfo(symbol: string): Promise<SymbolInfoResponse> {
  const res = await fetch(`${API_URL}/api/data/info/${symbol.toUpperCase()}`)
  if (!res.ok) {
    throw new Error(`Failed to fetch symbol info for ${symbol}`)
  }
  return res.json()
}
