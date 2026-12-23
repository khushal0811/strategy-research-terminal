'use client'

import React from 'react'
import { useOptimizerStore } from '@/store/optimizerStore'
import { useTerminalStore } from '@/store/terminalStore'
import { STRATEGIES, STRATEGY_KEYS, StrategyParam } from '@/constants/strategySchema'
import { OBJECTIVES } from '@/constants/objectives'
import { planOptimizer } from '@/lib/optimizerPlan'
import { Input } from '@/components/ui/input'

const LABEL = 'text-[10px] font-bold text-muted-foreground uppercase tracking-wider'
const SELECT =
  'flex h-8 w-full rounded border border-input bg-background px-2 py-1 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer'

/** Read the optimizer plan (folds, combinations, problems) for the current inputs. */
export function useOptimizerPlan() {
  const o = useOptimizerStore()
  const { startDate, endDate } = useTerminalStore()
  return planOptimizer({
    strategyType: o.strategyType,
    gridText: o.gridText,
    trainDays: o.trainDays,
    testDays: o.testDays,
    anchored: o.anchored,
    embargoDays: o.embargoDays,
    maxCombos: o.maxCombos,
    startDate,
    endDate,
  })
}

function GridField({ param, error }: { param: StrategyParam; error?: string }) {
  const { gridText, setGridText } = useOptimizerStore()
  const text = gridText[param.name] ?? String(param.default)

  if (param.type === 'enum') {
    const selected = text.split(',').map((s) => s.trim()).filter(Boolean)
    const toggle = (option: string) => {
      const next = selected.includes(option) ? selected.filter((s) => s !== option) : [...selected, option]
      setGridText(param.name, next.join(', '))
    }
    return (
      <div className="space-y-1">
        <span className={LABEL}>{param.label}</span>
        <div className="flex flex-wrap gap-3">
          {param.options?.map((o) => (
            <label key={o} className="flex items-center space-x-1.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={selected.includes(o)}
                onChange={() => toggle(o)}
                className="h-3.5 w-3.5 rounded border-input bg-transparent cursor-pointer"
              />
              <span className="font-mono">{o}</span>
            </label>
          ))}
        </div>
        {error && <p className="text-[10px] text-destructive font-sans">{error}</p>}
      </div>
    )
  }

  return (
    <div className="space-y-1">
      <label htmlFor={`grid-${param.name}`} className={LABEL}>
        {param.label}
        <span className="ml-1.5 normal-case tracking-normal text-muted-foreground/60">default {String(param.default)}</span>
      </label>
      <Input
        id={`grid-${param.name}`}
        type="text"
        value={text}
        aria-invalid={!!error}
        onChange={(e) => setGridText(param.name, e.target.value)}
        placeholder={`e.g. ${param.default}, or start:stop:step`}
        className="h-8 text-xs font-mono"
      />
      {error ? (
        <p className="text-[10px] text-destructive font-sans">{error}</p>
      ) : param.help ? (
        <p className="text-[9px] text-muted-foreground/60 leading-normal font-sans">{param.help}</p>
      ) : null}
    </div>
  )
}

function NumberField({
  id, label, value, onChange, min, help,
}: { id: string; label: string; value: number; onChange: (n: number) => void; min: number; help?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={LABEL}>{label}</label>
      <Input
        id={id}
        type="number"
        min={min}
        step={1}
        value={Number.isNaN(value) ? '' : value}
        onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
        className="h-8 text-xs font-mono"
      />
      {help && <p className="text-[9px] text-muted-foreground/60 leading-normal font-sans">{help}</p>}
    </div>
  )
}

export default function OptimizerConfig() {
  const o = useOptimizerStore()
  const plan = useOptimizerPlan()
  const def = STRATEGIES[o.strategyType]

  return (
    <div className="w-full flex flex-col space-y-2 select-none">
      <div className="space-y-0.5">
        <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
          OPTIMIZER CONFIG
        </h3>
        <p className="text-[10px] text-muted-foreground leading-normal font-sans">
          Walk-forward: pick the best parameters on each train window, then score them on the test window that follows.
        </p>
      </div>

      <div className="border border-border/80 bg-card/20 rounded p-3 space-y-3">
        <div className="flex flex-col space-y-1">
          <label htmlFor="opt-strategy" className={LABEL}>Strategy</label>
          <select
            id="opt-strategy"
            className={SELECT}
            value={o.strategyType}
            onChange={(e) => o.setStrategyType(e.target.value)}
          >
            {STRATEGY_KEYS.map((key) => (
              <option key={key} value={key}>{STRATEGIES[key].label}</option>
            ))}
          </select>
        </div>

        <div className="space-y-2.5">
          <p className="text-[9px] text-muted-foreground/70 leading-normal font-sans">
            One value fixes a parameter. A list (7, 14, 21) or a range (5:30:5) makes it part of the grid.
          </p>
          {def?.parameters.map((p) => (
            <GridField key={p.name} param={p} error={plan.fieldErrors[p.name]} />
          ))}
        </div>

        <div className="h-px bg-border/40 w-full" />

        <div className="grid grid-cols-2 gap-2.5">
          <NumberField id="opt-train" label="Train days" value={o.trainDays} onChange={o.setTrainDays} min={1} />
          <NumberField id="opt-test" label="Test days" value={o.testDays} onChange={o.setTestDays} min={1} />
          <NumberField id="opt-embargo" label="Embargo days" value={o.embargoDays} onChange={o.setEmbargoDays} min={0} help="Gap between train and test." />
          <NumberField id="opt-topn" label="Top N" value={o.topN} onChange={o.setTopN} min={1} help="Combinations to list." />
        </div>
        <p className="text-[9px] text-muted-foreground/60 leading-normal font-sans">
          Windows are calendar days, not trading days.
        </p>

        <label className="flex items-center space-x-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={o.anchored}
            onChange={(e) => o.setAnchored(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-input bg-transparent cursor-pointer"
          />
          <span className="font-semibold text-foreground/80">Anchored train window (grows from the start)</span>
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col space-y-1">
            <label htmlFor="opt-objective" className={LABEL}>Objective</label>
            <select id="opt-objective" className={SELECT} value={o.objective} onChange={(e) => o.setObjective(e.target.value)}>
              {OBJECTIVES.map((ob) => (
                <option key={ob.value} value={ob.value}>{ob.label}</option>
              ))}
            </select>
          </div>
          <NumberField id="opt-maxcombos" label="Max combos" value={o.maxCombos} onChange={o.setMaxCombos} min={1} />
        </div>

        <div className="h-px bg-border/40 w-full" />

        <div className="text-[10px] font-mono text-muted-foreground space-y-0.5">
          <div className="flex justify-between"><span>Folds</span><span className="text-foreground">{plan.folds}</span></div>
          <div className="flex justify-between"><span>Combinations</span><span className="text-foreground">{plan.combos}</span></div>
          <div className="flex justify-between"><span>Backtests to run</span><span className="text-foreground">{plan.estimatedRuns}</span></div>
        </div>
        {plan.problems.map((p) => (
          <p key={p} className="text-[10px] text-destructive leading-normal font-sans">{p}</p>
        ))}
        {plan.combos > 50 && plan.problems.length === 0 && (
          <p className="text-[10px] text-amber-500 leading-normal font-sans">
            {plan.combos} combinations per fold: the more you try, the more likely the winner is luck. Judge the result by the train-to-test gap.
          </p>
        )}
      </div>
    </div>
  )
}
