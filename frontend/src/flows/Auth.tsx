import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Session } from '../types'
import { errorMessage, request } from './api'

type Props = { onSession: (session: Session) => void }

export function Auth({ onSession }: Props) {
  const [register, setRegister] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    const values = new FormData(e.currentTarget)
    const controller = new AbortController()
    pending.current = controller
    try {
      const session = await request<Session>(register ? '/auth/register' : '/auth/login', {
        method: 'POST', signal: controller.signal,
        data: {
          email: String(values.get('email')).trim(), password: values.get('password'),
          ...(register ? { name: String(values.get('name')).trim() } : {}),
        },
      })
      if (!controller.signal.aborted) onSession(session)
    } catch (err) {
      if (!controller.signal.aborted) setError(errorMessage(err))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <section className="af-body">
    <h2 id="af-title">{register ? 'Create an account' : 'Sign in'}</h2>
    <p className="af-subtitle">Book events and keep your tickets in one place.</p>
    <form onSubmit={submit} className="af-form">
      {register && <label>Your name<input name="name" autoComplete="name" required maxLength={100} /></label>}
      <label>Email address<input type="email" name="email" autoComplete="email" required maxLength={254} /></label>
      <label>Password<input key={register ? 'new' : 'existing'} type="password" name="password"
        autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 8 : 1} required />
        {register && <small>Use at least 8 characters.</small>}
      </label>
      {error && <p className="af-error" role="alert">{error}</p>}
      <button className="af-primary" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
    </form>
    <p className="af-switch">{register ? 'Already have an account?' : 'New to Afterhours?'}{' '}
      <button type="button" disabled={busy} onClick={() => { setError(''); setRegister(!register) }}>
        {register ? 'Sign in' : 'Create an account'}
      </button>
    </p>
  </section>
}
