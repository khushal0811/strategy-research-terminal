'use client'

import React from 'react'
import { useOptimizerStore } from '@/store/optimizerStore'
import { AlertCircle, AlertTriangle } from 'lucide-react'

/** Errors, warnings from the run, unused tail days, and the multiple-testing caution. */
export default function OptimizerNotices() {
  const { status, errorMessage, warnings, unusedTailDays, summary } = useOptimizerStore()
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
