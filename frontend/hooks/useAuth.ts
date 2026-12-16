import { supabase } from '@/lib/supabaseClient'

const API = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000'

export type OAuthProvider = 'google' | 'github'

/**
 * Starts the Supabase OAuth flow. The browser leaves for the provider and comes
 * back to /terminal with a session, which supabase-js picks up automatically.
 */
export async function signInWithOAuth(provider: OAuthProvider) {
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${window.location.origin}/terminal`,
    },
  })
  if (error) throw new Error(error.message)
}

export async function fetchMe(token: string) {
  const res = await fetch(`${API}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error('Not authenticated')
  return res.json()
}

export async function updateCosts(
  token: string,
  data: { commission_model: string; commission_value: number; slippage_bps: number }
) {
  const res = await fetch(`${API}/auth/costs`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  })
  if (!res.ok) throw new Error('Failed to update costs')
  return res.json()
}
