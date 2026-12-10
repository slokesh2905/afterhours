import type { EventItem } from './types'

export interface Filters {
  query: string
  category: string
  from: string
  to: string
  min: string
  max: string
}

export const defaultFilters: Filters = { query: '', category: 'All events', from: '', to: '', min: '', max: '' }
const localDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
})
export function filterEvents(events: EventItem[], filters: Filters) {
  const query = filters.query.trim().toLowerCase()
  return events.filter(event => {
    const date = localDate.format(new Date(event.starts_at))
    return (!query || [event.name, event.venue, event.category].some(value => value.toLowerCase().includes(query)))
      && (filters.category === 'All events' || filters.category === event.category)
      && (!filters.from || date >= filters.from)
      && (!filters.to || date <= filters.to)
      && (!filters.min || event.price_paise >= Number(filters.min) * 100)
      && (!filters.max || event.price_paise <= Number(filters.max) * 100)
  })
}

export function bookingLabel(event: EventItem, now: number) {
  if (new Date(event.starts_at).getTime() <= now) return 'Started'
  return event.seats_available > 0 ? 'Book' : 'Sold out'
}

export function dateLabel(value: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'Asia/Kolkata' }).format(new Date(value))
}

export function priceLabel(value: number) {
  return value === 0 ? 'Free' : new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
  }).format(value / 100)
}
