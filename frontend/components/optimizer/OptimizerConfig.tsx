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
    foldCount: o.foldCount,
    trainShare: o.trainShare,
    anchored: o.anchored,
    embargoDays: o.embargoDays,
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
  const [advancedOpen, setAdvancedOpen] = React.useState(false)

  return (
    <div className="w-full flex flex-col space-y-2 select-none">
      <div className="space-y-0.5">
        <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
          OPTIMIZER CONFIG
        </h3>
        <p className="text-[10px] text-muted-foreground leading-normal font-sans">
          Tries every parameter combination you list on a train window, keeps the best, then scores it on the test window right after.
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
            Values to try for each parameter: a list (7, 14, 21) or a range (5:30:5). One value keeps it fixed.
          </p>
          {def?.parameters.map((p) => (
            <GridField key={p.name} param={p} error={plan.fieldErrors[p.name]} />
          ))}
        </div>

        <div className="h-px bg-border/40 w-full" />

        <NumberField
          id="opt-folds"
          label="Number of folds"
          value={o.foldCount}
          onChange={o.setFoldCount}
          min={1}
          help={
            plan.trainDays > 0
              ? `Each fold trains on about ${plan.trainDays} days, then tests on the next ${plan.testDays}.`
              : 'The date range is split into this many train and test rounds.'
          }
        />

        <div className="flex flex-col space-y-1">
          <label htmlFor="opt-objective" className={LABEL}>Optimize for</label>
          <select id="opt-objective" className={SELECT} value={o.objective} onChange={(e) => o.setObjective(e.target.value)}>
            {OBJECTIVES.map((ob) => (
              <option key={ob.value} value={ob.value}>{ob.label}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setAdvancedOpen(!advancedOpen)}
          className="w-full flex items-center justify-between text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-all"
        >
          <span>Advanced</span>
          <span className="text-[9px]">{advancedOpen ? '▼' : '▶'}</span>
        </button>
        {advancedOpen && (
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label htmlFor="opt-share" className={LABEL}>Training share: {Math.round(o.trainShare * 100)}%</label>
              <input
                id="opt-share"
                type="range"
                min={30}
                max={90}
                step={5}
                value={Math.round(o.trainShare * 100)}
                onChange={(e) => o.setTrainShare(Number(e.target.value) / 100)}
                className="w-full cursor-pointer"
              />
              <p className="text-[9px] text-muted-foreground/60 leading-normal font-sans">
                How much of the range is training data. The rest is split evenly into the test windows.
              </p>
            </div>
            <NumberField id="opt-embargo" label="Embargo days" value={o.embargoDays} onChange={o.setEmbargoDays} min={0} help="Calendar days left empty between train and test." />
            <label className="flex items-center space-x-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={o.anchored}
                onChange={(e) => o.setAnchored(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-input bg-transparent cursor-pointer"
              />
              <span className="font-semibold text-foreground/80">Train window grows from the start</span>
            </label>
          </div>
        )}

        <div className="h-px bg-border/40 w-full" />

        <div className="text-[10px] font-mono text-muted-foreground space-y-0.5">
          <div className="flex justify-between"><span>Folds</span><span className="text-foreground">{plan.folds}</span></div>
          <div className="flex justify-between"><span>Combinations per fold</span><span className="text-foreground">{plan.combos}</span></div>
          <div className="flex justify-between"><span>Backtests to run</span><span className="text-foreground">{plan.estimatedRuns}</span></div>
        </div>
        {plan.problems.map((p) => (
          <p key={p} className="text-[10px] text-destructive leading-normal font-sans">{p}</p>
        ))}
        {plan.warnings.map((w) => (
          <p key={w} className="text-[10px] text-amber-500 leading-normal font-sans">{w}</p>
        ))}
      </div>
    </div>
  )
}
