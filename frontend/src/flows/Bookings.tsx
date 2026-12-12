import { useEffect, useState } from 'react'
import { Clock3, Ticket } from 'lucide-react'
import { Link } from 'react-router-dom'
import { eventDate, useClock } from '../EventCatalogue'
import { clockLabel, secondsLeft } from './tickets'
import { bookingTabs, priceLabel } from '../discovery'
import type { Session } from '../types'
import { Button, Card, Dialog, EmptyState, Skeleton, StatusBadge, Tabs, TicketStub, errorClass, pageTitle, pageWidth, primary, secondary } from '../ui'
import { errorMessage, leaveWaitlist, myWaitlist, request, type Booking, type WaitlistEntry } from './api'
import { CalendarLink } from './CalendarLink'

export function Bookings({ session, notify }: { session: Session; notify: (message: string) => void }) {
  const [items, setItems] = useState<Booking[]>([])
  const [entries, setEntries] = useState<WaitlistEntry[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [active, setActive] = useState<'upcoming' | 'past' | 'cancelled'>('upcoming')
  const [confirm, setConfirm] = useState<Booking | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const now = useClock()
  const token = session.access_token

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    Promise.all([request<Booking[]>('/bookings/me', { token, signal: controller.signal }), myWaitlist(token, controller.signal)])
      .then(([bookings, waitlist]) => { if (!controller.signal.aborted) { setItems(bookings); setEntries(waitlist) } })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token, revision])

  async function cancel(booking: Booking) {
    setBusy(true)
    setActionError('')
    try {
      const result = await request<Booking>(`/bookings/${booking.id}/cancel`, { method: 'POST', token })
      setItems(previous => previous.map(item => item.id === result.id ? result : item))
      setConfirm(null)
      setActive('cancelled')
      setRevision(n => n + 1)
      notify('Booking cancelled.')
    } catch (err) { setActionError(errorMessage(err)) }
    finally { setBusy(false) }
  }

  async function leave(entry: WaitlistEntry) {
    setBusy(true)
    setActionError('')
    try {
      await leaveWaitlist(entry.event.id, token)
      setEntries(previous => previous.filter(item => item.event.id !== entry.event.id))
      notify('You left the waitlist.')
    } catch (err) { setActionError(errorMessage(err)) }
    finally { setBusy(false) }
  }

  const groups = bookingTabs(items, now)
  const counts = [
    { value: 'upcoming', label: 'Upcoming · ' + groups.upcoming.length },
    { value: 'past', label: 'Past · ' + groups.past.length },
    { value: 'cancelled', label: 'Cancelled · ' + groups.cancelled.length },
  ] as const
  return <section className={pageWidth + ' py-10 sm:py-16'}>
    <h1 className={pageTitle}>My bookings</h1>
    <p className="mb-8 mt-3 text-fg-muted">Manage your tickets and waitlist entries.</p>
    <Tabs items={[...counts]} active={active} onChange={setActive}/>
    <div className="mt-6 grid gap-4">
      {loading ? <Skeleton label="Loading tickets"/> : error ? <p role="alert" className={errorClass}>{error} <button className="underline" onClick={() => setRevision(n => n + 1)}>Try again</button></p>
        : groups[active].length === 0 ? <EmptyState title={`No ${active} bookings`} icon={<Ticket/>}><Link className={primary} to="/">Explore events</Link></EmptyState>
        : groups[active].map(item => <TicketStub key={item.id} footer={<>
          <span><strong>{item.tickets} × {priceLabel(item.unit_price_paise)}</strong> · Total {priceLabel(item.total_price_paise)}</span>
          <div className="flex flex-wrap gap-2"><CalendarLink booking={item}/>
            {active === 'upcoming' && <Button variant="secondary" disabled={busy} onClick={() => { setConfirm(item); setActionError('') }}>Cancel booking</Button>}</div>
        </>}>
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-label font-semibold text-fg-muted">Booking #{String(item.id).padStart(5, '0')}</span>
            <span className="af-status"><StatusBadge danger={item.status === 'cancelled'}>{item.status === 'cancelled' ? 'Cancelled' : 'Confirmed'}</StatusBadge></span></div>
          <h2 className="my-2 font-display text-display-md font-extrabold uppercase"><Link to={'/events/' + item.event.id}>{item.event.name}</Link></h2>
          <p className="text-fg-muted">{eventDate(item.event)} · {item.event.venue}</p>
        </TicketStub>)}
    </div>
    {active === 'upcoming' && entries.length > 0 && <section className="mt-9">
      <h2 className="mb-4 font-display text-display-md font-extrabold uppercase">On the waitlist</h2>
      <div className="grid gap-3">{entries.map(entry => {
        const started = Date.parse(entry.event.starts_at) <= now
        return <Card key={entry.event.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div><p className="flex items-center gap-1.5 text-label font-bold text-fg-muted"><Clock3 size={15}/> {started ? 'Event has started' : entry.offer ? `Seats reserved for you · ${clockLabel(secondsLeft(entry.offer.expires_at, now))} left` : entry.seats_back ? 'Seats are back' : 'Position ' + entry.position}</p>
            <h3 className="mt-1 font-display text-display-sm font-extrabold uppercase">{entry.event.name}</h3><p className="text-body-sm text-fg-muted">{eventDate(entry.event)}</p></div>
          <div className="flex flex-wrap gap-2"><Link className={entry.seats_back && !started ? primary : secondary} to={'/events/' + entry.event.id}>{entry.seats_back && !started ? 'Book tickets' : 'View event'}</Link>
            <Button variant="secondary" disabled={busy} onClick={() => leave(entry)}>Leave waitlist</Button></div>
        </Card>
      })}</div>
    </section>}
    {actionError && !confirm && <p className={errorClass + ' mt-3'} role="alert">{actionError}</p>}
    {confirm && <Dialog title="Cancel booking?" busy={busy} onClose={() => setConfirm(null)}>
      <p className="text-fg-muted">Cancel your booking for <strong>{confirm.event.name}</strong> and release {confirm.tickets === 1 ? 'your ticket' : `all ${confirm.tickets} tickets`}?</p>
      {actionError && <p className={errorClass + ' mt-3'} role="alert">{actionError}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="secondary" disabled={busy} onClick={() => setConfirm(null)}>Keep booking</Button>
        <Button variant="danger" disabled={busy} onClick={() => cancel(confirm)}>{busy ? 'Cancelling…' : 'Yes, cancel'}</Button></div>
    </Dialog>}
  </section>
}
