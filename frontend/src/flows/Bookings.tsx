import { useEffect, useState } from 'react'
import type { Session } from '../types'
import { errorMessage, request, type Booking } from './api'
import { canCancel, money, showTime } from './tickets'
import { CalendarLink } from './CalendarLink'

export function Bookings({ session, onRefresh, onClose }: { session: Session; onRefresh: () => void; onClose: () => void }) {
  const [items, setItems] = useState<Booking[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [cancelError, setCancelError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    request<Booking[]>('/bookings/me', { token: session.access_token, signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setItems(result) })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [session.access_token, revision])

  async function cancel(id: number) {
    if (busyId !== null) return
    setBusyId(id)
    setCancelError('')
    try {
      const result = await request<Booking>(`/bookings/${id}/cancel`, { method: 'POST', token: session.access_token })
      setItems(prev => prev.map(item => item.id === result.id ? result : item))
      setConfirmId(null)
      onRefresh()
    } catch (err) {
      setCancelError(errorMessage(err))
      setRevision(n => n + 1)
    } finally {
      setBusyId(null)
    }
  }

  return <section className="af-body">
    <h2 id="af-title">My bookings</h2>
    <p className="af-subtitle">{session.user.name}’s event tickets</p>
    {loading && <p role="status">Loading tickets…</p>}
    {error && <div role="alert" className="af-error">{error} <button className="af-link" onClick={() => setRevision(n => n + 1)}>Try again</button></div>}
    {!loading && !error && !items.length && <div className="af-empty">
      <h3>No bookings yet</h3><p>Your confirmed and cancelled tickets will appear here.</p>
      <button className="af-primary" onClick={onClose}>Explore events</button>
    </div>}
    {cancelError && <p className="af-error" role="alert">{cancelError}</p>}
    <div className="af-book-list">{items.map(item => <article className="af-ticket" key={item.id}>
      <div className="af-ticket-top"><span className="af-kicker">Booking #{String(item.id).padStart(5, '0')}</span>
        <span className={'af-status ' + item.status}>{item.status}</span></div>
      <h3>{item.event.name}</h3><p>{showTime(item.event.starts_at)}<br />{item.event.venue}</p>
      <CalendarLink booking={item} />
      <div className="af-ticket-bottom"><div><strong>{item.tickets} × {money(item.unit_price_paise)}</strong>
        <small>Total {money(item.total_price_paise)}</small></div>
        {canCancel(item) && confirmId !== item.id && <button className="af-secondary" disabled={busyId !== null}
          onClick={() => { setConfirmId(item.id); setCancelError('') }}>Cancel booking</button>}
      </div>
      {confirmId === item.id && canCancel(item) && <div className="af-verification">
        <p>Cancel this booking and release {item.tickets === 1 ? 'your ticket' : 'all ' + item.tickets + ' tickets'}?</p>
        <div className="af-actions"><button className="af-secondary" disabled={busyId !== null} onClick={() => setConfirmId(null)}>Keep booking</button>
          <button className="af-danger" disabled={busyId !== null} onClick={() => cancel(item.id)}>{busyId === item.id ? 'Cancelling…' : 'Yes, cancel'}</button></div>
      </div>}
    </article>)}</div>
  </section>
}
