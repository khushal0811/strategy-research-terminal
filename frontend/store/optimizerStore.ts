import { create } from 'zustand'
import { DEFAULT_STRATEGY, STRATEGIES, suggestedGridText } from '@/constants/strategySchema'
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

/** Recover the train share from a saved run's window lengths, so a rerun reproduces its windows. */
function trainShareOf(run: any): number {
  const folds = run.summary?.n_folds ?? run.folds?.length ?? 0
  const train = Number(run.train_days)
  const test = Number(run.test_days)
  if (!folds || !train || !test) return 0.5
  return Math.min(0.95, Math.max(0.05, Math.round((1 - (folds * test) / (train + folds * test + (run.embargo_days ?? 0))) * 100) / 100))
}

interface OptimizerState {
  // Settings (dates, universe and sizing come from the terminal store, shared on purpose)
  strategyType: string
  gridText: Record<string, string>
  /** How many train/test folds to cut the date range into. Window lengths follow from it. */
  foldCount: number
  /** Share of the range that is not test data (advanced). */
  trainShare: number
  anchored: boolean
  embargoDays: number
  objective: string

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
  setFoldCount: (n: number) => void
  setTrainShare: (n: number) => void
  setAnchored: (b: boolean) => void
  setEmbargoDays: (n: number) => void
  setObjective: (o: string) => void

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
  gridText: suggestedGridText(DEFAULT_STRATEGY),
  foldCount: 5,
  trainShare: 0.5,
  anchored: false,
  embargoDays: 0,
  objective: 'sharpe_ratio',
  ...emptyRun,

  setStrategyType: (t) => set({ strategyType: t, gridText: suggestedGridText(t) }),
  setGridText: (name, text) => set((s) => ({ gridText: { ...s.gridText, [name]: text } })),
  setFoldCount: (n) => set({ foldCount: n }),
  setTrainShare: (n) => set({ trainShare: n }),
  setAnchored: (b) => set({ anchored: b }),
  setEmbargoDays: (n) => set({ embargoDays: n }),
  setObjective: (o) => set({ objective: o }),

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
    const gridText = suggestedGridText(strategyType)
    for (const [name, values] of Object.entries(run.grid ?? {})) {
      if (Array.isArray(values)) gridText[name] = values.join(', ')
    }
    set({
      ...emptyRun,
      strategyType,
      gridText,
      foldCount: run.summary?.n_folds ?? run.folds?.length ?? 5,
      trainShare: trainShareOf(run),
      anchored: !!run.anchored,
      embargoDays: run.embargo_days ?? 0,
      objective: run.objective ?? 'sharpe_ratio',
      status: 'complete',
      dbRunId: run.id ?? null,
      folds: run.folds ?? [],
      summary: run.summary ?? null,
      warnings: run.warnings ?? [],
      unusedTailDays: run.unused_tail_days ?? 0,
    })
  },
}))
