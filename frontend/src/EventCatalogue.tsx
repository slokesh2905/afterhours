import { useState } from 'react'
import { Armchair, CalendarDays, ChevronLeft, ChevronRight, CircleDot, Clapperboard, Drama, Grid2X2, MapPin, MicVocal, Music2, Palette, SlidersHorizontal, Ticket, Utensils, X } from 'lucide-react'
import { bookingLabel, dateLabel, defaultFilters, filterEvents, priceLabel } from './discovery'
import type { Filters } from './discovery'
import type { EventItem } from './types'

const icons = { 'All events': Grid2X2, Music: Music2, Comedy: MicVocal, Art: Palette, Food: Utensils, Theatre: Drama, Sport: CircleDot }
const categoryLabels: Record<string, string> = { Art: 'Art & culture', Food: 'Food & drink', Sport: 'Sport' }
const imageDefaults: Record<string, string> = { Music: 'music', Comedy: 'comedy', Art: 'art', Food: 'food', Theatre: 'theatre', Sport: 'sport' }

function EventPhoto({ event, priority = false }: { event: EventItem; priority?: boolean }) {
  const fallback = '/images/' + (imageDefaults[event.category] || 'hero') + '.jpg'
  return <img src={event.image_url || fallback} alt="" loading={priority ? 'eager' : 'lazy'}
    onError={e => { if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback }} />
}

export function Spotlight({ events, onBook, now }: { events: EventItem[]; onBook: (event: EventItem) => void; now: number }) {
  const [index, setIndex] = useState(0)
  const headliner = events.find(e => e.image_url === '/images/hero.jpg')
  const picks = [...(headliner ? [headliner] : []), ...events.filter(e => e.id !== headliner?.id)].slice(0, 3)
  if (!picks.length) return null
  const i = index % picks.length
  const event = picks[i]
  const words = event.name.split(' ')
  const last = words.pop()
  const status = bookingLabel(event, now)
  return <section className="spotlight" aria-label="Featured events" aria-roledescription="carousel">
    <div key={event.id} className="spotlight-art"><EventPhoto event={event} priority /></div>
    <div className="spotlight-shade" />
    <div className="spotlight-copy">
      <div className="spotlight-tag"><span className="sound-bars" aria-hidden="true"><i/><i/><i/><i/></span> In the spotlight</div>
      <h1 className={event.name.length > 16 ? 'long-title' : ''}>{words.length > 0 && <span>{words.join(' ')} </span>}<em>{last}</em></h1>
      <div className="spotlight-meta"><span><CalendarDays size={16}/>{dateLabel(event.starts_at, { weekday: 'short', day: 'numeric', month: 'short' })}</span><b>·</b><span><MapPin size={16}/>{event.venue}</span></div>
      <button className="spotlight-action" disabled={status !== 'Book'} onClick={() => onBook(event)}><Ticket size={18}/>{status === 'Book' ? 'Book tickets' : status}</button>
    </div>
    {picks.length > 1 && <div className="slide-nav"><span aria-live="polite"><strong>0{i+1}</strong> / 0{picks.length}</span>
      <button aria-label="Previous featured event" onClick={() => setIndex((i + picks.length - 1) % picks.length)}><ChevronLeft size={18}/></button>
      <button aria-label="Next featured event" onClick={() => setIndex((i + 1) % picks.length)}><ChevronRight size={18}/></button>
    </div>}
  </section>
}

function PriceAndDateFilters({ filters, onApply, onClose }: { filters: Filters; onApply: (filters: Filters) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(filters)
  const change = (key: keyof Filters, value: string) => setDraft(f => ({ ...f, [key]: value }))
  return <form className="advanced-filters" onSubmit={e => { e.preventDefault(); onApply(draft); onClose() }}>
    <div className="filter-fields">
      <label>From date<input type="date" value={draft.from} max={draft.to || undefined} onChange={e => change('from', e.target.value)} /></label>
      <label>To date<input type="date" value={draft.to} min={draft.from || undefined} onChange={e => change('to', e.target.value)} /></label>
      <label>Min price (₹)<input type="number" min="0" max={draft.max || undefined} step="0.01" placeholder="0" value={draft.min} onChange={e => change('min', e.target.value)} /></label>
      <label>Max price (₹)<input type="number" min={draft.min || 0} step="0.01" placeholder="Any price" value={draft.max} onChange={e => change('max', e.target.value)} /></label>
    </div>
    <div className="filter-actions"><button type="button" className="text-button" onClick={() => { onApply({ ...filters, from: '', to: '', min: '', max: '' }); onClose() }}>Clear</button><button className="ink-button">Apply filters</button></div>
  </form>
}

function EventCard({ event, onBook, now }: { event: EventItem; onBook: (event: EventItem) => void; now: number }) {
  const status = bookingLabel(event, now)
  return <article className="event-card">
    <button type="button" className="event-art" onClick={() => onBook(event)} aria-label={'View ' + event.name}>
      <EventPhoto event={event}/><span className="event-type">{categoryLabels[event.category] || event.category}</span>
    </button>
    <div className="card-detail">
      <div className="card-date">{dateLabel(event.starts_at, { weekday: 'short', day: 'numeric', month: 'short' })}<span>·</span>{dateLabel(event.starts_at, { hour: 'numeric', minute: '2-digit', hour12: true })}</div>
      <h3><button onClick={() => onBook(event)}>{event.name}</button></h3>
      <p className="card-venue"><MapPin size={15}/>{event.venue}</p>
      <div className="card-ticket"><strong>{priceLabel(event.price_paise)}</strong><button disabled={status !== 'Book'} aria-label={status + ' ' + event.name} onClick={() => onBook(event)}>{status}</button></div>
    </div>
  </article>
}

interface LineupProps {
  events: EventItem[]; filters: Filters; onFilter: (f: Filters) => void; onBook: (e: EventItem) => void
  now: number; loading: boolean; error: string; onRetry: () => void
}
export function Lineup({ events, filters, onFilter, onBook, now, loading, error, onRetry }: LineupProps) {
  const [advanced, setAdvanced] = useState(false)
  const selected = filterEvents(events, filters)
  const hasAdvanced = Boolean(filters.from || filters.to || filters.min || filters.max)
  const extraCategories = events.map(e => e.category).filter(c => !(c in icons))
  const categories = [...new Set([...Object.keys(icons), ...extraCategories])]
  return <section id="lineup" className="lineup">
    <div className="lineup-title"><div><span className="section-label"><i/> City guide</span><h2>The Bengaluru lineup<span>.</span></h2></div>
      <button className={'filter-toggle ' + (hasAdvanced ? 'applied' : '')} aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}><SlidersHorizontal size={16}/> Filters{hasAdvanced && <small>•</small>}</button>
    </div>
    <div className="category-strip" aria-label="Event categories">{categories.map(category => {
      const Icon = icons[category as keyof typeof icons] || Clapperboard
      return <button key={category} aria-pressed={category === filters.category} className={category === filters.category ? 'selected' : ''} onClick={() => onFilter({ ...filters, category })}><Icon size={16}/>{categoryLabels[category] || category}</button>
    })}</div>
    {advanced && <PriceAndDateFilters filters={filters} onApply={f => onFilter({ ...filters, from: f.from, to: f.to, min: f.min, max: f.max })} onClose={() => setAdvanced(false)}/>}
    {filters.query && <div className="search-result"><span>Results for <strong>“{filters.query}”</strong></span><button aria-label="Clear search" onClick={() => onFilter({ ...filters, query: '' })}><X size={16}/></button></div>}
    {error ? <div className="empty-state"><h3>Events couldn’t load</h3><p>{error}</p><button className="ink-button" onClick={onRetry}>Try again</button></div>
      : loading && !events.length ? <div className="empty-state" role="status">Loading events…</div>
      : selected.length ? <div className="event-grid">{selected.map(event => <EventCard key={event.id} event={event} now={now} onBook={onBook}/>)}</div>
      : <div className="empty-state"><Armchair size={28}/><h3>No upcoming events{events.length ? ' match these filters' : ' yet'}</h3>{events.length > 0 && <button className="ink-button" onClick={() => onFilter(defaultFilters)}>Reset filters</button>}</div>}
  </section>
}
