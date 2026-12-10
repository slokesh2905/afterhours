import { useLayoutEffect, useRef, useState } from 'react'
import type { EventItem, FlowView, Session } from '../types'
import { Admin } from './Admin'
import { Auth } from './Auth'
import { BookingDetail } from './BookingDetail'
import { Bookings } from './Bookings'
import './flows.css'

interface Props {
  view: FlowView
  event: EventItem | null
  events: EventItem[]
  session: Session | null
  onSession: (session: Session | null) => void
  onClose: () => void
  onRefresh: () => void
  onView: (view: FlowView) => void
}

export default function FlowPanel({ view, event, session, onSession, onClose, onRefresh, onView }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [quantity, setQuantity] = useState(1)
  useLayoutEffect(() => {
    const el = dialog.current
    if (!el) return
    const trigger = document.activeElement
    const scroll = document.body.style.overflow
    el.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      el.close()
      document.body.style.overflow = scroll
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  useLayoutEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0
  }, [view])

  return <dialog className={'af-dialog af-view-' + view} ref={dialog} aria-labelledby="af-title"
    onCancel={e => { e.preventDefault(); onClose() }}
    onClick={e => {
      if (e.target !== dialog.current) return
      const box = dialog.current.getBoundingClientRect()
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) onClose()
    }}>
    <button type="button" className="af-close" onClick={onClose} aria-label="Close dialog">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg>
    </button>
    {view === 'auth' && <Auth onSession={onSession} />}
    {view === 'booking' && (event
      ? <BookingDetail key={event.id} event={event} session={session} onRefresh={onRefresh} quantity={quantity} setQuantity={setQuantity}
          onAuth={() => onView('auth')} onBookings={() => onView('bookings')} />
      : <section className="af-body"><h2 id="af-title">Event unavailable</h2><p>This event is no longer listed.</p></section>)}
    {view === 'bookings' && (session ? <Bookings session={session} onRefresh={onRefresh} onClose={onClose} /> : <Auth onSession={onSession} />)}
    {view === 'admin' && (session?.user.role === 'admin' ? <Admin session={session} onRefresh={onRefresh} />
      : <section className="af-body"><h2 id="af-title">Admin access required</h2><button className="af-primary" onClick={onClose}>Return to events</button></section>)}
  </dialog>
}
