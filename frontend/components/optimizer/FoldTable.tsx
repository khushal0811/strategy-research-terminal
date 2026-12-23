'use client'

import React from 'react'
import { useOptimizerStore } from '@/store/optimizerStore'
import { objectiveLabel } from '@/constants/objectives'
import { fmtObjective, fmtParams, fmtPct, signClass } from '@/lib/format'

export default function FoldTable() {
  const { folds, objective, summary, selectedFold, selectFold, status } = useOptimizerStore()
  if (folds.length === 0) return null
  const name = objectiveLabel(summary?.objective ?? objective)

  return (
    <div className="border border-border/60 rounded bg-card/25 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-border/60 flex items-center justify-between">
        <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">Folds</h3>
        {status === 'running' && <span className="text-[9px] font-mono text-muted-foreground animate-pulse">streaming</span>}
      </div>
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-muted/30 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <th className="py-2 px-3">#</th>
              <th className="py-2 px-3">Train window</th>
              <th className="py-2 px-3">Test window</th>
              <th className="py-2 px-3">Best parameters</th>
              <th className="py-2 px-3 text-right">Train {name}</th>
              <th className="py-2 px-3 text-right">Test {name}</th>
              <th className="py-2 px-3 text-right">Test return</th>
              <th className="py-2 px-3 text-right" title="Completed round trips in the test window">Round trips</th>
            </tr>
          </thead>
          <tbody>
            {folds.map((f) => {
              const selected = selectedFold === f.fold
              return (
                <tr
                  key={f.fold}
                  onClick={() => selectFold(selected ? null : f.fold)}
                  className={
                    'border-b border-border/40 font-mono text-[11px] cursor-pointer transition-all ' +
                    (selected ? 'bg-primary/10' : 'hover:bg-muted/10')
                  }
                >
                  <td className="py-2 px-3 text-muted-foreground">{f.fold}</td>
                  <td className="py-2 px-3 text-muted-foreground whitespace-nowrap">{f.train_start} to {f.train_end}</td>
                  <td className="py-2 px-3 text-muted-foreground whitespace-nowrap">{f.test_start} to {f.test_end}</td>
                  <td className="py-2 px-3 text-foreground">{fmtParams(f.best_parameters)}</td>
                  <td className="py-2 px-3 text-right">{fmtObjective(f.train_objective)}</td>
                  <td
                    className={`py-2 px-3 text-right font-semibold ${signClass(f.test_objective)}`}
                    title={f.test_objective === null ? 'Not defined in this window, usually because too few trades closed.' : undefined}
                  >
                    {fmtObjective(f.test_objective)}
                  </td>
                  <td className={`py-2 px-3 text-right ${signClass(f.test_return)}`}>{fmtPct(f.test_return)}</td>
                  <td className="py-2 px-3 text-right text-muted-foreground">{f.test_trades}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
