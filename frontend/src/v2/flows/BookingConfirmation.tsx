import { useEffect, useState } from 'react'
import { CalendarDays, Check, MapPin } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { eventDate } from '../EventCatalogue'
import { priceLabel } from '../../discovery'
import type { Session } from '../../types'
import { EmptyState, Skeleton, TicketStub, errorClass, pageWidth, primary, secondary } from '../../ui'
import { errorMessage, request, type Booking } from '../../flows/api'
import { CalendarLink } from './CalendarLink'

export function BookingConfirmation({ session }: { session: Session }) {
  const { id } = useParams()
  const location = useLocation()
  const [ticket, setTicket] = useState<Booking | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const booking = location.state?.booking as Booking | undefined
    if (booking?.id === Number(id) && booking.user_id === session.user.id) setTicket(booking)
    request<Booking[]>('/bookings/me', { token: session.access_token, signal: controller.signal })
      .then(items => {
        if (controller.signal.aborted) return
        setTicket(items.find(item => item.id === Number(id) && item.status === 'confirmed') ?? null)
        if (!items.some(item => item.id === Number(id) && item.status === 'confirmed')) setError('This booking is no longer confirmed.')
      })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)) })
    return () => controller.abort()
  }, [id, location.state, session])
  return <section className={pageWidth + ' py-12 sm:py-20'}>
    {ticket ? <div className="mx-auto grid max-w-xl gap-6">
      <div className="text-center"><span className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-full bg-accent text-on-accent shadow-glow"><Check size={28}/></span>
        <h1 className="font-display text-display-lg font-extrabold uppercase">Booking confirmed</h1><p className="mt-3 text-fg-muted">Your booking is confirmed.</p></div>
      <TicketStub footer={<><span>{ticket.tickets} {ticket.tickets === 1 ? 'ticket' : 'tickets'} · <strong>{priceLabel(ticket.total_price_paise)}</strong></span><CalendarLink booking={ticket}/></>}>
        <p className="text-label font-bold text-fg-muted">Booking #{String(ticket.id).padStart(5, '0')}</p>
        <h2 className="my-3 font-display text-display-md font-extrabold uppercase">{ticket.event.name}</h2>
        <p className="flex gap-2"><CalendarDays size={17}/> {eventDate(ticket.event)}</p><p className="mt-1 flex gap-2"><MapPin size={17}/> {ticket.event.venue}</p>
      </TicketStub>
      {error && <p role="alert" className={errorClass}>{error}</p>}
      <div className="flex flex-wrap justify-center gap-2"><Link to="/bookings" className={primary}>View my bookings</Link><Link to="/" className={secondary}>Explore events</Link></div>
    </div> : error ? <EmptyState title="Booking unavailable"><p role="alert">{error}</p><Link to="/bookings" className={secondary}>View my bookings</Link></EmptyState> : <Skeleton label="Loading booking"/>}
  </section>
}
