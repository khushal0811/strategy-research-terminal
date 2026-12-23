'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { AlertCircle, ArrowRight, CheckCircle2, TrendingUp } from 'lucide-react'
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

const POINTS = [
  {
    title: 'Pick a strategy and set its parameters',
    body: 'Choose one of ten built-in strategies and type its parameters yourself. Every field is checked as you type, and the engine runs exactly what you enter.',
  },
  {
    title: 'Replay history one bar at a time',
    body: 'The engine sees prices in order, fills orders at the next open, and includes commission and slippage. Results stream in as it runs.',
  },
  {
    title: 'Check it with walk-forward optimization',
    body: 'Give each parameter a list of values. The optimizer picks the best on a train window, then scores it on the test window that follows, so you can see how much of the result is overfitting.',
  },
  {
    title: 'Keep your runs',
    body: 'Sign in to save backtests and optimizations and reopen them later. Guests can run everything, but nothing is saved.',
  },
]

export default function AccessScreen() {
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

  // Already signed in: skip this screen and go straight to the terminal.
  React.useEffect(() => {
    if (ready && accessToken && !signingOut) window.location.replace('/terminal')
  }, [ready, accessToken, signingOut])

  const switchMode = (next: Mode) => {
    setMode(next)
    setError(null)
    setNotice(null)
  }

  const handleOAuth = async (provider: OAuthProvider) => {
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
          setNotice('Account created. Check your email to confirm it, then sign in.')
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
  const labelClass = 'text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground'

  return (
    <div className="relative min-h-screen flex flex-col overflow-hidden bg-background text-foreground">
      {/* The portfolio's aurora background */}
      <div className="aurora" aria-hidden>
        <div className="aurora__layer" />
      </div>
      <div className="aurora-fade" aria-hidden />

      <header className="relative z-10 flex items-center justify-between border-b border-border/80 bg-background/80 px-6 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="rounded-md border border-primary/30 bg-primary/10 p-1.5">
            <TrendingUp className="h-4 w-4 text-primary" />
          </div>
          <span className="font-bold tracking-tight">Strategy Research Terminal</span>
          <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">
            Backtesting for people interested in trading
          </span>
        </div>
        <a
          href="https://github.com/khushal0811/strategy-research-platform"
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
        >
          Source on GitHub
        </a>
      </header>

      <main className="relative z-10 flex flex-1 items-center px-6 py-12">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
          {/* Left: what it is */}
          <section>
            <p className="flex items-center gap-2 text-[13px]">
              <span className="h-2 w-2 rounded-full bg-primary" aria-hidden />
              <span className="font-semibold text-foreground">Sign in</span>
              <span className="text-muted-foreground">(or go straight to the terminal)</span>
            </p>
            <h1 className="mt-4 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              Test a trading idea against history.
            </h1>
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Pick a strategy, set its parameters, run it on historical prices, and watch the equity
              curve, trades and metrics fill in live. Then test whether the parameters hold up on
              data they were not tuned on. A learning project, not financial advice.
            </p>

            <ol className="mt-8 max-w-xl space-y-3">
              {POINTS.map((point, i) => (
                <li
                  key={point.title}
                  className="flex gap-4 rounded-md border border-border/80 bg-card/60 p-4"
                >
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-primary/30 bg-primary/10 font-mono text-[10px] text-primary">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <h2 className="text-sm font-semibold">{point.title}</h2>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{point.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* Right: access card */}
          <section className="w-full max-w-md justify-self-center rounded-lg border border-border/80 bg-card/80 p-6 shadow-xl backdrop-blur lg:justify-self-end">
            {mode !== 'reset' ? (
              <div className="grid grid-cols-2 rounded-md border border-border/80 bg-muted/40 p-1" role="tablist">
                {(['signin', 'signup'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={mode === tab}
                    onClick={() => switchMode(tab)}
                    className={`rounded px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors ${
                      mode === tab
                        ? 'bg-background text-primary shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab === 'signin' ? 'Sign In' : 'Create Account'}
                  </button>
                ))}
              </div>
            ) : (
              <div>
                <h2 className="text-lg font-bold">Reset password</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  We will email you a link to set a new password.
                </p>
              </div>
            )}

            <div className="mt-5 space-y-4">
              {!supabaseConfigured && (
                <div className="flex items-start gap-2 rounded-md border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-500">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Sign-in is not configured here. Set NEXT_PUBLIC_SUPABASE_URL and
                    NEXT_PUBLIC_SUPABASE_ANON_KEY. You can still continue as a guest.
                  </span>
                </div>
              )}
              {error && (
                <div className="flex items-center gap-2 rounded-md border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {notice && (
                <div className="flex items-center gap-2 rounded-md border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-500">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}

              {mode !== 'reset' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      className="justify-center gap-2 font-semibold"
                      disabled={busy || !supabaseConfigured}
                      onClick={() => handleOAuth('google')}
                    >
                      <GoogleMark />
                      {pending === 'google' ? 'Redirecting...' : 'Google'}
                    </Button>
                    <Button
                      variant="outline"
                      className="justify-center gap-2 font-semibold"
                      disabled={busy || !supabaseConfigured}
                      onClick={() => handleOAuth('github')}
                    >
                      <GitHubMark />
                      {pending === 'github' ? 'Redirecting...' : 'GitHub'}
                    </Button>
                  </div>

                  <div className="relative py-1">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t border-border/70" />
                    </div>
                    <div className="relative flex justify-center">
                      <span className="bg-card px-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                        or with email
                      </span>
                    </div>
                  </div>
                </>
              )}

              <form onSubmit={handlePassword} className="space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor="access-email" className={labelClass}>
                    Email address
                  </label>
                  <Input
                    id="access-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                {mode !== 'reset' && (
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between">
                      <label htmlFor="access-password" className={labelClass}>
                        Password
                      </label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => switchMode('reset')}
                          className="text-[11px] text-muted-foreground hover:text-primary hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <Input
                      id="access-password"
                      type="password"
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                    />
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full font-semibold"
                  disabled={busy || !supabaseConfigured}
                >
                  {pending === 'password'
                    ? mode === 'signin'
                      ? 'Signing in...'
                      : mode === 'signup'
                        ? 'Creating account...'
                        : 'Sending...'
                    : mode === 'signin'
                      ? 'Sign in to the terminal'
                      : mode === 'signup'
                        ? 'Create account'
                        : 'Send reset link'}
                </Button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="w-full text-center text-xs text-primary hover:underline"
                  >
                    Back to sign in
                  </button>
                )}
              </form>

              <div className="border-t border-border/70 pt-4 text-center text-xs text-muted-foreground">
                Or explore without signing in:{' '}
                <Link
                  href="/terminal"
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                >
                  Continue as Guest <ArrowRight className="h-3 w-3" />
                </Link>
                <p className="mt-2 text-[11px] leading-relaxed">
                  Guests can run backtests and the optimizer. Signing in saves your runs and enables the AI features, which are limited to choosing a stock universe and writing the performance report.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
