import { Heart } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cardGrid, EventCard, useClock, type SaveProps } from './EventCatalogue'
import type { EventItem } from '../types'
import { Button, EmptyState, Skeleton, pageTitle, pageWidth, primary } from '../ui'

export function Saved({ events, loading, error, onRetry, ...save }: {
  events: EventItem[]; loading: boolean; error: string; onRetry: () => void
} & SaveProps) {
  const now = useClock()
  return <section className={pageWidth + ' py-10 sm:py-16'}>
    <h1 className={pageTitle}>Saved events</h1>
    <p className="mb-8 mt-3 text-fg-muted">{events.length} saved {events.length === 1 ? 'event' : 'events'}</p>
    {loading ? <Skeleton label="Loading saved events"/> : error ? <EmptyState title="Saved events couldn’t load">
      <p role="alert">{error}</p><Button onClick={onRetry}>Try again</Button>
    </EmptyState> : events.length ? <div className={cardGrid}>{events.map(event => <EventCard key={event.id} event={event} now={now} {...save}/>)}</div>
      : <EmptyState title="Nothing saved yet" icon={<Heart size={32}/>}><p className="text-fg-muted">Tap the heart on an event to find it here later.</p><Link to="/" className={primary}>Explore events</Link></EmptyState>}
  </section>
}
