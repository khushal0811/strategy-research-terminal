'use client'

import React from 'react'
import { useOptimizerStore } from '@/store/optimizerStore'
import { objectiveLabel } from '@/constants/objectives'
import { fmtObjective, fmtParams, signClass } from '@/lib/format'

export default function TopCombinations() {
  const { summary, status } = useOptimizerStore()
  if (status !== 'complete' || !summary || summary.top_combinations.length === 0) return null
  const name = objectiveLabel(summary.objective)

  return (
    <div className="border border-border/60 rounded bg-card/25 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-border/60">
        <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">Top combinations</h3>
        <p className="text-[10px] text-muted-foreground font-sans mt-0.5 leading-normal">
          Ranked by mean train {name} over every fold. Only a combination that won a fold was ever run on a test
          window, so the test column is empty for the rest. The train column is in-sample.
        </p>
      </div>
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-muted/30 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <th className="py-2 px-3">#</th>
              <th className="py-2 px-3">Parameters</th>
              <th className="py-2 px-3 text-right">Mean train</th>
              <th className="py-2 px-3 text-right">Mean test</th>
              <th className="py-2 px-3 text-right">Folds won</th>
            </tr>
          </thead>
          <tbody>
            {summary.top_combinations.map((c, i) => (
              <tr key={fmtParams(c.parameters)} className="border-b border-border/40 font-mono text-[11px]">
                <td className="py-2 px-3 text-muted-foreground">{i + 1}</td>
                <td className="py-2 px-3 text-foreground">{fmtParams(c.parameters)}</td>
                <td className="py-2 px-3 text-right">{fmtObjective(c.mean_train)}</td>
                <td className={`py-2 px-3 text-right ${signClass(c.mean_test)}`}>
                  {c.folds_chosen > 0 ? fmtObjective(c.mean_test) : '—'}
                </td>
                <td className="py-2 px-3 text-right text-muted-foreground">{c.folds_chosen}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
