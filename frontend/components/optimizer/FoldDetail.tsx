'use client'

import React from 'react'
import { useOptimizerStore } from '@/store/optimizerStore'
import { objectiveLabel } from '@/constants/objectives'
import { fmtObjective, fmtPct, signClass } from '@/lib/format'

function Row({ label, value, className = '' }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className="flex justify-between text-[11px] font-mono">
      <span className="text-muted-foreground">{label}</span>
      <span className={className}>{value}</span>
    </div>
  )
}

/** Detail for the fold picked in the table or the chart. */
export default function FoldDetail() {
  const { folds, selectedFold, objective, summary } = useOptimizerStore()
  const fold = folds.find((f) => f.fold === selectedFold)
  const name = objectiveLabel(summary?.objective ?? objective)

  if (!fold) {
    return (
      <div className="text-[11px] text-muted-foreground font-sans leading-normal">
        Select a fold in the table or the chart to see its windows, winning parameters and results.
      </div>
    )
  }
  const gap = fold.train_objective !== null && fold.test_objective !== null ? fold.train_objective - fold.test_objective : null

  return (
    <div className="space-y-2.5">
      <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">Fold {fold.fold}</h3>
      <div className="space-y-1">
        <Row label="Train" value={`${fold.train_start} to ${fold.train_end}`} />
        <Row label="Test" value={`${fold.test_start} to ${fold.test_end}`} />
      </div>
      <div className="h-px bg-border/40 w-full" />
      <div className="space-y-1">
        <p className="text-[9px] font-mono font-bold uppercase tracking-wider text-muted-foreground">Winning parameters</p>
        {Object.entries(fold.best_parameters).map(([k, v]) => (
          <Row key={k} label={k} value={String(v)} className="text-foreground font-semibold" />
        ))}
      </div>
      <div className="h-px bg-border/40 w-full" />
      <div className="space-y-1">
        <Row label={`Train ${name}`} value={fmtObjective(fold.train_objective)} />
        <Row label={`Test ${name}`} value={fmtObjective(fold.test_objective)} className={signClass(fold.test_objective)} />
        <Row label="Gap (train - test)" value={fmtObjective(gap)} className={gap !== null && gap > 0 ? 'text-amber-500' : 'text-emerald-500'} />
        <Row label="Train return" value={fmtPct(fold.train_return)} className={signClass(fold.train_return)} />
        <Row label="Test return" value={fmtPct(fold.test_return)} className={signClass(fold.test_return)} />
        <Row label="Test round trips" value={fold.test_trades} />
        {fold.combinations_ran !== undefined && (
          <Row label="Combinations run" value={`${fold.combinations_ran} of ${fold.combinations_tried}`} />
        )}
      </div>
    </div>
  )
}
