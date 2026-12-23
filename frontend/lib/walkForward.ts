// Client-side mirror of the optimizer's window and grid maths, used to preview the size of a
// run before it is launched. The server recomputes everything and is the authority.
import { STRATEGIES, ParamValues, ParamValue, StrategyParam, validateParam } from '@/constants/strategySchema'

const DAY_MS = 86_400_000

function toUtc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

export interface FoldWindow {
  trainStart: string
  trainEnd: string
  testStart: string
  testEnd: string
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** Same windows as engine/walkforward.py make_folds: calendar days, test follows train. */
export function makeFolds(
  start: string,
  end: string,
  trainDays: number,
  testDays: number,
  anchored: boolean,
  embargoDays: number,
): FoldWindow[] {
  if (!start || !end || trainDays <= 0 || testDays <= 0 || embargoDays < 0) return []
  const s = toUtc(start)
  const e = toUtc(end)
  const folds: FoldWindow[] = []
  let testStart = s + (trainDays + embargoDays) * DAY_MS
  for (;;) {
    const testEnd = testStart + (testDays - 1) * DAY_MS
    if (testEnd > e) break
    const trainEnd = testStart - (1 + embargoDays) * DAY_MS
    const trainStart = anchored ? s : trainEnd - (trainDays - 1) * DAY_MS
    folds.push({ trainStart: iso(trainStart), trainEnd: iso(trainEnd), testStart: iso(testStart), testEnd: iso(testEnd) })
    testStart = testEnd + DAY_MS
  }
  return folds
}

export interface DerivedWindows {
  trainDays: number
  testDays: number
}

/**
 * Turn "how many folds" and "train days per test day" into window lengths that tile the
 * whole date range with no unused tail: the last test window ends on the end date.
 *
 * With K folds and ratio r (train days per test day), the range holds the train window,
 * the embargo and K test windows, so one test window is (range - embargo) / (r + K) days
 * and the train window is whatever is left. Returns null when the range cannot hold that.
 */
export function windowsForFolds(
  start: string,
  end: string,
  foldCount: number,
  trainTestRatio: number,
  embargoDays: number,
): DerivedWindows | null {
  if (!start || !end || !Number.isInteger(foldCount) || foldCount < 1) return null
  if (!(trainTestRatio > 0) || !Number.isFinite(trainTestRatio)) return null
  if (!Number.isInteger(embargoDays) || embargoDays < 0) return null
  const totalDays = Math.round((toUtc(end) - toUtc(start)) / DAY_MS) + 1
  const testDays = Math.floor((totalDays - embargoDays) / (trainTestRatio + foldCount))
  const trainDays = totalDays - foldCount * testDays - embargoDays
  if (testDays < 1 || trainDays < 1) return null
  return { trainDays, testDays }
}

export interface ParsedGrid {
  values: ParamValue[]
  error: string | null
}

const MAX_RANGE_POINTS = 500

/**
 * Turn the text in a grid field into values. Accepts a comma list ("7, 14, 21") or a range
 * "start:stop:step" (inclusive of stop). Enum fields take a comma list of options.
 */
export function parseGrid(text: string, param: StrategyParam): ParsedGrid {
  const raw = text.trim()
  if (!raw) return { values: [], error: 'Enter at least one value.' }

  let values: ParamValue[] = []
  if (param.type === 'enum') {
    values = raw.split(',').map((s) => s.trim()).filter(Boolean)
  } else if (raw.includes(':')) {
    const parts = raw.split(':').map((s) => Number(s.trim()))
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
      return { values: [], error: 'A range looks like start:stop:step, for example 5:30:5.' }
    }
    const [from, to, step] = parts
    if (step <= 0) return { values: [], error: 'The step must be positive.' }
    if (to < from) return { values: [], error: 'The range end must not be below its start.' }
    if ((to - from) / step > MAX_RANGE_POINTS) return { values: [], error: 'That range has too many values.' }
    // Round away binary noise (0.1 + 0.2) so a step of 0.1 gives 0.3, not 0.30000000000000004.
    for (let x = from, i = 0; x <= to + step * 1e-9; i++, x = from + i * step) {
      values.push(Math.round(x * 1e9) / 1e9)
    }
  } else {
    const nums = raw.split(',').map((s) => s.trim()).filter(Boolean)
    values = nums.map(Number)
    if (values.some((n) => !Number.isFinite(n as number))) return { values: [], error: 'Use numbers separated by commas.' }
  }

  const unique = Array.from(new Set(values))
  for (const v of unique) {
    const msg = validateParam(param, v)
    if (msg) return { values: [], error: `${String(v)}: ${msg}` }
  }
  return { values: unique, error: null }
}

export interface GridSummary {
  grids: Record<string, ParamValue[]>
  fieldErrors: Record<string, string>
  combos: number
  invalidCombos: number
  invalidExample: string | null
}

/** Parse every field of a strategy's grid and count combinations, including invalid ones. */
export function summariseGrid(strategyKey: string, gridText: Record<string, string>): GridSummary {
  const def = STRATEGIES[strategyKey]
  const grids: Record<string, ParamValue[]> = {}
  const fieldErrors: Record<string, string> = {}
  if (!def) return { grids, fieldErrors, combos: 0, invalidCombos: 0, invalidExample: null }

  for (const p of def.parameters) {
    const parsed = parseGrid(gridText[p.name] ?? String(p.default), p)
    if (parsed.error) fieldErrors[p.name] = parsed.error
    else grids[p.name] = parsed.values
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { grids, fieldErrors, combos: 0, invalidCombos: 0, invalidExample: null }
  }

  const names = def.parameters.map((p) => p.name)
  let combos = 1
  for (const n of names) combos *= grids[n].length

  // Walk the product to find combinations that break a cross-field rule. Capped so a
  // runaway grid does not freeze the page; the server re-checks everything.
  let invalid = 0
  let example = null as string | null
  if (combos <= 20_000) {
    const walk = (i: number, current: ParamValues) => {
      if (i === names.length) {
        const msg = def.validate(current)
        if (msg) {
          invalid++
          example = example ?? msg
        }
        return
      }
      for (const v of grids[names[i]]) walk(i + 1, { ...current, [names[i]]: v })
    }
    walk(0, {})
  }
  return { grids, fieldErrors, combos, invalidCombos: invalid, invalidExample: example }
}
