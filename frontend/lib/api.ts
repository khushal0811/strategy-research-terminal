/**
 * Pull a readable message out of a failed backend response. FastAPI returns `detail` as a
 * string, a list of validation errors ({msg}), or {valid: false, errors: [...]}.
 */
export async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json()
    const detail = data?.detail
    if (Array.isArray(detail)) return detail.map((e: any) => e.msg).join(', ')
    if (typeof detail === 'string') return detail
    if (detail?.errors) return detail.errors.join(' ')
  } catch {
    // Non-JSON response
  }
  return fallback
}
