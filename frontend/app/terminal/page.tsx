'use client'

import React from 'react'
import { useTerminalStore } from '@/store/terminalStore'
import { buildBacktestPayload, launchBacktest } from '@/hooks/useBacktest'
import { runContextFromPayload } from '@/lib/runContext'
import { connectBacktest } from '@/hooks/useWebSocket'
import { toast } from 'sonner'

// Components
import StrategyBox from '@/components/input/StrategyBox'
import UniverseBox from '@/components/input/UniverseBox'
import DateRangePicker from '@/components/input/DateRangePicker'
import IntervalSelector from '@/components/input/IntervalSelector'
import SimulationParameters from '@/components/input/SimulationParameters'
import RunButton from '@/components/input/RunButton'

import EquityCurve from '@/components/charts/EquityCurve'
import DrawdownChart from '@/components/charts/DrawdownChart'
import RollingSharpeChart from '@/components/charts/RollingSharpeChart'
import MetricsPanel from '@/components/analytics/MetricsPanel'
import TradeLog from '@/components/analytics/TradeLog'
import AIReport from '@/components/report/AIReport'
import UniverseNotes from '@/components/analytics/UniverseNotes'
import SystemOverlay from '@/components/sections/SystemOverlay'

// Auth & History Components
import { useSessionBootstrap } from '@/hooks/useSession'
import AppHeader from '@/components/layout/AppHeader'
import UserMenu from '@/components/auth/UserMenu'
import AccountSettings from '@/components/settings/AccountSettings'
import RunHistory from '@/components/history/RunHistory'

import { Info, RotateCcw } from 'lucide-react'

export default function TerminalDashboard() {
  const store = useTerminalStore()
  const {
    llmApiKey,
    setLlmApiKey,
    setStatus,
    setError,
    status,
    setRunId,
    resetRun,
  } = store

  const [llmSettingsOpen, setLlmSettingsOpen] = React.useState(false)
  const [overlayOpen, setOverlayOpen] = React.useState(false) // Start as false for terminal direct access
  const [settingsOpen, setSettingsOpen] = React.useState(false)

  useSessionBootstrap()

  const handleRun = async () => {
    // 1. Reset previous run
    resetRun()

    // 2. Set status to validating
    setStatus('validating')

    try {
      // 3. Build the request from the typed strategy selection
      const payload = buildBacktestPayload(store)
      store.setRunContext(runContextFromPayload(payload))

      // 4. Fire launch request
      const runId = await launchBacktest(payload)
      setRunId(runId)
      setStatus('running')
      toast.success('Backtest initialized successfully. Streaming metrics...')

      // 5. Connect WebSocket for live updates
      connectBacktest(runId, store)
    } catch (err: any) {
      console.error(err)
      setError(err.message || 'Failed to launch backtest')
      toast.error(err.message || 'Backtest execution failed.')
    }
  }

  return (
    <div className="terminal-theme flex flex-col h-screen overflow-hidden text-foreground selection:bg-primary selection:text-primary-foreground">
      <AppHeader
        subtitle="Event-driven backtesting"
        actions={
          <>
            {/* Clear Run button — resets terminal dashboard state */}
            {(store.status !== 'idle' || store.runId !== null) && (
              <button
                onClick={() => {
                  store.resetRun()
                  toast.success('Dashboard cleared. Ready for a new run!')
                }}
                className="flex items-center space-x-1.5 px-2.5 py-1 rounded border border-primary/20 bg-primary/5 hover:bg-primary/10 text-primary transition-all cursor-pointer text-[10px] font-mono font-bold uppercase tracking-wider h-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title="Reset dashboard and clear current run"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Clear Run</span>
              </button>
            )}

            {/* Info button — opens system overlay */}
            <button
              onClick={() => setOverlayOpen(true)}
              aria-label="View system architecture"
              title="System Architecture"
              className="flex items-center justify-center w-6 h-6 rounded-full
                         border border-border bg-card
                         text-muted-foreground hover:text-primary
                         hover:border-primary/40 hover:shadow-[0_0_8px_hsl(17_42%_62%/0.15)]
                         transition-all duration-200 cursor-pointer
                         focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Info className="h-3 w-3" />
            </button>
            <UserMenu onOpenSettings={() => setSettingsOpen(true)} />
          </>
        }
      />

      {/* Main Persistent Layout (Three Columns) */}
      <div className="flex-1 w-full max-w-[1600px] mx-auto grid grid-cols-1 lg:grid-cols-[280px_1fr_320px] gap-6 p-4 lg:p-6 lg:overflow-hidden items-stretch">
        {/* Column 1: Strategy & Parameters Sidebar */}
        <aside className="space-y-5 w-full lg:h-full lg:overflow-y-auto lg:pr-2 scrollbar-thin">
          <StrategyBox />
          <UniverseBox />

          {/* Collapsible LLM Settings */}
          <div className="border border-border/80 rounded bg-card/20 overflow-hidden">
            <button
              onClick={() => setLlmSettingsOpen(!llmSettingsOpen)}
              className="w-full flex items-center justify-between px-3 py-2 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground bg-muted/10 hover:bg-muted/20 transition-all select-none"
            >
              <span>LLM Settings</span>
              <span className="text-[9px]">{llmSettingsOpen ? '▼' : '▶'}</span>
            </button>
            {llmSettingsOpen && (
              <div className="p-3 border-t border-border/40 space-y-3 select-none">
                <div className="flex flex-col space-y-1.5">
                  <label htmlFor="api-key" className="text-[9px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    Groq API Key
                  </label>
                  <input
                    id="api-key"
                    type="password"
                    placeholder="gsk_..."
                    className="h-8 rounded border border-input bg-transparent px-2.5 py-1 text-xs shadow-sm placeholder:text-muted-foreground/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring font-mono text-foreground"
                    value={llmApiKey}
                    onChange={(e) => setLlmApiKey(e.target.value)}
                  />
                  <p className="text-[9px] text-muted-foreground/60 leading-normal font-sans">
                    Optional. Used for AI universe selection and the AI report; the server's key is used if blank.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Simulation parameters group */}
          <div className="border border-border bg-card/25 rounded p-4.5 space-y-4 select-none">
            <div className="space-y-0.5">
              <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
                SIMULATION PARAMETERS
              </h3>
              <p className="text-[10px] text-muted-foreground leading-normal font-sans">
                Configure backtest window bounds and trade size settings.
              </p>
            </div>
            
            <div className="h-px bg-border/40 w-full" />
            
            <DateRangePicker />
            <IntervalSelector />
            <SimulationParameters />
          </div>

          <RunButton onRun={handleRun} />
        </aside>

        {/* Column 2: Central Dashboard Column */}
        <main className="space-y-6 w-full min-w-0 lg:h-full lg:overflow-y-auto lg:px-2 scrollbar-thin">
          <EquityCurve />

          {status === 'complete' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <DrawdownChart />
              <RollingSharpeChart />
            </div>
          )}

          <MetricsPanel />
          <UniverseNotes />
          <AIReport />
        </main>

        {/* Column 3: Live Execution Blotter Sidebar */}
        <aside className="border border-border bg-card/25 rounded w-full lg:h-full flex flex-col overflow-hidden p-4 space-y-4">
          <div className="flex-1 min-h-0 overflow-hidden">
            <TradeLog />
          </div>
          <div className="h-px bg-border/40 w-full" />
          <RunHistory />
        </aside>
      </div>

      {/* Mini status bar footer */}
      <footer className="h-7 shrink-0 border-t border-border/40 bg-card/10 flex items-center px-4 select-none text-[9px] font-mono text-muted-foreground/80">
        <div className="w-full max-w-[1600px] mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-1.5">
            <span>Built with:</span>
            <span className="px-1 py-0.2 rounded bg-muted text-[8px] text-foreground/80">Python</span>
            <span className="px-1 py-0.2 rounded bg-muted text-[8px] text-foreground/80">FastAPI</span>
            <span className="px-1 py-0.2 rounded bg-muted text-[8px] text-foreground/80">Next.js</span>
            <span className="px-1 py-0.2 rounded bg-muted text-[8px] text-foreground/80">WebSocket</span>
            <span className="px-1 py-0.2 rounded bg-muted text-[8px] text-foreground/80">Groq</span>
          </div>

          <div className="text-[8px] uppercase tracking-widest text-muted-foreground/50">
            Strategy Research Terminal · Real-time Quantitative System
          </div>
        </div>
      </footer>

      <SystemOverlay open={overlayOpen} onClose={() => setOverlayOpen(false)} />
      <AccountSettings isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}
