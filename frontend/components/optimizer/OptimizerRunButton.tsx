'use client'

import React from 'react'
import { useOptimizerStore } from '@/store/optimizerStore'
import { useTerminalStore } from '@/store/terminalStore'
import { Button } from '@/components/ui/button'
import { Play, Loader2, Square } from 'lucide-react'

interface Props {
  onRun: () => void | Promise<void>
  canRun: boolean
}

/** Share of the job done, from the latest progress message: each fold is its combos plus one test run. */
function percentDone(p: { phase: 'train' | 'test'; fold: number; totalFolds: number; combo: number; totalCombos: number }): number {
  const perFold = p.totalCombos + 1
  const done = (p.fold - 1) * perFold + (p.phase === 'train' ? p.combo - 1 : p.totalCombos)
  return Math.min(100, Math.max(0, (done / (p.totalFolds * perFold)) * 100))
}

export default function OptimizerRunButton({ onRun, canRun }: Props) {
  const { status, progress, stopRun } = useOptimizerStore()
  const { symbols, universeMode, universeInput, startDate, endDate } = useTerminalStore()

  const hasSymbols = symbols.some((s) => s.status === 'ok' || s.status === 'partial' || s.status === 'loading')
  const hasUniverse = universeMode === 'tickers' ? hasSymbols : hasSymbols || !!universeInput.trim()
  const busy = status === 'validating' || status === 'running'
  const disabled = busy || !canRun || !hasUniverse || !startDate || !endDate

  return (
    <div className="w-full space-y-4">
      <Button
        onClick={onRun}
        disabled={disabled}
        size="lg"
        className={
          'w-full text-sm font-semibold transition-all duration-300 shadow-md hover:shadow-lg ' +
          (disabled
            ? 'disabled:bg-muted/20 disabled:text-muted-foreground/40 disabled:border disabled:border-border/20 disabled:opacity-80 disabled:cursor-not-allowed'
            : 'bg-primary text-primary-foreground hover:bg-primary/95 cursor-pointer')
        }
      >
        {status === 'validating' ? (
          <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Validating grid...</>
        ) : status === 'running' ? (
          <><Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />Optimizing...</>
        ) : status === 'complete' ? (
          <><span className="mr-2 font-mono font-bold text-emerald-500">[✓]</span>Rerun Optimization</>
        ) : (
          <><Play className="mr-2 h-4 w-4 fill-current text-primary-foreground/90" />Run Optimization</>
        )}
      </Button>

      {status === 'running' && (
        <div className="w-full space-y-3 p-3.5 rounded-lg border border-border bg-card/40 select-none">
          <div className="flex justify-between items-center text-xs font-semibold text-muted-foreground font-mono">
            <span className="font-sans text-[11px] text-foreground/90">
              {progress
                ? `Fold ${progress.fold} of ${progress.totalFolds}, ${
                    progress.phase === 'train'
                      ? `train, combination ${progress.combo} of ${progress.totalCombos}`
                      : 'testing the winner'
                  }`
                : 'Starting...'}
            </span>
            <span>{progress ? Math.round(percentDone(progress)) : 0}%</span>
          </div>
          <div className="h-1.5 w-full rounded bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-200"
              style={{ width: `${progress ? percentDone(progress) : 0}%` }}
            />
          </div>
          <button
            onClick={stopRun}
            className="w-full flex items-center justify-center space-x-1.5 py-1.5 rounded border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/25 text-rose-500 text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer transition-all duration-200 h-7"
            title="Stop and cancel the optimization"
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Stop Run</span>
          </button>
        </div>
      )}
    </div>
  )
}
