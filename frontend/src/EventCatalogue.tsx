import { useEffect, useState, type FormEvent } from 'react'
import { ArrowDownUp, CalendarDays, ChevronLeft, ChevronRight, Clock3, Flame, Heart, MapPin, SlidersHorizontal, Ticket } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { bookingLabel, buildQuery, countdown, dateLabel, defaultFilters, priceLabel, urgency, type Filters, type Sort } from './discovery'
import { discover, errorMessage } from './flows/api'
import type { EventItem } from './types'
import { Button, Chip, EmptyState, Input, Skeleton, buttonClass, darkButton, fieldClass, primary, secondary } from './ui'

const categories = ['Music', 'Comedy', 'Art', 'Food', 'Theatre', 'Sport']
const categoryLabels: Record<string, string> = { Art: 'Art & culture', Food: 'Food & drink' }
const art: Record<string, string> = { Music: 'music', Comedy: 'comedy', Art: 'art', Food: 'food', Theatre: 'theatre', Sport: 'sport' }
const sortOptions: Record<Sort, string> = { date: 'Soonest', price_asc: 'Price: low to high', price_desc: 'Price: high to low', seats_left: 'Fewest seats left' }
export const cardGrid = 'grid gap-5 sm:grid-cols-2 lg:grid-cols-3'
const dateOptions = { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' } as const
export const eventDate = (event: EventItem) => dateLabel(event.starts_at, dateOptions)

export function EventPhoto({ event, priority = false }: { event: EventItem; priority?: boolean }) {
  const fallback = '/images/' + (art[event.category] || 'hero') + '.jpg'
  return <img className="h-full w-full object-cover" src={event.image_url || fallback} alt="" loading={priority ? 'eager' : 'lazy'}
    onError={e => { if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback }} />
}

export function useClock() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

export function Spotlight({ events, now }: { events: EventItem[]; now: number }) {
  const [index, setIndex] = useState(0)
  const headliner = events.find(e => e.image_url === '/images/hero.jpg')
  const picks = [...(headliner ? [headliner] : []), ...events.filter(e => e.id !== headliner?.id)].slice(0, 3)
  if (!picks.length) return null
  const i = index % picks.length
  const event = picks[i]
  const status = bookingLabel(event, now)
  return <section className="relative isolate flex min-h-[540px] flex-col justify-end overflow-hidden rounded-stub bg-ink-950 p-6 text-white shadow-2xl sm:min-h-[640px] sm:p-12" aria-label="Featured events" aria-roledescription="carousel">
    <div className="absolute inset-0 -z-20"><EventPhoto key={event.id} event={event} priority/></div>
    <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/65 to-black/10"/>
    {picks.length > 1 && <div className="absolute right-5 top-5 flex gap-2 sm:right-8 sm:top-8">
      <Button variant="dark" aria-label="Previous featured event" onClick={() => setIndex((i + picks.length - 1) % picks.length)}><ChevronLeft size={17}/></Button>
      <Button variant="dark" aria-label="Next featured event" onClick={() => setIndex((i + 1) % picks.length)}><ChevronRight size={17}/></Button>
    </div>}
    <div className="flex flex-wrap gap-2"><Chip tone="outline"><span className="uppercase">{event.category}</span></Chip><Chip tone="accent"><Clock3 size={14}/>{countdown(event.starts_at, now)}</Chip></div>
    <h1 className="mt-4 font-display text-display-lg font-extrabold uppercase sm:text-display-xl">{event.name}</h1>
    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-body-sm sm:text-body">
      <span className="flex items-center gap-2 font-bold text-lime-300"><CalendarDays size={15}/>{eventDate(event)}</span>
      <span className="flex items-center gap-2"><MapPin size={15}/>{event.venue}</span>
    </div>
    <div className="mt-6 flex flex-wrap items-center gap-4">
      {status === 'Book' ? <Link className={primary + ' min-h-14 px-6 sm:px-8'} to={'/events/' + event.id}>Book tickets</Link> :
        <div className="grid gap-2"><Button variant="dark" disabled>{status}</Button>{(status === 'Sold out' || status === 'On hold') && <Link className={darkButton} to={'/events/' + event.id}>Join waitlist</Link>}</div>}
      <span>From <strong className="font-display text-display-xs">{priceLabel(event.price_paise)}</strong></span>
    </div>
    {picks.length > 1 && <div className="mt-6 grid grid-cols-3 gap-4 border-white/20 sm:gap-6">{picks.map((pick, position) =>
      <button key={pick.id} aria-pressed={position === i} aria-label={'Feature ' + pick.name} className="min-w-0 text-left" onClick={() => setIndex(position)}>
        <span className={'hidden truncate font-display text-display-xs font-bold uppercase sm:block ' + (position === i ? 'text-white' : 'text-white/70')}>{pick.name}</span>
        <span className={'mt-2 block h-1 rounded ' + (position === i ? 'bg-lime-300' : 'bg-white/25')}/>
      </button>
    )}</div>}
  </section>
}

function PriceAndDateFilters({ filters, onApply }: { filters: Filters; onApply: (filters: Filters) => void }) {
  const [draft, setDraft] = useState(filters)
  const change = (key: keyof Filters, value: string) => setDraft(f => ({ ...f, [key]: value }))
  function apply(event: FormEvent) { event.preventDefault(); onApply(draft) }
  return <form className="mb-6 grid gap-3 rounded-card border border-line bg-surface-raised p-4 shadow-md sm:grid-cols-4" onSubmit={apply}>
    <Input label="From date" type="date" value={draft.from} max={draft.to || undefined} onChange={e => change('from', e.target.value)}/>
    <Input label="To date" type="date" value={draft.to} min={draft.from || undefined} onChange={e => change('to', e.target.value)}/>
    <Input label="Min price (₹)" type="number" min="0" max={draft.max || undefined} step="0.01" value={draft.min} onChange={e => change('min', e.target.value)}/>
    <Input label="Max price (₹)" type="number" min={draft.min || '0'} step="0.01" value={draft.max} onChange={e => change('max', e.target.value)}/>
    <div className="flex flex-wrap justify-end gap-2 sm:col-span-4"><Button type="button" variant="secondary" onClick={() => onApply({ ...filters, from: '', to: '', min: '', max: '' })}>Clear</Button><Button>Apply filters</Button></div>
  </form>
}

export type SaveProps = { savedIds: ReadonlySet<number>; pendingSaves: ReadonlySet<number>; onSave: (event: EventItem) => void }

export function EventCard({ event, now, savedIds, pendingSaves, onSave }: { event: EventItem; now: number } & SaveProps) {
  const navigate = useNavigate()
  const path = '/events/' + event.id
  const status = bookingLabel(event, now)
  const low = status === 'Book' && urgency(event.seats_available)
  const saved = savedIds.has(event.id)
  return <article className="event-card relative isolate flex min-h-[430px] flex-col justify-between overflow-hidden rounded-card bg-ink-950 p-5 text-white shadow-lg sm:min-h-[470px]">
    <div className="absolute inset-0 -z-20"><EventPhoto event={event}/></div>
    <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/65 to-black/15"/>
    <div className="flex items-start justify-between gap-2"><Chip tone="outline"><span className="uppercase">{categoryLabels[event.category] || event.category}</span></Chip>
      <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-white/35 bg-black/50 hover:bg-black/80 disabled:opacity-60" aria-label={(saved ? 'Unsave ' : 'Save ') + event.name}
        aria-pressed={saved} disabled={pendingSaves.has(event.id)} onClick={() => onSave(event)}><Heart size={20} className={saved ? 'fill-lime-300 text-lime-300' : ''}/></button>
    </div>
    <div className="mt-12">
      {low && <div className="mb-2"><Chip tone="urgent"><Flame size={14}/>{low}</Chip></div>}
      <p className="text-label font-bold uppercase text-lime-300">{eventDate(event)}</p>
      <h3 className="mt-2 font-display text-display-sm font-extrabold uppercase"><Link to={path}>{event.name}</Link></h3>
      <p className="mt-2 flex items-start gap-1.5 text-body-sm"><MapPin size={15} className="mt-0.5 shrink-0"/>{event.venue}</p>
      <div className="mt-4 flex items-start justify-between gap-2 border-t border-white/20 pt-4">
        <div><strong className="font-display text-display-sm">{priceLabel(event.price_paise)}</strong>{event.price_paise > 0 && <p className="text-caption text-white/70">per ticket</p>}</div>
        <div className="grid justify-items-end gap-2"><Button variant={status === 'Book' ? 'primary' : 'dark'} disabled={status !== 'Book'} aria-label={status + ' ' + event.name} onClick={() => navigate(path)}>{status}</Button>
          {(status === 'Sold out' || status === 'On hold') && <Link className={darkButton} to={path}>Join waitlist</Link>}</div>
      </div>
    </div>
  </article>
}

export function Lineup({ query, onClearSearch, ...save }: { query: string; onClearSearch: () => void } & SaveProps) {
  const [filters, setFilters] = useState(defaultFilters)
  const [sort, setSort] = useState<Sort>('date')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [advanced, setAdvanced] = useState(false)
  const [result, setResult] = useState<{ events: EventItem[]; total: number }>({ events: [], total: 0 })
  const [featured, setFeatured] = useState<EventItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const now = useClock()
  useEffect(() => {
    if (query.trim()) return
    const controller = new AbortController()
    discover(buildQuery(defaultFilters, 'date', 1), controller.signal)
      .then(data => { if (!controller.signal.aborted) setFeatured(data.events) })
      .catch(() => {})
    return () => controller.abort()
  }, [query, revision])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    discover(buildQuery({ ...filters, query }, sort, page), controller.signal)
      .then(data => {
        if (controller.signal.aborted) return
        setResult(previous => ({
          total: data.total,
          events: page === 1 ? data.events : [...new Map([...previous.events, ...data.events].map(event => [event.id, event])).values()],
        }))
      })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [filters, query, sort, page, revision])
  const apply = (next: Filters) => { setPage(1); setFilters(next) }
  const existingCategories = [...new Set([defaultFilters.category, ...categories, ...featured.map(event => event.category), ...result.events.map(event => event.category), filters.category])]
  const advancedApplied = filters.from || filters.to || filters.min || filters.max
  return <>
    {!query.trim() && <Spotlight events={featured} now={now}/>}
    <section id="lineup" className="scroll-mt-6 pb-3 pt-10 sm:pt-24">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
        <div><h2 className="font-display text-display-md font-extrabold uppercase sm:text-display-lg">The Bengaluru lineup</h2>
          <p className="mt-2 text-body-sm text-fg-muted">{loading && page === 1 ? 'Finding events…' : result.total + (result.total === 1 ? ' event' : ' events')} · All times in IST</p></div>
        <div className="flex gap-2">
          <label className="flex items-center gap-1 border border-line-strong bg-surface-raised pl-3"><ArrowDownUp size={15}/><span className="sr-only">Sort</span>
            <select aria-label="Sort" className={fieldClass + ' border-0 font-semibold'} value={sort} onChange={event => { setPage(1); setSort(event.target.value as Sort) }}>
              {Object.entries(sortOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <Button variant={advancedApplied ? 'primary' : 'secondary'} aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}><SlidersHorizontal size={16}/> Filters</Button>
        </div>
      </div>
      <div className="mb-6 flex gap-2 overflow-x-auto pb-2" aria-label="Event categories">{existingCategories.map(category => <button key={category}
        className={buttonClass + ' shrink-0 ' + (category === filters.category ? 'border-surface-inverse bg-surface-inverse text-fg-inverse' : 'border-line bg-surface-raised text-fg-muted')}
        aria-pressed={category === filters.category} onClick={() => apply({ ...filters, category })}>{categoryLabels[category] || category}</button>)}</div>
      {advanced && <PriceAndDateFilters filters={filters} onApply={next => { apply(next); setAdvanced(false) }}/>}
      {query.trim() && <p className="mb-5 text-body-sm">Results for <strong>{query}</strong> <button className="ml-2 underline" onClick={onClearSearch}>Clear search</button></p>}
      {error && <EmptyState title="Events couldn’t load"><p role="alert">{error}</p><Button onClick={() => setRevision(n => n + 1)}>Try again</Button></EmptyState>}
      {loading && page === 1 ? <div className={cardGrid}>{[1, 2, 3].map(n => <Skeleton key={n} label="Loading events" className="h-[430px] sm:h-[470px]"/>)}</div>
        : !error && !result.events.length ? <EmptyState title="No upcoming events match these filters" icon={<Ticket/>}>
          <Button onClick={() => { apply(defaultFilters); setSort('date'); onClearSearch() }}>Reset filters</Button></EmptyState>
        : <div className={cardGrid}>{result.events.map(event => <EventCard key={event.id} event={event} now={now} {...save}/>)}</div>}
      {result.events.length > 0 && result.events.length < result.total && <div className="mt-9 grid justify-items-center gap-3">
        <p className="text-body-sm text-fg-muted">Showing {result.events.length} of {result.total}</p>
        <progress className="h-1 w-44 accent-ink-950" value={result.events.length} max={result.total}/>
        <button className={secondary} disabled={loading || Boolean(error)} onClick={() => { setLoading(true); setPage(page + 1) }}>{loading ? 'Loading…' : 'Load more'}</button>
      </div>}
    </section>
  </>
}
