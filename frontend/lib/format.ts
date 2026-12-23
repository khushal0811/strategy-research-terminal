/** Number formatting shared by the optimizer views. */

export function fmtObjective(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return 'n/a'
  return v.toFixed(digits)
}

export function fmtPct(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return 'n/a'
  const pct = v * 100
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(digits)}%`
}

export function fmtParams(params: Record<string, number | string>): string {
  return Object.entries(params)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ')
}

export function signClass(v: number | null | undefined): string {
  if (v === null || v === undefined) return 'text-muted-foreground'
  return v >= 0 ? 'text-emerald-500' : 'text-destructive'
}
