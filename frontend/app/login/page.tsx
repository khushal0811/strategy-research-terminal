'use client'

import React, { useState } from 'react'
import { useAuthStore } from '@/store/authStore'
import {
  signInWithOAuth,
  signInWithPassword,
  signUpWithPassword,
  requestPasswordReset,
  type OAuthProvider,
} from '@/hooks/useAuth'
import { supabaseConfigured } from '@/lib/supabaseClient'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card'
import { TrendingUp, AlertCircle, CheckCircle2, Lock, Mail } from 'lucide-react'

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

function GitHubMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden fill="currentColor">
      <path d="M12 .5A11.5 11.5 0 0 0 .5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.34-1.3-1.7-1.3-1.7-1.06-.72.08-.7.08-.7 1.17.08 1.79 1.2 1.79 1.2 1.04 1.79 2.73 1.27 3.4.97.1-.75.4-1.27.73-1.56-2.55-.29-5.24-1.28-5.24-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.12 3.05.74.81 1.18 1.84 1.18 3.1 0 4.43-2.69 5.41-5.25 5.69.41.36.78 1.06.78 2.14v3.17c0 .31.2.67.8.56A11.5 11.5 0 0 0 23.5 12 11.5 11.5 0 0 0 12 .5z" />
    </svg>
  )
}

type Mode = 'signin' | 'signup' | 'reset'

export default function LoginPage() {
  const { ready, accessToken, signingOut } = useAuthStore()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState<OAuthProvider | 'password' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  React.useEffect(() => {
    useAuthStore.getState().hydrate()
  }, [])

  // Once a session exists, go to the terminal.
  React.useEffect(() => {
    if (ready && accessToken && !signingOut) window.location.replace('/terminal')
  }, [ready, accessToken, signingOut])

  const handleSignIn = async (provider: OAuthProvider) => {
    setError(null)
    setNotice(null)
    setPending(provider)
    try {
      await signInWithOAuth(provider)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed')
      setPending(null)
    }
  }

  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    setPending('password')
    try {
      if (mode === 'reset') {
        await requestPasswordReset(email)
        setNotice('If that email has an account, a reset link is on its way.')
        setMode('signin')
      } else if (mode === 'signin') {
        await signInWithPassword(email, password)
        // The auth store picks up the session and the effect above redirects.
      } else {
        const { needsConfirmation } = await signUpWithPassword(email, password)
        if (needsConfirmation) {
          setNotice('Account created. Check your email to confirm, then sign in.')
          setMode('signin')
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setPending(null)
    }
  }

  const busy = pending !== null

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
            <CardTitle className="text-lg font-bold">
              {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Reset password'}
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              {mode === 'reset'
                ? 'We will email you a link to set a new password'
                : 'Save and reload your backtests'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {!supabaseConfigured && (
              <div className="flex items-start space-x-2 rounded-md bg-amber-500/10 border border-amber-500/20 p-3 text-xs text-amber-500">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Sign-in is not configured. Set NEXT_PUBLIC_SUPABASE_URL and
                  NEXT_PUBLIC_SUPABASE_ANON_KEY.
                </span>
              </div>
            )}

            {error && (
              <div className="flex items-center space-x-2 rounded-md bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="flex items-center space-x-2 rounded-md bg-emerald-500/10 border border-emerald-500/20 p-3 text-xs text-emerald-500">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            {/* Email and password */}
            <form onSubmit={handlePassword} className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
                  <Input
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="pl-9"
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between">
                    <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => { setMode('reset'); setError(null); setNotice(null) }}
                        className="text-[11px] text-muted-foreground hover:text-primary hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
                    <Input
                      type="password"
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      className="pl-9"
                    />
                  </div>
                </div>
              )}

              <Button type="submit" className="w-full font-semibold" disabled={busy || !supabaseConfigured}>
                {pending === 'password'
                  ? mode === 'signin' ? 'Signing in...' : mode === 'signup' ? 'Creating account...' : 'Sending...'
                  : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
              </Button>
            </form>

            <div className="text-xs text-center text-muted-foreground">
              {mode === 'reset' ? (
                <>
                  Remembered it?{' '}
                  <button
                    type="button"
                    onClick={() => { setMode('signin'); setError(null); setNotice(null) }}
                    className="text-primary hover:underline font-semibold"
                  >
                    Back to sign in
                  </button>
                </>
              ) : mode === 'signin' ? (
                <>
                  No account?{' '}
                  <button
                    type="button"
                    onClick={() => { setMode('signup'); setError(null); setNotice(null) }}
                    className="text-primary hover:underline font-semibold"
                  >
                    Create one
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => { setMode('signin'); setError(null); setNotice(null) }}
                    className="text-primary hover:underline font-semibold"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>

            {mode !== 'reset' && (
            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border/70" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-card px-2 text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                  or
                </span>
              </div>
            </div>
            )}

            {/* Providers */}
            {mode !== 'reset' && (
            <div className="space-y-2">
              <Button
                variant="outline"
                className="w-full justify-center gap-2 font-semibold"
                disabled={busy || !supabaseConfigured}
                onClick={() => handleSignIn('google')}
              >
                <GoogleMark />
                {pending === 'google' ? 'Redirecting...' : 'Continue with Google'}
              </Button>

              <Button
                variant="outline"
                className="w-full justify-center gap-2 font-semibold"
                disabled={busy || !supabaseConfigured}
                onClick={() => handleSignIn('github')}
              >
                <GitHubMark />
                {pending === 'github' ? 'Redirecting...' : 'Continue with GitHub'}
              </Button>
            </div>
            )}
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
