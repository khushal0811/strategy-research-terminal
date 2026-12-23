'use client'

import React from 'react'
import { toast } from 'sonner'
import { Info, RotateCcw } from 'lucide-react'

import { useOptimizerStore } from '@/store/optimizerStore'
import { useTerminalStore } from '@/store/terminalStore'
import { buildOptimizePayload, connectOptimize, launchOptimize } from '@/hooks/useOptimize'
import { useSessionBootstrap } from '@/hooks/useSession'

import AppHeader from '@/components/layout/AppHeader'
import UserMenu from '@/components/auth/UserMenu'
import AccountSettings from '@/components/settings/AccountSettings'
import RunHistory from '@/components/history/RunHistory'
import SystemOverlay from '@/components/sections/SystemOverlay'

import UniverseBox from '@/components/input/UniverseBox'
import DateRangePicker from '@/components/input/DateRangePicker'
import IntervalSelector from '@/components/input/IntervalSelector'
import SimulationParameters from '@/components/input/SimulationParameters'

import OptimizerConfig, { useOptimizerPlan } from '@/components/optimizer/OptimizerConfig'
import OptimizerRunButton from '@/components/optimizer/OptimizerRunButton'
import OptimizerNotices from '@/components/optimizer/OptimizerNotices'
import SummaryStrip from '@/components/optimizer/SummaryStrip'
import TrainTestChart from '@/components/optimizer/TrainTestChart'
import FoldTable from '@/components/optimizer/FoldTable'
import TopCombinations from '@/components/optimizer/TopCombinations'
import FoldDetail from '@/components/optimizer/FoldDetail'

export default function OptimizerPage() {
  const opt = useOptimizerStore()
  const plan = useOptimizerPlan()
  const [overlayOpen, setOverlayOpen] = React.useState(false)
  const [settingsOpen, setSettingsOpen] = React.useState(false)

  useSessionBootstrap()

  const handleRun = async () => {
    const shared = useTerminalStore.getState()
    const o = useOptimizerStore.getState()
    o.resetRun()
    o.setStatus('validating')

    try {
      const payload = buildOptimizePayload(shared, o)
      const launched = await launchOptimize(payload)
      o.setRunId(launched.run_id)
      o.setEstimate({ folds: launched.folds, combos: launched.combos, estimatedRuns: launched.estimated_runs })
      o.setStatus('running')
      toast.success(`Optimization started: ${launched.estimated_runs} backtests across ${launched.folds} folds.`)
      connectOptimize(launched.run_id)
    } catch (err: any) {
      console.error(err)
      useOptimizerStore.getState().setError(err.message || 'Failed to launch optimization')
      toast.error(err.message || 'Optimization failed to start.')
    }
  }

  const hasRun = opt.status !== 'idle' || opt.runId !== null

  return (
    <div className="terminal-theme flex flex-col h-screen overflow-hidden text-foreground selection:bg-primary selection:text-primary-foreground">
      <AppHeader
        subtitle="Walk-forward optimizer"
        actions={
          <>
            {hasRun && (
              <button
                onClick={() => {
                  opt.stopRun()
                  toast.success('Optimizer cleared. Ready for a new run!')
                }}
                className="flex items-center space-x-1.5 px-2.5 py-1 rounded border border-primary/20 bg-primary/5 hover:bg-primary/10 text-primary transition-all cursor-pointer text-[10px] font-mono font-bold uppercase tracking-wider h-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title="Reset the optimizer and clear the current run"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Clear Run</span>
              </button>
            )}
            <button
              onClick={() => setOverlayOpen(true)}
              aria-label="View the guide"
              title="Guide"
              className="flex items-center justify-center w-6 h-6 rounded-full border border-border bg-card text-muted-foreground hover:text-primary hover:border-primary/40 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Info className="h-3 w-3" />
            </button>
            <UserMenu onOpenSettings={() => setSettingsOpen(true)} />
          </>
        }
      />

      <div className="flex-1 w-full max-w-[1600px] mx-auto grid grid-cols-1 lg:grid-cols-[300px_1fr_320px] gap-6 p-4 lg:p-6 lg:overflow-hidden items-stretch">
        {/* Left: what to optimize */}
        <aside className="space-y-5 w-full lg:h-full lg:overflow-y-auto lg:pr-2 scrollbar-thin">
          <OptimizerConfig />
          <UniverseBox />

          <div className="border border-border bg-card/25 rounded p-4.5 space-y-4 select-none">
            <div className="space-y-0.5">
              <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
                SIMULATION PARAMETERS
              </h3>
              <p className="text-[10px] text-muted-foreground leading-normal font-sans">
                The date range is cut into the number of folds you choose, each a train window followed by a test window. A longer range gives longer windows. These settings are shared with the Terminal.
              </p>
            </div>
            <div className="h-px bg-border/40 w-full" />
            <DateRangePicker />
            <IntervalSelector />
            <SimulationParameters />
          </div>

          <OptimizerRunButton onRun={handleRun} canRun={plan.ok} />
        </aside>

        {/* Center: results */}
        <main className="space-y-6 w-full min-w-0 lg:h-full lg:overflow-y-auto lg:px-2 scrollbar-thin">
          <OptimizerNotices />
          {opt.status === 'idle' && (
            <div className="border border-border/60 rounded bg-card/25 p-6 text-xs text-muted-foreground leading-relaxed font-sans space-y-2">
              <p className="text-foreground font-semibold">How to read an optimization</p>
              <p>
                For each fold the optimizer tries every parameter combination on a train window, keeps the best one,
                then runs only that one on the test window right after it. The test window is data the choice never
                saw, so the test numbers are the honest ones.
              </p>
              <p>
                The gap between train and test is the overfitting. If the test bars sit far below the train bars, the
                parameters were tuned to noise. No AI is involved: the grid, the windows and the objective are yours.
              </p>
            </div>
          )}
          <SummaryStrip />
          <TrainTestChart />
          <FoldTable />
          <TopCombinations />
        </main>

        {/* Right: fold detail and run history */}
        <aside className="border border-border bg-card/25 rounded w-full lg:h-full flex flex-col overflow-hidden p-4 space-y-4">
          <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin">
            <FoldDetail />
          </div>
          <div className="h-px bg-border/40 w-full" />
          <RunHistory />
        </aside>
      </div>

      <SystemOverlay open={overlayOpen} onClose={() => setOverlayOpen(false)} />
      <AccountSettings isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}
