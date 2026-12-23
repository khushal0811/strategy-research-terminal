// Metrics the walk-forward optimizer can maximise. Each is a field of the engine's
// MetricsResult (engine/metrics.py); the backend rejects anything else.
export const OBJECTIVES: { value: string; label: string }[] = [
  { value: 'sharpe_ratio', label: 'Sharpe ratio' },
  { value: 'sortino_ratio', label: 'Sortino ratio' },
  { value: 'calmar_ratio', label: 'Calmar ratio' },
  { value: 'total_return', label: 'Total return' },
  { value: 'cagr', label: 'CAGR' },
  { value: 'profit_factor', label: 'Profit factor' },
  { value: 'win_rate', label: 'Win rate' },
  { value: 'alpha', label: 'Alpha vs benchmark' },
]

export function objectiveLabel(value: string): string {
  return OBJECTIVES.find((o) => o.value === value)?.label ?? value
}
