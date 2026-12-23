'use client'

import React from 'react'
import { useAuthStore } from '@/store/authStore'
import { fetchMe } from '@/hooks/useAuth'

/**
 * Restores the signed-in user on a page that needs them (terminal, optimizer).
 *
 * Hydrating the tokens from localStorage MUST run before loading the profile. Without it
 * accessToken is null after every page refresh, which silently breaks the auth header on
 * the run requests, authenticated WebSocket connections (so nothing is saved), and AI
 * report persistence.
 */
export function useSessionBootstrap() {
  const { accessToken, setUser } = useAuthStore()

  React.useEffect(() => {
    useAuthStore.getState().hydrate()
  }, [])

  React.useEffect(() => {
    async function loadUser() {
      if (accessToken) {
        try {
          const u = await fetchMe(accessToken)
          setUser(u)
        } catch {
          // The API rejected the token. Drop the cached profile only; Supabase
          // refreshes the session on its own, and a full sign-out here would be
          // too aggressive for a transient failure.
          useAuthStore.getState().setUser(null)
        }
      }
    }
    loadUser()
  }, [accessToken, setUser])
}
