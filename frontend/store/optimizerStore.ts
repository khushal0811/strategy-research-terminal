import { create } from 'zustand'
import { DEFAULT_STRATEGY, STRATEGIES, defaultValues } from '@/constants/strategySchema'
import type { OptimizeFold, OptimizeSummary } from '@/types'

export type OptimizeStatus = 'idle' | 'validating' | 'running' | 'complete' | 'error'

export interface OptimizeProgress {
  phase: 'train' | 'test'
  fold: number
  totalFolds: number
  combo: number
  totalCombos: number
}

export interface OptimizeEstimate {
  folds: number
  combos: number
  estimatedRuns: number
}

/** Grid text for a strategy: each parameter starts at its default, a single fixed value. */
function defaultGridText(strategyType: string): Record<string, string> {
  const values = defaultValues(strategyType)
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)]))
}

interface OptimizerState {
  // Settings (dates, universe and sizing come from the terminal store, shared on purpose)
  strategyType: string
  gridText: Record<string, string>
  trainDays: number
  testDays: number
  anchored: boolean
  embargoDays: number
  objective: string
  topN: number
  maxCombos: number

  // Run state
  runId: string | null
  dbRunId: string | null
  status: OptimizeStatus
  errorMessage: string | null
  progress: OptimizeProgress | null
  estimate: OptimizeEstimate | null
  wsRef: WebSocket | null

  // Results
  folds: OptimizeFold[]
  summary: OptimizeSummary | null
  warnings: string[]
  unusedTailDays: number
  selectedFold: number | null

  setStrategyType: (t: string) => void
  setGridText: (name: string, text: string) => void
  setTrainDays: (n: number) => void
  setTestDays: (n: number) => void
  setAnchored: (b: boolean) => void
  setEmbargoDays: (n: number) => void
  setObjective: (o: string) => void
  setTopN: (n: number) => void
  setMaxCombos: (n: number) => void

  setRunId: (id: string | null) => void
  setDbRunId: (id: string | null) => void
  setStatus: (s: OptimizeStatus) => void
  setError: (msg: string) => void
  setProgress: (p: OptimizeProgress | null) => void
  setEstimate: (e: OptimizeEstimate | null) => void
  setWsRef: (ws: WebSocket | null) => void
  appendFold: (f: OptimizeFold) => void
  setResult: (r: { summary: OptimizeSummary; folds: OptimizeFold[]; warnings: string[]; unusedTailDays: number }) => void
  selectFold: (n: number | null) => void
  stopRun: () => void
  resetRun: () => void
  /** Show a saved optimization from Run History. */
  loadSaved: (run: any) => void
}

const emptyRun = {
  runId: null,
  dbRunId: null,
  status: 'idle' as OptimizeStatus,
  errorMessage: null,
  progress: null,
  estimate: null,
  wsRef: null,
  folds: [] as OptimizeFold[],
  summary: null,
  warnings: [] as string[],
  unusedTailDays: 0,
  selectedFold: null,
}

export const useOptimizerStore = create<OptimizerState>((set, get) => ({
  strategyType: DEFAULT_STRATEGY,
  gridText: defaultGridText(DEFAULT_STRATEGY),
  trainDays: 730,
  testDays: 182,
  anchored: false,
  embargoDays: 0,
  objective: 'sharpe_ratio',
  topN: 10,
  maxCombos: 200,
  ...emptyRun,

  setStrategyType: (t) => set({ strategyType: t, gridText: defaultGridText(t) }),
  setGridText: (name, text) => set((s) => ({ gridText: { ...s.gridText, [name]: text } })),
  setTrainDays: (n) => set({ trainDays: n }),
  setTestDays: (n) => set({ testDays: n }),
  setAnchored: (b) => set({ anchored: b }),
  setEmbargoDays: (n) => set({ embargoDays: n }),
  setObjective: (o) => set({ objective: o }),
  setTopN: (n) => set({ topN: n }),
  setMaxCombos: (n) => set({ maxCombos: n }),

  setRunId: (id) => set({ runId: id }),
  setDbRunId: (id) => set({ dbRunId: id }),
  setStatus: (s) => set({ status: s }),
  setError: (msg) => set({ status: 'error', errorMessage: msg }),
  setProgress: (p) => set({ progress: p }),
  setEstimate: (e) => set({ estimate: e }),
  setWsRef: (ws) => set({ wsRef: ws }),
  appendFold: (f) =>
    set((s) => ({ folds: s.folds.some((x) => x.fold === f.fold) ? s.folds : [...s.folds, f] })),
  setResult: (r) =>
    set({ summary: r.summary, folds: r.folds, warnings: r.warnings, unusedTailDays: r.unusedTailDays }),
  selectFold: (n) => set({ selectedFold: n }),

  stopRun: () => {
    const ws = get().wsRef
    if (ws) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ action: 'stop' }))
      try {
        ws.close()
      } catch {
        // already closed
      }
    }
    set({ ...emptyRun })
  },
  resetRun: () => set({ ...emptyRun }),

  loadSaved: (run) => {
    const strategyType: string = STRATEGIES[run.strategy_type] ? run.strategy_type : DEFAULT_STRATEGY
    const gridText = defaultGridText(strategyType)
    for (const [name, values] of Object.entries(run.grid ?? {})) {
      if (Array.isArray(values)) gridText[name] = values.join(', ')
    }
    set({
      ...emptyRun,
      strategyType,
      gridText,
      trainDays: run.train_days ?? 730,
      testDays: run.test_days ?? 182,
      anchored: !!run.anchored,
      embargoDays: run.embargo_days ?? 0,
      objective: run.objective ?? 'sharpe_ratio',
      maxCombos: run.max_combos ?? 200,
      status: 'complete',
      dbRunId: run.id ?? null,
      folds: run.folds ?? [],
      summary: run.summary ?? null,
      warnings: run.warnings ?? [],
      unusedTailDays: run.unused_tail_days ?? 0,
    })
  },
}))
