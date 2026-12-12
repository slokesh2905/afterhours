import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Clock3, Heart, Link2, LockKeyhole, MapPin, Ticket } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { EventPhoto, eventDate, useClock, type SaveProps } from '../EventCatalogue'
import { bookingLabel, countdown, dateLabel, priceLabel, urgency } from '../discovery'
import type { EventItem, Session } from '../types'
import { Button, Chip, EmptyState, Skeleton, StatTile, Stepper, cardClass, darkButton, errorClass, pageWidth, primary, secondary } from '../ui'
import { ApiError, errorMessage, eventDetail, joinWaitlist, leaveWaitlist, myHolds, myWaitlist, placeHold, releaseHold, request, type Booking, type Hold, type WaitlistEntry } from './api'
import { bookableSeats, clockLabel, secondsLeft, ticketLimit } from './tickets'

export type SignIn = (state?: { quantity?: number }) => void

export function BookingDetail({ session, onAuth, notify, ...save }: { session: Session | null; onAuth: SignIn; notify: (message: string) => void } & SaveProps) {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [event, setEvent] = useState<EventItem | null>(null)
  const [entry, setEntry] = useState<WaitlistEntry | null>(null)
  const [hold, setHold] = useState<Hold | null>(null)
  const [quantity, setQuantity] = useState(() => Number(location.state?.quantity) || 1)
  const [error, setError] = useState('')
  const [fetchError, setFetchError] = useState('')
  const [busy, setBusy] = useState<'booking' | 'waitlist' | 'hold' | null>(null)
  const waitlistRequest = useRef<AbortController | null>(null)
  const [loading, setLoading] = useState(true)
  const [unknownResult, setUnknownResult] = useState(false)
  const [revision, setRevision] = useState(0)
  const now = useClock()
  const token = session?.access_token

  useEffect(() => () => waitlistRequest.current?.abort(), [])

  useEffect(() => {
    const controller = new AbortController()
    setFetchError('')
    if (!token) { setEntry(null); setHold(null) }
    Promise.all([eventDetail(id, controller.signal), token ? myWaitlist(token, controller.signal) : [], token ? myHolds(token, controller.signal) : []])
      .then(([item, entries, holds]) => {
        if (controller.signal.aborted) return
        setEvent(item)
        setEntry(entries.find(row => row.event.id === item.id) || null)
        setHold(holds.find(row => row.event.id === item.id) || null)
      })
      .catch(err => { if (!controller.signal.aborted) setFetchError(errorMessage(err)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [id, token, revision])

  const left = hold ? secondsLeft(hold.expires_at, now) : 0
  const lapsed = Boolean(hold) && left === 0
  useEffect(() => {
    if (!lapsed) return
    // The server has already released the seats; drop the stale hold and show the real stock.
    setHold(null)
    setRevision(n => n + 1)
    notify('Your seats were released because the time ran out.')
  }, [lapsed])

  if (!event) return <div className={pageWidth + ' py-10'}>{loading ? <Skeleton label="Loading event" className="h-80"/> :
    <EmptyState title="Event unavailable"><p role="alert">{fetchError}</p><Link to="/" className={secondary}>All events</Link><Button onClick={() => { setLoading(true); setRevision(n => n + 1) }}>Try again</Button></EmptyState>}</div>

  const item = event
  const own = hold && !lapsed ? hold.tickets : 0
  const status = bookingLabel(item, now, own)
  const open = status === 'Book'
  const bookable = bookableSeats(item, own)
  // With a hold or an offer the ticket count is fixed; choosing again means releasing it first.
  const limit = ticketLimit(item, own)
  const count = hold && !lapsed ? hold.tickets : Math.min(quantity, limit)
  const queuing = !open && !entry && (status === 'Sold out' || status === 'On hold')
  const saved = save.savedIds.has(item.id)
  const low = open && urgency(bookable)

  async function reserve() {
    if (!token) return onAuth({ quantity: count })
    if (busy || !open) return
    setBusy('hold')
    setError('')
    try {
      const placed = await placeHold(item.id, count, token)
      setHold(placed)
      setEvent(placed.event) // fresh stock, including the seats this hold now sets aside
    }
    catch (err) { setError(errorMessage(err)); setRevision(n => n + 1) }
    finally { setBusy(null) }
  }

  async function releaseSeats() {
    if (!token || busy) return
    setBusy('hold')
    setError('')
    try {
      await releaseHold(item.id, token)
      setHold(null)
      setRevision(n => n + 1)
      notify('Seats released.')
    } catch (err) { setError(errorMessage(err)) }
    finally { setBusy(null) }
  }

  async function book() {
    if (!token) return onAuth({ quantity: count })
    if (busy || !open) return
    setBusy('booking')
    setError('')
    try {
      const booking = await request<Booking>(`/events/${item.id}/book`, { method: 'POST', token, data: { tickets: count } })
      navigate(`/bookings/${booking.id}/confirmed`, { replace: true, state: { booking } })
    } catch (err) {
      if (!(err instanceof ApiError) || err.status >= 500) {
        setUnknownResult(true)
        setError('The service could not confirm the result. Check My bookings before trying again.')
      } else setError(errorMessage(err))
      setRevision(n => n + 1)
    } finally { setBusy(null) }
  }

  async function changeWaitlist() {
    if (!token) return onAuth({ quantity: count })
    const controller = new AbortController()
    waitlistRequest.current = controller
    setBusy('waitlist')
    setError('')
    try {
      if (entry) await leaveWaitlist(item.id, token)
      else await joinWaitlist(item.id, token, count)
      if (controller.signal.aborted) return
      const rows = await myWaitlist(token, controller.signal)
      if (controller.signal.aborted) return
      setEntry(rows.find(row => row.event.id === item.id) || null)
      setRevision(n => n + 1)
      notify(entry ? 'You left the waitlist.' : 'You joined the waitlist.')
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(errorMessage(err))
        setRevision(n => n + 1)
      }
    } finally { if (!controller.signal.aborted) setBusy(null) }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(window.location.href); notify('Link copied.') }
    catch { notify('Could not copy the link. Copy it from the address bar.') }
  }

  return <>
    <section className="relative isolate overflow-hidden bg-ink-950 text-white">
      <div className="absolute inset-0 -z-20"><EventPhoto event={item} priority/></div>
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/75 to-black/45"/>
      <div className={pageWidth + ' flex min-h-[450px] flex-col justify-between pb-12 pt-6 lg:min-h-[670px] lg:pb-32'}>
        <div className="flex flex-wrap justify-between gap-2"><Link to="/" className={darkButton}><ArrowLeft size={16}/> All events</Link>
          <div className="flex gap-2"><Button variant="dark" aria-pressed={saved} disabled={save.pendingSaves.has(item.id)} onClick={() => save.onSave(item)}><Heart size={16} className={saved ? 'fill-lime-300 text-lime-300' : ''}/>{saved ? 'Saved' : 'Save'}</Button>
            <Button variant="dark" onClick={copy}><Link2 size={16}/> Copy link</Button></div>
        </div>
        <div className="mt-20"><div className="flex flex-wrap gap-2"><Chip tone="outline"><span className="uppercase">{item.category}</span></Chip><Chip tone="accent"><Clock3 size={14}/>{countdown(item.starts_at, now)}</Chip></div>
          <h1 className="mt-5 font-display text-display-lg font-extrabold uppercase sm:text-display-xl">{item.name}</h1>
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1"><span className="font-bold text-lime-300">{eventDate(item)}</span><span className="flex items-center gap-2"><MapPin size={16}/>{item.venue}</span></p>
        </div>
      </div>
    </section>
    <div className={pageWidth + ' relative grid gap-8 py-8 sm:py-14 lg:grid-cols-[minmax(0,1fr)_385px] lg:gap-14'}>
      <aside className="self-start rounded-stub border border-line bg-surface-raised p-5 shadow-xl sm:p-7 lg:sticky lg:top-5 lg:order-2 lg:-mt-40">
        <p className="text-body-sm text-fg-muted">Price per ticket</p>
        <p className="mt-2 font-display text-display-md font-extrabold">{priceLabel(item.price_paise)}</p>
        <div className="my-5 flex items-center justify-between gap-3 border-y border-line py-5">
          <div><p className="font-semibold">Tickets</p><p className="text-body-sm text-fg-muted">{status === 'Started' ? 'Event has started' : status === 'On hold' ? 'All remaining seats are on hold' : bookable + ' seats left'}</p>{low && <Chip tone="urgent">{low}</Chip>}</div>
          <Stepper value={count} max={limit} onChange={setQuantity} disabled={Boolean(busy) || status === 'Started' || own > 0 || Boolean(entry)}/>
        </div>
        {queuing && <p className="mb-4 text-body-sm text-fg-muted">Choose how many tickets to queue for. When seats free up you get first claim, in queue order.</p>}
        {hold && !lapsed && <div className="mb-4 border border-line bg-surface-sunken p-3 text-body-sm" role="status">
          <strong>{hold.kind === 'offer' ? 'Seats reserved for you from the waitlist' : 'Seats held for you'}</strong>
          <p>{hold.tickets} {hold.tickets === 1 ? 'ticket' : 'tickets'} · <span className="font-bold tabular-nums">{clockLabel(left)}</span> left to confirm</p></div>}
        {entry && !hold && status !== 'Started' && <div className="mb-4 bg-surface-sunken p-3 text-body-sm"><strong>{open ? 'Seats are back' : 'You’re on the waitlist'}</strong><p>Position {entry.position} · {entry.tickets} {entry.tickets === 1 ? 'ticket' : 'tickets'} · Freed seats are offered in queue order, then opened to everyone.</p></div>}
        {open && <p className="af-total mb-4 flex items-baseline justify-between gap-3 font-semibold">Total <strong className="font-display text-display-md">{priceLabel(count * item.price_paise)}</strong></p>}
        {(error || fetchError) && <p role="alert" className={errorClass + ' mb-3'}>{error || fetchError}</p>}
        {unknownResult ? <Link to="/bookings" className={primary + ' w-full'}>Check my bookings</Link> :
          <Button variant={session && open ? 'primary' : 'secondary'} className="min-h-14 w-full" disabled={Boolean(busy) || !open} onClick={hold ? book : reserve}>
            {open && !session && <LockKeyhole size={16}/>} {busy === 'booking' ? 'Confirming…' : busy === 'hold' ? 'Reserving…' : status === 'Started' ? 'Event has started' : status === 'Sold out' ? 'Sold out' : status === 'On hold' ? 'All seats on hold' : !session ? 'Sign in to book' : hold ? 'Confirm booking' : 'Reserve seats'}
          </Button>}
        {hold && hold.kind === 'checkout' && !lapsed && <Button variant="secondary" className="mt-2 w-full" disabled={Boolean(busy)} onClick={releaseSeats}>Release seats</Button>}
        {status !== 'Started' && (status === 'Sold out' || status === 'On hold' || entry) && !hold && <Button variant="secondary" className="mt-2 w-full" disabled={Boolean(busy)} onClick={changeWaitlist}>{entry ? 'Leave waitlist' : 'Join waitlist'}</Button>}
        <p className="mt-3 text-center text-body-sm text-fg-subtle">No payment needed. Reserving holds your seats for a few minutes while you confirm.</p>
      </aside>
      <section className="min-w-0 lg:order-1">
        <h2 className="font-display text-display-md font-extrabold uppercase">About this event</h2>
        {item.description && <p className="mt-4 max-w-[65ch] text-body-lg text-fg-muted">{item.description}</p>}
        <div className="mt-8 grid grid-cols-2 gap-3">
          <StatTile label="Date" value={dateLabel(item.starts_at, { weekday: 'long', day: 'numeric', month: 'long' })} detail={dateLabel(item.starts_at, { year: 'numeric' })}/>
          <StatTile label="Start time" value={dateLabel(item.starts_at, { hour: 'numeric', minute: '2-digit' })} detail="India Standard Time"/>
          <StatTile label="Entry" value={priceLabel(item.price_paise)}/>
          <StatTile label="Availability" value={open ? bookable + ' seats left' : status}/>
        </div>
        <h2 className="mb-4 mt-12 font-display text-display-md font-extrabold uppercase">Venue</h2>
        <div className={cardClass + ' grid overflow-hidden sm:grid-cols-2'}>
          <div className="grid min-h-32 place-items-center bg-ink-900"><span className="grid h-12 w-12 place-items-center rounded-full bg-accent text-on-accent shadow-glow"><MapPin/></span></div>
          <div className="p-5 sm:p-8"><h3 className="font-display text-display-sm font-bold uppercase">{item.venue}</h3><p className="text-fg-muted">Bengaluru</p>
          <a className="mt-5 inline-block underline" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(item.venue + ', Bengaluru')}>Open in Maps</a></div>
        </div>
        <p className="mt-7 flex items-center gap-2 text-body-sm text-fg-subtle"><Ticket size={15}/> Event code {item.code}</p>
      </section>
    </div>
  </>
}
