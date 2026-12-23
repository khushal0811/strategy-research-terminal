// The engine-to-UI contract for strategy parameters: one entry per built-in strategy, with
// typed fields, defaults, bounds and the cross-field rules.
//
// This is the single source for the terminal's parameter form, the optimizer grid and the
// default values. The defaults are the engine's constructor defaults (engine/strategy.py),
// and the backend enforces the same rules in backend/optimize/params.py. Change all three
// together; backend/tests/test_optimize.py fails if the defaults drift from the engine.

export type ParamType = 'int' | 'float' | 'enum'
export type ParamValue = number | string
export type ParamValues = Record<string, ParamValue>

export interface StrategyParam {
  name: string
  label: string
  type: ParamType
  default: ParamValue
  /** Lower bound. Exclusive unless minInclusive is set. */
  min?: number
  minInclusive?: boolean
  /** Upper bound, exclusive. */
  max?: number
  step?: number
  options?: string[]
  /**
   * What the Optimizer pre-fills for this parameter: a short list or range worth searching.
   * Without it every parameter would start as a single value and there would be nothing to
   * optimize. Every value here must pass validateParam.
   */
  suggestedGrid?: string
  /** Short hint shown under the field. */
  help?: string
}

export interface StrategyDef {
  key: string
  label: string
  description: string
  parameters: StrategyParam[]
  /** Rules that involve more than one parameter. Returns a message or null. */
  validate: (values: ParamValues) => string | null
}

const num = (v: ParamValue): number => (typeof v === 'number' ? v : Number(v))

export const STRATEGIES: Record<string, StrategyDef> = {
  moving_average_crossover: {
    key: 'moving_average_crossover',
    label: 'Moving Average Crossover',
    description: 'Buy when the short average crosses above the long one, sell when it crosses back.',
    parameters: [
      { name: 'short_window', suggestedGrid: '5, 10, 15', label: 'Short window', type: 'int', default: 5, min: 0, step: 1, help: 'Bars in the fast average.' },
      { name: 'long_window', suggestedGrid: '20, 50, 100', label: 'Long window', type: 'int', default: 20, min: 0, step: 1, help: 'Bars in the slow average. Must exceed the short window.' },
    ],
    validate: (v) =>
      num(v.short_window) < num(v.long_window)
        ? null
        : `Short window (${v.short_window}) must be less than long window (${v.long_window}).`,
  },
  momentum: {
    key: 'momentum',
    label: 'Momentum',
    description: 'Buy when the rate of change over the lookback exceeds the threshold.',
    parameters: [
      { name: 'lookback', suggestedGrid: '10, 20, 40', label: 'Lookback', type: 'int', default: 20, min: 0, step: 1, help: 'Bars used to measure the change.' },
      { name: 'threshold', suggestedGrid: '0.01, 0.02, 0.05', label: 'Threshold', type: 'float', default: 0.02, min: 0, minInclusive: true, step: 0.005, help: 'A fraction: 0.02 means 2 percent.' },
    ],
    validate: () => null,
  },
  mean_reversion: {
    key: 'mean_reversion',
    label: 'Mean Reversion',
    description: 'Buy below the lower Bollinger band and exit at the mean or the upper band.',
    parameters: [
      { name: 'window', suggestedGrid: '10, 20, 30', label: 'Window', type: 'int', default: 20, min: 0, step: 1, help: 'Bars in the rolling mean.' },
      { name: 'num_std', suggestedGrid: '1.5, 2, 2.5', label: 'Std deviations', type: 'float', default: 2.0, min: 0, step: 0.1, help: 'Band width in standard deviations.' },
      { name: 'exit_at', suggestedGrid: 'mean, upper', label: 'Exit at', type: 'enum', default: 'mean', options: ['mean', 'upper'], help: 'Where an open position is closed.' },
    ],
    validate: () => null,
  },
  rsi: {
    key: 'rsi',
    label: 'RSI',
    description: 'Buy when RSI falls below the oversold level, sell when it rises above overbought.',
    parameters: [
      { name: 'period', suggestedGrid: '7, 14, 21', label: 'Period', type: 'int', default: 14, min: 0, step: 1, help: 'Bars in the RSI calculation.' },
      { name: 'oversold', suggestedGrid: '20, 25, 30', label: 'Oversold', type: 'float', default: 30.0, min: 0, max: 100, step: 1, help: 'Between 0 and 100, below overbought.' },
      { name: 'overbought', suggestedGrid: '70, 75, 80', label: 'Overbought', type: 'float', default: 70.0, min: 0, max: 100, step: 1, help: 'Between 0 and 100, above oversold.' },
    ],
    validate: (v) =>
      num(v.oversold) < num(v.overbought)
        ? null
        : `Oversold (${v.oversold}) must be less than overbought (${v.overbought}).`,
  },
  macd: {
    key: 'macd',
    label: 'MACD',
    description: 'Buy when the MACD line crosses above its signal line.',
    parameters: [
      { name: 'fast', suggestedGrid: '8, 12', label: 'Fast EMA', type: 'int', default: 12, min: 0, step: 1, help: 'Must be less than the slow EMA.' },
      { name: 'slow', suggestedGrid: '21, 26', label: 'Slow EMA', type: 'int', default: 26, min: 0, step: 1 },
      { name: 'signal', suggestedGrid: '7, 9', label: 'Signal EMA', type: 'int', default: 9, min: 0, step: 1 },
    ],
    validate: (v) =>
      num(v.fast) < num(v.slow) ? null : `Fast EMA (${v.fast}) must be less than slow EMA (${v.slow}).`,
  },
  breakout: {
    key: 'breakout',
    label: 'Breakout',
    description: 'Buy a new N-bar high, sell a new N-bar low.',
    parameters: [
      { name: 'lookback', suggestedGrid: '20, 52, 100', label: 'Lookback', type: 'int', default: 52, min: 0, step: 1, help: 'Bars in the high/low channel.' },
    ],
    validate: () => null,
  },
  bollinger_bands: {
    key: 'bollinger_bands',
    label: 'Bollinger Band Squeeze',
    description: 'Buy a breakout after a low-volatility squeeze.',
    parameters: [
      { name: 'window', suggestedGrid: '10, 20, 30', label: 'Window', type: 'int', default: 20, min: 0, step: 1 },
      { name: 'num_std', suggestedGrid: '1.5, 2, 2.5', label: 'Std deviations', type: 'float', default: 2.0, min: 0, step: 0.1 },
      { name: 'squeeze_factor', suggestedGrid: '0.05, 0.10, 0.15', label: 'Squeeze factor', type: 'float', default: 0.10, min: 0, step: 0.01, help: 'Band width, as a fraction of price, that counts as a squeeze.' },
    ],
    validate: () => null,
  },
  dual_momentum: {
    key: 'dual_momentum',
    label: 'Dual Momentum',
    description: 'Absolute and relative momentum combined.',
    parameters: [
      { name: 'lookback', suggestedGrid: '10, 20, 40', label: 'Lookback', type: 'int', default: 20, min: 0, step: 1 },
      { name: 'avg_lookback', suggestedGrid: '3, 5, 10', label: 'Average lookback', type: 'int', default: 5, min: 0, step: 1 },
    ],
    validate: () => null,
  },
  trend_following: {
    key: 'trend_following',
    label: 'Trend Following',
    description: 'Buy while the EMA slope is rising.',
    parameters: [
      { name: 'period', suggestedGrid: '20, 50, 100', label: 'EMA period', type: 'int', default: 50, min: 0, step: 1 },
    ],
    validate: () => null,
  },
  volume_weighted_mean_reversion: {
    key: 'volume_weighted_mean_reversion',
    label: 'Volume-Weighted Mean Reversion',
    description: 'Buy when price falls below its volume-weighted average by the threshold.',
    parameters: [
      { name: 'window', suggestedGrid: '10, 20, 30', label: 'Window', type: 'int', default: 20, min: 0, step: 1 },
      { name: 'threshold', suggestedGrid: '0.01, 0.02, 0.03', label: 'Threshold', type: 'float', default: 0.02, min: 0, step: 0.005, help: 'A fraction: 0.02 means 2 percent.' },
    ],
    validate: () => null,
  },
}

export const STRATEGY_KEYS = Object.keys(STRATEGIES)
export const DEFAULT_STRATEGY = 'moving_average_crossover'

/** Starting grid text for the Optimizer: the suggested search, or the default as one value. */
export function suggestedGridText(strategyKey: string): Record<string, string> {
  const def = STRATEGIES[strategyKey]
  if (!def) return {}
  return Object.fromEntries(def.parameters.map((p) => [p.name, p.suggestedGrid ?? String(p.default)]))
}

export function defaultValues(strategyKey: string): ParamValues {
  const def = STRATEGIES[strategyKey]
  if (!def) return {}
  return Object.fromEntries(def.parameters.map((p) => [p.name, p.default]))
}

/** A message if one value is not allowed for its parameter, else null. */
export function validateParam(param: StrategyParam, value: unknown): string | null {
  if (param.type === 'enum') {
    return param.options?.includes(String(value)) ? null : `Must be one of: ${param.options?.join(', ')}.`
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Enter a number.'
  if (param.type === 'int' && !Number.isInteger(value)) return 'Must be a whole number.'
  if (param.min !== undefined) {
    const ok = param.minInclusive ? value >= param.min : value > param.min
    if (!ok) return `Must be ${param.minInclusive ? 'at least' : 'greater than'} ${param.min}.`
  }
  if (param.max !== undefined && value >= param.max) return `Must be less than ${param.max}.`
  return null
}

export interface ValidationResult {
  /** Per-field messages, keyed by parameter name. */
  fields: Record<string, string>
  /** The cross-field message, when every field is individually valid. */
  form: string | null
  ok: boolean
}

/** Validate one full set of parameter values: each field, then the cross-field rules. */
export function validateValues(strategyKey: string, values: ParamValues): ValidationResult {
  const def = STRATEGIES[strategyKey]
  if (!def) return { fields: {}, form: `Unknown strategy '${strategyKey}'.`, ok: false }
  const fields: Record<string, string> = {}
  for (const p of def.parameters) {
    const msg = validateParam(p, values[p.name])
    if (msg) fields[p.name] = msg
  }
  const form = Object.keys(fields).length === 0 ? def.validate(values) : null
  return { fields, form, ok: Object.keys(fields).length === 0 && form === null }
}
