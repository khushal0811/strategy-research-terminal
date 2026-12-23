// Pre-flight checks for an optimizer run, computed from the stores. Used to disable the Run
// button and to explain why. The server repeats every check.
import { STRATEGIES } from '@/constants/strategySchema'
import { makeFolds, summariseGrid } from '@/lib/walkForward'

export interface OptimizerPlanInput {
  strategyType: string
  gridText: Record<string, string>
  trainDays: number
  testDays: number
  anchored: boolean
  embargoDays: number
  maxCombos: number
  startDate: string
  endDate: string
}

export interface OptimizerPlan {
  folds: number
  combos: number
  estimatedRuns: number
  fieldErrors: Record<string, string>
  problems: string[]
  ok: boolean
}

export function planOptimizer(i: OptimizerPlanInput): OptimizerPlan {
  const problems: string[] = []
  const grid = summariseGrid(i.strategyType, i.gridText)
  if (!STRATEGIES[i.strategyType]) problems.push(`Unknown strategy '${i.strategyType}'.`)

  const windowsOk =
    Number.isInteger(i.trainDays) && i.trainDays > 0 &&
    Number.isInteger(i.testDays) && i.testDays > 0 &&
    Number.isInteger(i.embargoDays) && i.embargoDays >= 0
  if (!windowsOk) problems.push('Train, test and embargo days must be whole numbers (train and test above zero).')

  const folds = windowsOk && i.startDate && i.endDate
    ? makeFolds(i.startDate, i.endDate, i.trainDays, i.testDays, i.anchored, i.embargoDays).length
    : 0
  if (windowsOk && i.startDate && i.endDate && folds === 0) {
    problems.push('The date range is too short for even one train and test window.')
  }

  if (Object.keys(grid.fieldErrors).length === 0) {
    if (grid.invalidCombos > 0) {
      problems.push(
        `${grid.invalidCombos} of ${grid.combos} combinations are invalid: ${grid.invalidExample} Adjust the grid so every combination is valid.`,
      )
    }
    if (grid.combos > i.maxCombos) {
      problems.push(`The grid has ${grid.combos} combinations, over the limit of ${i.maxCombos}.`)
    }
  }

  return {
    folds,
    combos: grid.combos,
    estimatedRuns: grid.combos * folds + folds,
    fieldErrors: grid.fieldErrors,
    problems,
    ok: problems.length === 0 && Object.keys(grid.fieldErrors).length === 0,
  }
}
