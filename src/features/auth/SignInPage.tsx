import { useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { ErrorText } from '@/components/ErrorText'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { useAuth } from './AuthProvider'

/** Only allow same-site paths as the post-sign-in destination. */
function safeNext(value: string | null): string {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : '/'
}

export function SignInPage() {
  const { session } = useAuth()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const redirectTo = `${window.location.origin}${next}`

  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  if (session) return <Navigate to={next} replace />

  const google = async () => {
    setError(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    })
    if (error) setError(error)
  }

  const magicLink = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo },
    })
    setBusy(false)
    if (error) setError(error)
    else setSent(true)
  }

  return (
    <main className="mx-auto flex min-h-svh max-w-sm flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Expense Split</h1>
        <p className="text-muted-foreground">
          Split trips and flat bills with friends. No limits, no ads.
        </p>
      </div>

      <Button size="lg" onClick={google}>
        Continue with Google
      </Button>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>

      {sent ? (
        <p>
          Check <strong>{email}</strong> for a sign-in link.
        </p>
      ) : (
        <form onSubmit={magicLink} className="flex flex-col gap-2">
          <Input
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" variant="outline" disabled={busy}>
            {busy ? 'Sending…' : 'Email me a sign-in link'}
          </Button>
        </form>
      )}

      <ErrorText error={error} />
    </main>
  )
}
