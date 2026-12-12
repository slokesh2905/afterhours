import type { EventItem } from './types'
import type { Booking } from './flows/api'

export interface Filters {
  query: string
  category: string
  from: string
  to: string
  min: string
  max: string
}

export const defaultFilters: Filters = { query: '', category: 'All events', from: '', to: '', min: '', max: '' }
export type Sort = 'date' | 'price_asc' | 'price_desc' | 'seats_left'
export const pageSize = 6

export function buildQuery(filters: Filters, sort: Sort, page: number) {
  const params = new URLSearchParams({ sort, limit: String(pageSize), offset: String((page - 1) * pageSize) })
  if (filters.query.trim()) params.set('q', filters.query.trim())
  if (filters.category !== defaultFilters.category) params.set('category', filters.category)
  if (filters.from) params.set('date_from', filters.from + 'T00:00:00+05:30')
  if (filters.to) params.set('date_to', filters.to + 'T23:59:59.999+05:30')
  if (filters.min !== '') params.set('min_price_paise', String(Math.round(Number(filters.min) * 100)))
  if (filters.max !== '') params.set('max_price_paise', String(Math.round(Number(filters.max) * 100)))
  return params
}

export function countdown(startsAt: string, now = Date.now()) {
  const remaining = Date.parse(startsAt) - now
  if (remaining <= 0) return 'Started'
  const minutes = Math.ceil(remaining / 60_000)
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return `Starts in ${Math.floor(hours / 24)}d ${hours % 24}h`
  if (hours) return `Starts in ${hours}h ${minutes % 60}m`
  return `Starts in ${minutes}m`
}

export function urgency(seats: number) {
  return seats >= 1 && seats <= 10 ? `Only ${seats} left` : null
}

export function fillPercent(rate: number) {
  return `${Math.round(rate * 100)}%`
}

export function bookingTabs(items: Booking[], now = Date.now()) {
  const tabs: Record<'upcoming' | 'past' | 'cancelled', Booking[]> = { upcoming: [], past: [], cancelled: [] }
  for (const item of items) {
    if (item.status === 'cancelled') tabs.cancelled.push(item)
    else if (Date.parse(item.event.starts_at) <= now) tabs.past.push(item)
    else tabs.upcoming.push(item)
  }
  return tabs
}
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
