// Pre-flight checks for an optimizer run, computed from the stores. Used to disable the Run
// button and to explain why. The server repeats every check.
import { STRATEGIES } from '@/constants/strategySchema'
import { makeFolds, summariseGrid, windowsForFolds } from '@/lib/walkForward'

/** Grid size limit; the server enforces the same number. */
export const MAX_COMBOS = 200

/** Test windows shorter than this hold too few trades to say much. */
const MIN_USEFUL_TEST_DAYS = 90

export interface OptimizerPlanInput {
  strategyType: string
  gridText: Record<string, string>
  foldCount: number
  trainRatio: number
  anchored: boolean
  embargoDays: number
  startDate: string
  endDate: string
}

export interface OptimizerPlan {
  folds: number
  combos: number
  estimatedRuns: number
  trainDays: number
  testDays: number
  fieldErrors: Record<string, string>
  problems: string[]
  /** Things worth knowing that do not stop the run. */
  warnings: string[]
  ok: boolean
}

export function planOptimizer(i: OptimizerPlanInput): OptimizerPlan {
  const problems: string[] = []
  const warnings: string[] = []
  const grid = summariseGrid(i.strategyType, i.gridText)
  if (!STRATEGIES[i.strategyType]) problems.push(`Unknown strategy '${i.strategyType}'.`)

  if (!Number.isInteger(i.foldCount) || i.foldCount < 1 || i.foldCount > 30) {
    problems.push('Number of folds must be a whole number from 1 to 30.')
  }
  if (!Number.isFinite(i.trainRatio) || i.trainRatio < 0.5 || i.trainRatio > 20) {
    problems.push('Train days per test day must be between 0.5 and 20.')
  }
  if (!Number.isInteger(i.embargoDays) || i.embargoDays < 0) {
    problems.push('Embargo days must be a whole number, 0 or more.')
  }

  const windows = problems.length === 0
    ? windowsForFolds(i.startDate, i.endDate, i.foldCount, i.trainRatio, i.embargoDays)
    : null
  let folds = 0
  if (windows) {
    folds = makeFolds(i.startDate, i.endDate, windows.trainDays, windows.testDays, i.anchored, i.embargoDays).length
    if (windows.testDays < MIN_USEFUL_TEST_DAYS) {
      warnings.push(
        `Each test window is only ${windows.testDays} days, which holds very few trades. Use fewer folds or a longer date range.`,
      )
    }
    if (i.foldCount < 3) warnings.push('Fewer than 3 folds is thin evidence. Use 3 or more if the range allows.')
  } else if (problems.length === 0 && i.startDate && i.endDate) {
    problems.push('The date range is too short for that many folds. Use fewer folds or a longer range.')
  }

  if (Object.keys(grid.fieldErrors).length === 0) {
    if (grid.invalidCombos > 0) {
      problems.push(
        `${grid.invalidCombos} of ${grid.combos} combinations are invalid: ${grid.invalidExample} Adjust the grid so every combination is valid.`,
      )
    }
    if (grid.combos > MAX_COMBOS) {
      problems.push(`The grid has ${grid.combos} combinations, over the limit of ${MAX_COMBOS}.`)
    }
    if (grid.combos === 1) {
      warnings.push(
        'Every parameter has a single value, so there is nothing to optimize: each fold re-tests the same parameters. Give at least one parameter a list or range.',
      )
    } else if (grid.combos > 50) {
      warnings.push(
        `${grid.combos} combinations per fold: the more you try, the more likely the winner is luck. Judge the result by the train-to-test gap.`,
      )
    }
  }

  return {
    folds,
    combos: grid.combos,
    estimatedRuns: grid.combos * folds + folds,
    trainDays: windows?.trainDays ?? 0,
    testDays: windows?.testDays ?? 0,
    fieldErrors: grid.fieldErrors,
    problems,
    warnings,
    ok: problems.length === 0 && Object.keys(grid.fieldErrors).length === 0 && folds > 0,
  }
}
