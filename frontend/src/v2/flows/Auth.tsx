import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Session } from '../../types'
import { Button, Input, cardClass, errorClass, fieldClass } from '../../ui'
import { errorMessage, request } from '../../flows/api'

export function Auth({ onSession }: { onSession: (session: Session) => void }) {
  const [register, setRegister] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<{ email?: string; password?: string; name?: string }>({})
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  function mode(value: boolean) {
    setRegister(value)
    setError('')
    setFields({})
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setError('')
    const values = new FormData(e.currentTarget)
    const name = String(values.get('name') || '').trim()
    const email = String(values.get('email')).trim()
    const password = String(values.get('password') || '')
    const invalid = {
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : 'Enter a valid email address.',
      password: password.length < 8 ? 'Use at least 8 characters.' : undefined,
      name: register && !name ? 'Enter your name.' : undefined,
    }
    setFields(invalid)
    if (Object.values(invalid).some(Boolean)) return

    setBusy(true)
    const controller = new AbortController()
    pending.current = controller
    try {
      const session = await request<Session>(register ? '/auth/register' : '/auth/login', {
        method: 'POST', signal: controller.signal, data: { email, password, ...(register ? { name } : {}) },
      })
      if (!controller.signal.aborted) onSession(session)
    } catch (err) {
      if (!controller.signal.aborted) setError(errorMessage(err))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <section className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
    <div className="relative isolate flex min-h-36 flex-col justify-between overflow-hidden bg-ink-950 px-5 py-7 text-white lg:min-h-screen lg:p-16">
      <img src="/images/hero.jpg" alt="" className="absolute inset-0 -z-20 h-full w-full object-cover"/>
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/55 to-black/40"/>
      <Link to="/" className="inline-flex w-fit items-center gap-2 font-display text-display-sm font-extrabold"><img src="/mark.svg" alt="" width="36" height="36"/> afterhours.</Link>
      <p className="mt-6 max-w-[10ch] font-display text-display-md font-extrabold uppercase lg:text-display-xl">Your seat for after dark.</p>
    </div>
    <div className="relative grid place-items-center px-4 pb-10 pt-16 sm:p-14 sm:pt-20">
      <Link to="/" className="absolute right-5 top-5 inline-flex items-center gap-2 text-body-sm font-semibold text-fg-muted sm:right-10 sm:top-8"><ArrowLeft size={15}/> Back to events</Link>
      <div className={cardClass + ' w-full max-w-[450px] rounded-stub p-5 shadow-xl sm:p-9'}>
        <div className="mb-7 grid grid-cols-2 gap-1 border border-line bg-surface-sunken p-1">
          {([false, true] as const).map(value => <button key={String(value)} type="button" disabled={busy} aria-pressed={register === value}
            className={'px-2 py-2.5 text-body-sm font-bold ' + (register === value ? 'bg-surface-inverse text-fg-inverse' : 'text-fg-muted')} onClick={() => mode(value)}>
            {value ? 'Create an account' : 'Use existing account'}
          </button>)}
        </div>
        <h1 className="font-display text-display-md font-extrabold uppercase">{register ? 'Create an account' : 'Welcome back'}</h1>
        <p className="mb-6 mt-2 text-fg-muted">{register ? 'Save your favourites and book events.' : 'Sign in to book, save and manage your tickets.'}</p>
        <form onSubmit={submit} noValidate className="grid gap-4">
          {register && <div><Input label="Your name" name="name" autoComplete="name" required maxLength={120} aria-invalid={Boolean(fields.name)} aria-describedby={fields.name ? 'name-error' : undefined}/>
            {fields.name && <p id="name-error" className="mt-1 text-body-sm text-danger">{fields.name}</p>}</div>}
          <div><Input label="Email address" type="email" name="email" autoComplete="email" required maxLength={254} aria-invalid={Boolean(fields.email)} aria-describedby={fields.email ? 'email-error' : undefined}/>
            {fields.email && <p id="email-error" className="mt-1 text-body-sm text-danger">{fields.email}</p>}</div>
          <div><label htmlFor="auth-password" className="text-body-sm font-medium">Password</label>
            <div className="relative mt-1.5"><input className={fieldClass + ' pr-11'} id="auth-password" key={register ? 'new' : 'existing'} type={showPassword ? 'text' : 'password'} name="password" autoComplete={register ? 'new-password' : 'current-password'} required
              aria-invalid={Boolean(fields.password)} aria-describedby={fields.password || register ? 'password-help' : undefined}/>
              <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-fg-muted" onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div>
            {(fields.password || register) && <p id="password-help" className={'mt-1 text-body-sm ' + (fields.password ? 'text-danger' : 'text-fg-muted')}>{fields.password || 'Use at least 8 characters.'}</p>}
          </div>
          {error && <p className={errorClass} role="alert">{error}</p>}
          <Button className="min-h-14 w-full" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</Button>
        </form>
      </div>
    </div>
  </section>
}
