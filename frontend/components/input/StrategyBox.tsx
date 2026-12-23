'use client'

import React from 'react'
import { useTerminalStore } from '@/store/terminalStore'
import { STRATEGIES, STRATEGY_KEYS, validateValues } from '@/constants/strategySchema'
import { Input } from '@/components/ui/input'

export default function StrategyBox() {
  const { strategyType, strategyParameters, setStrategyType, setStrategyParameter } = useTerminalStore()

  const def = STRATEGIES[strategyType]
  const check = validateValues(strategyType, strategyParameters)

  return (
    <div className="w-full flex flex-col space-y-2 select-none">
      <div className="space-y-0.5">
        <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
          STRATEGY CONFIG
        </h3>
        <p className="text-[10px] text-muted-foreground leading-normal font-sans">
          Pick a built-in strategy and set its parameters. The engine runs exactly what you enter.
        </p>
      </div>

      <div className="border border-border/80 bg-card/20 rounded p-3 space-y-3">
        <div className="flex flex-col space-y-1">
          <label htmlFor="strategy-select" className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
            Strategy
          </label>
          <select
            id="strategy-select"
            className="flex h-8 w-full rounded border border-input bg-background px-2 py-1 text-xs shadow-sm transition-colors focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
            value={strategyType}
            onChange={(e) => setStrategyType(e.target.value)}
          >
            {STRATEGY_KEYS.map((key) => (
              <option key={key} value={key}>
                {STRATEGIES[key].label}
              </option>
            ))}
          </select>
          {def && (
            <p className="text-[10px] text-muted-foreground/70 leading-normal font-sans">{def.description}</p>
          )}
        </div>

        {def && (
          <div className="space-y-2.5">
            {def.parameters.map((p) => (
              <div key={p.name} className="space-y-1">
                <label htmlFor={`param-${p.name}`} className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                  {p.label}
                </label>
                {p.type === 'enum' ? (
                  <select
                    id={`param-${p.name}`}
                    className="flex h-8 w-full rounded border border-input bg-background px-2 py-1 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                    value={String(strategyParameters[p.name] ?? p.default)}
                    onChange={(e) => setStrategyParameter(p.name, e.target.value)}
                  >
                    {p.options?.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id={`param-${p.name}`}
                    type="number"
                    step={p.step ?? (p.type === 'int' ? 1 : 'any')}
                    value={Number.isNaN(strategyParameters[p.name]) ? '' : (strategyParameters[p.name] as number)}
                    aria-invalid={!!check.fields[p.name]}
                    onChange={(e) =>
                      // An empty field becomes NaN, which validation reports and the Run button blocks.
                      setStrategyParameter(p.name, e.target.value === '' ? NaN : Number(e.target.value))
                    }
                    className="h-8 text-xs font-mono"
                  />
                )}
                {check.fields[p.name] ? (
                  <p className="text-[10px] text-destructive leading-normal font-sans">{check.fields[p.name]}</p>
                ) : p.help ? (
                  <p className="text-[9px] text-muted-foreground/60 leading-normal font-sans">{p.help}</p>
                ) : null}
              </div>
            ))}
            {check.form && <p className="text-[10px] text-destructive leading-normal font-sans">{check.form}</p>}
          </div>
        )}
      </div>
    </div>
  )
}
