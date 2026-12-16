'use client'

import React, { useState } from 'react'
import { useAuthStore } from '@/store/authStore'
import { signInWithOAuth, type OAuthProvider } from '@/hooks/useAuth'
import { supabaseConfigured } from '@/lib/supabaseClient'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card'
import { TrendingUp, AlertCircle } from 'lucide-react'

function GitHubMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden fill="currentColor">
      <path d="M12 .5A11.5 11.5 0 0 0 .5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.34-1.3-1.7-1.3-1.7-1.06-.72.08-.7.08-.7 1.17.08 1.79 1.2 1.79 1.2 1.04 1.79 2.73 1.27 3.4.97.1-.75.4-1.27.73-1.56-2.55-.29-5.24-1.28-5.24-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.12 3.05.74.81 1.18 1.84 1.18 3.1 0 4.43-2.69 5.41-5.25 5.69.41.36.78 1.06.78 2.14v3.17c0 .31.2.67.8.56A11.5 11.5 0 0 0 23.5 12 11.5 11.5 0 0 0 12 .5z" />
    </svg>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.4a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.6-5.2 3.6-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.6V6.7H1.4a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.7l4 3.1C6.3 6.9 8.9 4.8 12 4.8z" />
    </svg>
  )
}

export default function LoginPage() {
  const { ready, accessToken } = useAuthStore()
  const [pending, setPending] = useState<OAuthProvider | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Already signed in? Go straight to the terminal.
  React.useEffect(() => {
    useAuthStore.getState().hydrate()
  }, [])

  React.useEffect(() => {
    if (ready && accessToken) window.location.replace('/terminal')
  }, [ready, accessToken])

  const handleSignIn = async (provider: OAuthProvider) => {
    setError(null)
    setPending(provider)
    try {
      await signInWithOAuth(provider)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed')
      setPending(null)
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background overflow-hidden selection:bg-primary selection:text-primary-foreground">
      <div className="absolute inset-0 z-0 bg-radial-gradient">
        <div className="absolute top-[20%] left-[20%] w-[300px] h-[300px] rounded-full bg-primary/10 blur-[100px] pointer-events-none" />
        <div className="absolute bottom-[20%] right-[20%] w-[400px] h-[400px] rounded-full bg-emerald-500/5 blur-[120px] pointer-events-none" />
      </div>

      <div className="relative z-10 w-full max-w-md px-4">
        <div className="flex flex-col items-center mb-6">
          <div className="bg-primary/10 border border-primary/30 p-2.5 rounded-lg mb-2">
            <TrendingUp className="h-6 w-6 text-primary" />
          </div>
          <h1 className="text-xl font-extrabold tracking-wider font-sans uppercase">
            Strategy Research Terminal
          </h1>
          <p className="text-[10px] text-muted-foreground font-mono uppercase tracking-widest mt-1">
            Quantitative Backtesting Engine
          </p>
        </div>

        <Card className="border border-border/80 bg-card/60 backdrop-blur-md shadow-2xl">
          <CardHeader className="space-y-1">
            <CardTitle className="text-lg font-bold">Sign in</CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Continue with a provider to save and reload your backtests
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {error && (
              <div className="flex items-center space-x-2 rounded-md bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {!supabaseConfigured && (
              <div className="flex items-start space-x-2 rounded-md bg-amber-500/10 border border-amber-500/20 p-3 text-xs text-amber-500">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Sign-in is not configured. Set NEXT_PUBLIC_SUPABASE_URL and
                  NEXT_PUBLIC_SUPABASE_ANON_KEY.
                </span>
              </div>
            )}

            <Button
              variant="outline"
              className="w-full justify-center gap-2 font-semibold"
              disabled={pending !== null || !supabaseConfigured}
              onClick={() => handleSignIn('google')}
            >
              <GoogleMark />
              {pending === 'google' ? 'Redirecting...' : 'Continue with Google'}
            </Button>

            <Button
              variant="outline"
              className="w-full justify-center gap-2 font-semibold"
              disabled={pending !== null || !supabaseConfigured}
              onClick={() => handleSignIn('github')}
            >
              <GitHubMark />
              {pending === 'github' ? 'Redirecting...' : 'Continue with GitHub'}
            </Button>
          </CardContent>
          <CardFooter>
            <p className="text-[11px] text-center text-muted-foreground w-full">
              You can keep using the terminal without signing in. Signing in saves your runs.
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}
