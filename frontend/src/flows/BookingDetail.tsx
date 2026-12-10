import { useState } from 'react'
import type { EventItem, Session } from '../types'
import { ApiError, errorMessage, request, type Booking } from './api'
import { canBook, money, showTime } from './tickets'
import { CalendarLink } from './CalendarLink'

type Props = {
  event: EventItem; session: Session | null; onRefresh: () => void;
  onAuth: () => void; onBookings: () => void; quantity: number; setQuantity: (value: number) => void;
}

export function BookingDetail({ event, session, onRefresh, onAuth, onBookings, quantity, setQuantity }: Props) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [unknownResult, setUnknownResult] = useState(false)
  const [ticket, setTicket] = useState<Booking | null>(null)
  const count = Math.min(quantity, Math.max(event.seats_available, 1))
  const open = canBook(event)

  async function book() {
    if (!session) return onAuth()
    if (busy || !open) return
    setBusy(true)
    setError('')
    try {
      const confirmed = await request<Booking>(`/events/${event.id}/book`, {
        method: 'POST', token: session.access_token, data: { tickets: count },
      })
      setTicket(confirmed)
      onRefresh()
    } catch (err) {
      if (!(err instanceof ApiError) || err.status >= 500) {
        setUnknownResult(true)
        setError('The service could not confirm the result. Check My bookings before trying again.')
      } else setError(errorMessage(err))
      if (err instanceof ApiError && [404, 409, 422].includes(err.status)) onRefresh()
    } finally {
      setBusy(false)
    }
  }

  if (ticket) return <section className="af-body af-confirm">
    <span className="af-check" aria-hidden="true">✓</span>
    <h2 id="af-title">You’re on the list.</h2>
    <p className="af-subtitle">Your booking is confirmed.</p>
    <div className="af-receipt">
      <span className="af-kicker">Booking #{String(ticket.id).padStart(5, '0')}</span>
      <h3>{ticket.event.name}</h3><p>{showTime(ticket.event.starts_at)}<br />{ticket.event.venue}</p>
      <div className="af-total"><span>{ticket.tickets} {ticket.tickets === 1 ? 'ticket' : 'tickets'}</span><b>{money(ticket.total_price_paise)}</b></div>
      <CalendarLink booking={ticket} />
    </div>
    <button className="af-primary" onClick={onBookings}>View my bookings</button>
  </section>

  return <>
    {event.image_url && <img className="af-hero" src={event.image_url} alt="" />}
    <section className="af-body">
      <span className="af-kicker">{event.category}</span>
      <h2 id="af-title">{event.name}</h2>
      <p className="af-location">{showTime(event.starts_at)}<br />{event.venue}</p>
      {event.description && <p className="af-description">{event.description}</p>}
      <div className="af-count">
        <div><strong>General admission</strong><small>{money(event.price_paise)} per ticket</small></div>
        <div className="af-stepper" aria-label="Ticket quantity">
          <button type="button" disabled={busy || count <= 1 || !open} aria-label="Remove one ticket" onClick={() => setQuantity(count - 1)}>−</button>
          <output aria-live="polite">{count}</output>
          <button type="button" disabled={busy || count >= event.seats_available || !open} aria-label="Add one ticket" onClick={() => setQuantity(count + 1)}>+</button>
        </div>
      </div>
      <p className="af-stock">{event.seats_available} {event.seats_available === 1 ? 'ticket' : 'tickets'} available</p>
      <div className="af-total"><span>Total</span><strong>{money(count * event.price_paise)}</strong></div>
      {error && <p role="alert" className="af-error">{error}</p>}
      {unknownResult ? <button className="af-primary" onClick={onBookings}>Check my bookings</button> :
      <button className="af-primary" disabled={busy || !open} onClick={book}>
        {busy ? 'Confirming…' : !open ? Date.parse(event.starts_at) <= Date.now() ? 'Event has started' : 'Sold out' : session ? 'Confirm booking' : 'Sign in to book'}
      </button>}
    </section>
  </>
}
