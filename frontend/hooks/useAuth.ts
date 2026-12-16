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

/**
 * Email and password sign-in. The session is stored by Supabase and picked up by
 * the auth store, so callers only need to handle errors.
 */
export async function signInWithPassword(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw new Error(error.message)
}

/**
 * Creates an account with email and password. Returns whether the user still needs
 * to confirm their email before they get a session.
 */
export async function signUpWithPassword(email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Where the confirmation email sends the user. It must be listed under
      // Authentication -> URL Configuration -> Redirect URLs in Supabase.
      emailRedirectTo: `${window.location.origin}/terminal`,
    },
  })
  if (error) throw new Error(error.message)
  return { needsConfirmation: !data.session }
}

/**
 * Sends a password reset email. The link in that email returns to /reset-password,
 * which must be listed under Authentication -> URL Configuration -> Redirect URLs.
 */
export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  })
  if (error) throw new Error(error.message)
}

/** Sets a new password for the user in the current (recovery) session. */
export async function updatePassword(newPassword: string) {
  const { error } = await supabase.auth.updateUser({ password: newPassword })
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
