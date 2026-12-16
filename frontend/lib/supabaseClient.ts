import { createClient } from '@supabase/supabase-js'

const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const rawAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

/**
 * True when the Supabase environment variables are present. The login page checks
 * this so a missing key shows a clear message instead of a broken sign-in button.
 */
export const supabaseConfigured = Boolean(rawUrl && rawAnonKey)

if (!supabaseConfigured) {
  console.warn(
    '[auth] NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set. ' +
    'Sign-in is disabled. Add them to .env.local locally and to the Vercel project.'
  )
}

// Fall back to a placeholder so the app still builds and renders without the keys.
export const supabase = createClient(
  rawUrl || 'https://placeholder.supabase.co',
  rawAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,      // keep the session across reloads
      autoRefreshToken: true,    // refresh the access token before it expires
      detectSessionInUrl: true,  // pick up the session after the OAuth redirect
    },
  }
)
