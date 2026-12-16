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

  setUser: (user: AuthUser | null) => void
  logout: () => void
  hydrate: () => void
}

let subscribed = false

export const useAuthStore = create<AuthState>((set) => ({
  // Start as null. The Supabase session is read on client mount, because
  // Zustand initialises during SSR in the App Router where window is undefined.
  accessToken: null,
  user: null,
  ready: false,

  setUser: (user) => set({ user }),

  logout: () => {
    // Clear the Supabase session as well as the local state.
    void supabase.auth.signOut().catch(() => {})
    set({ accessToken: null, user: null })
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
        set({ accessToken: session?.access_token ?? null, ready: true })
      })
    }
  },
}))
