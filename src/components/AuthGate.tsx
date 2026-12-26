import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { approveUser, getProfile, getSession, listPendingUsers, rejectUser, signIn, signOut, signUp, type UserProfile } from '../lib/auth'
import './AuthGate.css'

export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [signupSent, setSignupSent] = useState(false)
  const [pendingUsers, setPendingUsers] = useState<UserProfile[]>([])

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false)
      return
    }
    void getSession().then((current) => setSession(current)).finally(() => setLoading(false))
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, current) => setSession(current))
    return () => subscription.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) {
      setProfile(null)
      setPendingUsers([])
      return
    }
    void getProfile(session.user).then(setProfile).catch((cause) => setError(cause instanceof Error ? cause.message : 'Profile could not be loaded.'))
  }, [session])

  useEffect(() => {
    if (profile?.role === 'admin') {
      void listPendingUsers().then(setPendingUsers).catch(() => setPendingUsers([]))
    }
  }, [profile])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setSignupSent(false)
    try {
      if (mode === 'signin') {
        await signIn(email, password)
      } else {
        await signUp(email, password, displayName)
        setSignupSent(true)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Authentication failed.')
    } finally {
      setBusy(false)
    }
  }

  async function updateRequest(userId: string, action: 'approve' | 'reject') {
    setBusy(true)
    try {
      if (action === 'approve') await approveUser(userId)
      else await rejectUser(userId)
      setPendingUsers(await listPendingUsers())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Access could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  if (!isSupabaseConfigured) {
    return <main className="auth-shell"><section className="auth-card"><h1>Supabase setup required</h1><p>Create a Supabase project, run the migration, and set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in Vercel.</p></section></main>
  }
  if (loading) return <main className="auth-shell"><section className="auth-card"><p>Loading account...</p></section></main>
  if (!session) {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <p className="auth-eyebrow">MYBUDGET</p>
          <h1>{mode === 'signin' ? 'Sign in' : 'Request access'}</h1>
          <p className="auth-lede">{mode === 'signin' ? 'Use your approved MyBudget account.' : 'Create an account. The administrator must approve access before you can enter.'}</p>
          {signupSent && <div className="auth-success">Request submitted. Check your email if confirmation is enabled, then wait for administrator approval.</div>}
          <form onSubmit={submit}>
            {mode === 'signup' && <label>Display name<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required /></label>}
            <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
            <label>Password<input type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
            {error && <p className="auth-error">{error}</p>}
            <button className="auth-primary" type="submit" disabled={busy}>{busy ? 'Please wait...' : mode === 'signin' ? 'Sign in' : 'Submit request'}</button>
          </form>
          <button className="auth-switch" type="button" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); setSignupSent(false) }}>
            {mode === 'signin' ? 'Need access? Request it' : 'Already have an account? Sign in'}
          </button>
        </section>
      </main>
    )
  }
  if (!profile) return <main className="auth-shell"><section className="auth-card"><p>Loading profile...</p><button type="button" className="auth-switch" onClick={() => void signOut()}>Sign out</button></section></main>
  if (profile.status === 'pending') return <main className="auth-shell"><section className="auth-card"><h1>Access pending</h1><p>Your request is waiting for administrator approval.</p><button type="button" className="auth-switch" onClick={() => void signOut()}>Sign out</button></section></main>
  if (profile.status !== 'approved') return <main className="auth-shell"><section className="auth-card"><h1>Access unavailable</h1><p>This account is {profile.status}.</p><button type="button" className="auth-switch" onClick={() => void signOut()}>Sign out</button></section></main>

  return (
    <>
      {profile.role === 'admin' && pendingUsers.length > 0 && (
        <aside className="access-banner" aria-label="Pending access requests">
          <strong>{pendingUsers.length} access request{pendingUsers.length === 1 ? '' : 's'} pending</strong>
          {pendingUsers.map((user) => (
            <div className="access-request" key={user.id}>
              <span>{user.display_name || user.email}<small>{user.email}</small></span>
              <button type="button" disabled={busy} onClick={() => void updateRequest(user.id, 'approve')}>Approve</button>
              <button type="button" className="access-reject" disabled={busy} onClick={() => void updateRequest(user.id, 'reject')}>Reject</button>
            </div>
          ))}
        </aside>
      )}
      {children}
      <button type="button" className="auth-signout" onClick={() => void signOut()}>Sign out</button>
    </>
  )
}
