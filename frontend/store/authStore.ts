import { create } from 'zustand'
import { supabase } from '@/lib/supabaseClient'

export interface AuthUser {
  id: string
  email: string | null
  name: string | null
  avatar_url: string | null
  commission_model: string
  commission_value: number
  slippage_bps: number
}

interface AuthState {
  accessToken: string | null
  user: AuthUser | null
  ready: boolean
  /** True while a sign-out is in flight. Guards against a late auth event
   *  re-setting the token and bouncing the user straight back in. */
  signingOut: boolean

  setUser: (user: AuthUser | null) => void
  logout: () => Promise<void>
  hydrate: () => void
}

let subscribed = false

export const useAuthStore = create<AuthState>((set) => ({
  // Start as null. The Supabase session is read on client mount, because
  // Zustand initialises during SSR in the App Router where window is undefined.
  accessToken: null,
  user: null,
  ready: false,
  signingOut: false,

  setUser: (user) => set({ user }),

  // Must be awaited by the caller: navigating before the session is actually gone
  // lets the login page see a live session and sign the user straight back in.
  logout: async () => {
    set({ signingOut: true })
    try {
      await supabase.auth.signOut()
    } catch {
      // Network failure, or the session was already gone. Drop the local session so
      // the user is never stuck half signed out.
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    } finally {
      set({ accessToken: null, user: null, signingOut: false })
    }
  },

  // Called once on client mount. Keeps the token fresh, since Supabase refreshes
  // it in the background and every API call reads it from this store.
  hydrate: () => {
    if (typeof window === 'undefined') return

    supabase.auth.getSession().then(({ data }) => {
      set({ accessToken: data.session?.access_token ?? null, ready: true })
    })

    if (!subscribed) {
      subscribed = true
      supabase.auth.onAuthStateChange((_event, session) => {
        // Ignore events fired while signing out, so a late refresh cannot
        // restore the token we just cleared.
        if (useAuthStore.getState().signingOut) return
        set({ accessToken: session?.access_token ?? null, ready: true })
      })
    }
  },
}))
