'use client'

import React from 'react'
import { useOptimizerStore } from '@/store/optimizerStore'
import { AlertCircle, AlertTriangle } from 'lucide-react'

/** Errors, warnings from the run, unused tail days, and the multiple-testing caution. */
export default function OptimizerNotices() {
  const { status, errorMessage, warnings, unusedTailDays, summary, folds } = useOptimizerStore()
  const unscored = folds.filter((f) => f.test_objective === null).length
  const manyCombos = (summary?.combos_per_fold ?? 0) > 50

  return (
    <div className="space-y-2">
      {status === 'error' && errorMessage && (
        <div className="flex items-start space-x-2 rounded bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0 mt-px" />
          <span>{errorMessage}</span>
        </div>
      )}
      {status === 'complete' && (
        <>
          {summary && summary.combos_per_fold === 1 && (
            <div className="flex items-start space-x-2 rounded bg-amber-500/10 border border-amber-500/25 p-3 text-xs text-amber-500">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-px" />
              <span>
                Only one parameter combination was tried, so nothing was optimized: every fold re-tested the same
                parameters. Give at least one parameter a list or range of values to search.
              </span>
            </div>
          )}
          {unscored > 0 && (
            <div className="flex items-start space-x-2 rounded bg-amber-500/10 border border-amber-500/25 p-3 text-xs text-amber-500">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-px" />
              <span>
                The objective was not defined on the test window in {unscored} of {folds.length} fold
                {folds.length === 1 ? '' : 's'} (n/a), usually because too few trades closed. The averages above
                leave those folds out. Try fewer folds, a longer range, or an objective that needs fewer
                trades, such as total return.
              </span>
            </div>
          )}
          {warnings.map((w) => (
            <div key={w} className="flex items-start space-x-2 rounded bg-amber-500/10 border border-amber-500/25 p-3 text-xs text-amber-500">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-px" />
              <span>{w}</span>
            </div>
          ))}
          {unusedTailDays > 0 && (
            <div className="flex items-start space-x-2 rounded bg-amber-500/10 border border-amber-500/25 p-3 text-xs text-amber-500">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-px" />
              <span>
                The last {unusedTailDays} day{unusedTailDays === 1 ? '' : 's'} of the range fall after the final
                test window and were not used.
              </span>
            </div>
          )}
          {manyCombos && summary && (
            <div className="flex items-start space-x-2 rounded bg-amber-500/10 border border-amber-500/25 p-3 text-xs text-amber-500">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-px" />
              <span>
                {summary.combos_per_fold} combinations were compared on every train window. The more you try,
                the more likely the winner is luck. Judge the result by the degradation, not the train objective.
              </span>
            </div>
          )}
        </>
      )}
    </div>
  )
}
