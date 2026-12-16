'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabaseClient'
import { useAuthStore } from '@/store/authStore'
import { updatePassword } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card'
import { TrendingUp, AlertCircle, CheckCircle2, Lock } from 'lucide-react'

/**
 * Landing page for the link in the reset email. Supabase puts a recovery session in
 * the URL, which supabase-js picks up automatically. The user then sets a new
 * password and is sent to the terminal.
 */
export default function ResetPasswordPage() {
  const [checking, setChecking] = useState(true)
  const [hasSession, setHasSession] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [pending, setPending] = useState(false)

  React.useEffect(() => {
    useAuthStore.getState().hydrate()

    // The session may arrive a moment after load, so give it a short window.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setHasSession(true)
        setChecking(false)
      }
    })
    const timer = setTimeout(() => {
      supabase.auth.getSession().then(({ data }) => {
        setHasSession(Boolean(data.session))
        setChecking(false)
      })
    }, 1200)

    return () => {
      clearTimeout(timer)
      sub.subscription.unsubscribe()
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password !== confirm) {
      setError('The two passwords do not match')
      return
    }
    setPending(true)
    try {
      await updatePassword(password)
      setDone(true)
      setTimeout(() => window.location.replace('/terminal'), 1500)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the password')
    } finally {
      setPending(false)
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
        </div>

        <Card className="border border-border/80 bg-card/60 backdrop-blur-md shadow-2xl">
          <CardHeader className="space-y-1">
            <CardTitle className="text-lg font-bold">Set a new password</CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Choose a password you have not used here before
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {checking && (
              <p className="text-xs text-muted-foreground">Checking your reset link...</p>
            )}

            {!checking && !hasSession && (
              <div className="flex items-start space-x-2 rounded-md bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  This reset link is invalid or has expired. Request a new one from the
                  sign-in page.
                </span>
              </div>
            )}

            {done && (
              <div className="flex items-center space-x-2 rounded-md bg-emerald-500/10 border border-emerald-500/20 p-3 text-xs text-emerald-500">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Password updated. Taking you to the terminal...</span>
              </div>
            )}

            {error && (
              <div className="flex items-center space-x-2 rounded-md bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {!checking && hasSession && !done && (
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    New password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
                    <Input
                      type="password"
                      autoComplete="new-password"
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      className="pl-9"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    Confirm new password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
                    <Input
                      type="password"
                      autoComplete="new-password"
                      placeholder="Type it again"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      required
                      minLength={6}
                      className="pl-9"
                    />
                  </div>
                </div>

                <Button type="submit" className="w-full font-semibold" disabled={pending}>
                  {pending ? 'Updating...' : 'Update password'}
                </Button>
              </form>
            )}
          </CardContent>

          <CardFooter className="justify-center">
            <Link href="/login" className="text-xs text-primary hover:underline font-semibold">
              Back to sign in
            </Link>
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}
