import { LLMProvider } from './providers'
import { BacktestMetrics, RunContext } from '@/store/terminalStore'
import { STRATEGIES } from '@/constants/strategySchema'

// The report is written for someone learning how their strategy behaved, not for a fund
// factsheet. The model gets the run's real settings and numbers and is told not to go beyond
// them: an earlier version was given only the metrics, so it invented a "1-year horizon",
// praised everything as "robust" and "alpha-generating", and drew tables the page could not
// display.
const REPORT_SYSTEM_PROMPT = `You write short, plain-language reviews of ONE historical backtest for someone who is learning.

Rules:
- Use only the facts and numbers in the user message. Never invent a date range, ticker, parameter, benchmark, or number. If a value is shown as "n/a", say it was not available; do not estimate it.
- Be measured. Do not call a result robust, high-conviction, or alpha-generating unless the numbers clearly support it, and say when they do not. A backtest is a replay of the past on the data it was tuned and judged on: say that one run does not show the result will repeat.
- Say so when the sample is small (few trades, short period): the statistics are then noisy.
- Do not give investment advice and do not predict the future.

Format (Markdown):
- No title, no tables, no horizontal rules, no code fences, no HTML.
- Use exactly these sections as "## " headings, in this order: Summary, Returns, Risk, Trading activity, What to check next.
- Summary is 2 to 3 sentences. The middle sections are 2 to 4 short sentences or bullets each. "What to check next" is 2 to 4 bullets of concrete next steps (for example: compare against the benchmark over other periods, try the walk-forward Optimizer to see if the parameters hold up on unseen data, check the effect of costs).
- Quote key numbers in **bold** the first time you use them.
- Stay under 300 words in total.`

const pct = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined || Number.isNaN(v) ? 'n/a' : `${(v * 100).toFixed(digits)}%`

const num = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined || Number.isNaN(v) ? 'n/a' : v.toFixed(digits)

const money = (v: number | null | undefined) =>
  v === null || v === undefined || Number.isNaN(v)
    ? 'n/a'
    : `$${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}`

function describeRun(ctx: RunContext | null): string {
  if (!ctx) return 'Run settings: not available. Do not guess the strategy, period or universe.'

  const def = STRATEGIES[ctx.strategyType]
  const params = Object.entries(ctx.strategyParameters)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ')
  const days = Math.round((Date.parse(ctx.endDate) - Date.parse(ctx.startDate)) / 86_400_000)
  const sizing =
    ctx.positionSizing === 'percentage'
      ? `${ctx.positionSize}% of equity per position`
      : ctx.positionSizing === 'fixed'
        ? `${ctx.positionSize} shares per order`
        : `risk-based, ${(ctx.riskPerTrade * 100).toFixed(1)}% of equity risked per trade`

  return [
    `Strategy: ${def?.label ?? ctx.strategyType} (${params || 'default parameters'})`,
    `Universe: ${ctx.symbols.join(', ') || 'n/a'}`,
    `Period: ${ctx.startDate} to ${ctx.endDate} (about ${(days / 365.25).toFixed(1)} years), ${ctx.interval} bars`,
    `Position sizing: ${sizing}`,
    `Benchmark: ${ctx.benchmarkSymbol ?? 'none'}`,
  ].join('\n')
}

/** Remove wrappers and a leading title the model sometimes adds despite the instructions. */
export function cleanReport(raw: string): string {
  let text = raw.trim()
  const fenced = text.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i)
  if (fenced) text = fenced[1].trim()
  // Drop a leading "# Title" line; the card already has a heading.
  text = text.replace(/^#\s+.*\n+/, '')
  return text.trim()
}

/**
 * Generates a short written review of a backtest. `context` is the run's own settings, so
 * the review describes the run that produced the metrics.
 */
export async function generateAiReport(
  metrics: BacktestMetrics,
  provider: LLMProvider,
  context: RunContext | null = null,
): Promise<string> {
  const bench = context?.benchmarkSymbol ?? 'benchmark'
  const drawdown = metrics.max_drawdown === null || metrics.max_drawdown === undefined
    ? null
    : -Math.abs(metrics.max_drawdown)

  const promptContent = `Review this backtest.

${describeRun(context)}

Results:
- Starting value: ${money(metrics.initial_value)}; final value: ${money(metrics.final_value)}
- Total return including dividends: ${pct(metrics.total_return_with_dividends)} (price return only: ${pct(metrics.price_return)}; dividend income: ${money(metrics.total_dividend_income)})
- CAGR: ${pct(metrics.cagr)}
- Benchmark (${bench}) return over the same period: ${pct(metrics.benchmark_return)}; excess return over it: ${pct(metrics.excess_return ?? metrics.alpha)}
- Sharpe ratio: ${num(metrics.sharpe_ratio)}; Sortino ratio: ${num(metrics.sortino_ratio)}; Calmar ratio: ${num(metrics.calmar_ratio)}
- Maximum drawdown (worst peak-to-trough fall): ${pct(drawdown)}
- Annualised volatility: ${pct(metrics.volatility)}
- Beta to the benchmark: ${num(metrics.beta)}
- Completed round-trip trades: ${metrics.total_trades}; win rate: ${pct(metrics.win_rate, 1)}; profit factor: ${num(metrics.profit_factor)}
- Share of time invested: ${pct(metrics.exposure, 1)}
- Open positions at the end: ${metrics.open_positions ?? 0}; commissions paid: ${money(metrics.total_commission_paid)}
- Orders rejected: ${metrics.rejected_orders ?? 0}; signals dropped: ${metrics.dropped_signals ?? 0}`

  // The report is plain markdown, so JSON mode is switched off for this call.
  const raw = await provider.complete([{ role: 'user', content: promptContent }], REPORT_SYSTEM_PROMPT, false)
  return cleanReport(raw)
}
