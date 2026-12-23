'use client'

import React from 'react'
import { useOptimizerStore } from '@/store/optimizerStore'
import { objectiveLabel } from '@/constants/objectives'
import { fmtObjective, fmtPct, signClass } from '@/lib/format'

function Stat({
  label, value, className = '', hint, sub,
}: { label: string; value: string; className?: string; hint?: string; sub?: string }) {
  return (
    <div className="border border-border/60 bg-card/25 rounded p-3 space-y-1" title={hint}>
      <p className="text-[9px] font-mono font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`text-base font-mono font-semibold ${className}`}>{value}</p>
      {sub && <p className="text-[9px] font-sans text-amber-500">{sub}</p>}
    </div>
  )
}

/** The numbers worth reading: out-of-sample results and the gap to in-sample. */
export default function SummaryStrip() {
  const { summary, status, folds } = useOptimizerStore()
  if (!summary || status !== 'complete') return null
  // The metric is undefined in a window with too few closed trades (profit factor needs a
  // loss, for one). Those folds are left out of the mean, so say how many it really covers.
  const scored = folds.filter((f) => f.test_objective !== null).length
  const coverage = scored < folds.length ? `only ${scored} of ${folds.length} folds scored` : undefined
  const name = objectiveLabel(summary.objective)
  const degradation = summary.objective_degradation

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Stat label={`Mean train ${name}`} value={fmtObjective(summary.mean_train_objective)} hint="In-sample: the best combination on each train window." />
        <Stat
          label={`Mean test ${name}`}
          value={fmtObjective(summary.mean_test_objective)}
          className={signClass(summary.mean_test_objective)}
          hint="Out-of-sample: the same parameters on data they never saw."
          sub={coverage}
        />
        <Stat
          label="Degradation"
          value={fmtObjective(degradation)}
          className={degradation !== null && degradation > 0 ? 'text-amber-500' : 'text-emerald-500'}
          hint="Train minus test, averaged over the folds that have both. Near zero is what you hope for."
          sub={coverage}
        />
        <Stat
          label="Stitched test return"
          value={fmtPct(summary.stitched_test_return)}
          className={signClass(summary.stitched_test_return)}
          hint="Test-window returns compounded back to back, as if capital carried over."
        />
        <Stat label="Profitable test folds" value={`${summary.profitable_test_folds} of ${summary.n_folds}`} />
      </div>
      <p className="text-[10px] text-muted-foreground/70 leading-normal font-sans">
        Read the test numbers and the gap, not the train numbers. A large positive degradation means the
        parameters were fitted to noise in the train windows.
      </p>
    </div>
  )
}
