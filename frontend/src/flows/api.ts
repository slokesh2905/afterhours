import type { EventItem } from '../types'

export type Booking = {
  id: number
  user_id: number
  event: EventItem
  tickets: number
  unit_price_paise: number
  total_price_paise: number
  booked_at: string
  status: 'confirmed' | 'cancelled'
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

type ApiOptions = { method?: string; token?: string; data?: unknown; signal?: AbortSignal; onHeaders?: (headers: Headers) => void }

export async function request<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' })
  if (options.token) headers.set('Authorization', 'Bearer ' + options.token)
  if (options.data !== undefined) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch('/api' + path, {
      method: options.method ?? 'GET', headers, signal: options.signal,
      body: options.data === undefined ? undefined : JSON.stringify(options.data),
    })
  } catch (err) {
    if (options.signal?.aborted) throw err
    throw new Error('Could not reach the booking service. Check your connection and try again.')
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && options.token) {
      window.dispatchEvent(new Event('afterhours:session-expired'))
      throw new ApiError(401, 'Your session has expired. Sign in again to continue.')
    }
    const detail = data.detail
    const message = Array.isArray(detail)
      ? detail.map((item) => [item.loc?.at(-1), item.msg].filter(Boolean).join(' — ')).join('. ')
      : typeof detail === 'string' ? detail : 'The request could not be completed. Please try again.'
    throw new ApiError(response.status, message)
  }
  options.onHeaders?.(response.headers)
  return data as T
}

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Please try again.'

export type Hold = { event: EventItem; tickets: number; total_price_paise: number; kind: 'checkout' | 'offer'; expires_at: string }
export type WaitlistEntry = {
  event: EventItem; position: number; tickets: number; waiting: boolean; seats_back: boolean
  offer: { tickets: number; expires_at: string } | null
}
export type SalesTotals = {
  tickets_sold: number; bookings: number; cancelled_bookings: number; revenue_paise: number
  fill_rate: number; waitlist_count: number; seats_available: number
}
export type SalesReport = { totals: SalesTotals; events: (SalesTotals & { event: EventItem })[] }

export async function discover(query: URLSearchParams, signal: AbortSignal) {
  let count: string | null = null
  const events = await request<EventItem[]>('/discover?' + query, {
    signal, onHeaders: headers => { count = headers.get('X-Total-Count') },
  })
  return { events, total: count === null ? events.length : Number(count) }
}

export const eventDetail = (id: string, signal: AbortSignal) => request<EventItem>('/discover/' + encodeURIComponent(id), { signal })
export const savedEvents = (token: string, signal: AbortSignal) => request<EventItem[]>('/saved/me', { token, signal })
export const setSaved = (id: number, saved: boolean, token: string) =>
  request<void>(`/events/${id}/save`, { token, method: saved ? 'PUT' : 'DELETE' })
export const joinWaitlist = (id: number, token: string, tickets = 1) =>
  request<void>(`/events/${id}/waitlist`, { token, method: 'POST', data: { tickets } })
export const myHolds = (token: string, signal: AbortSignal) => request<Hold[]>('/holds/me', { token, signal })
export const placeHold = (id: number, tickets: number, token: string) =>
  request<Hold>(`/events/${id}/hold`, { token, method: 'POST', data: { tickets } })
export const releaseHold = (id: number, token: string) => request<void>(`/events/${id}/hold`, { token, method: 'DELETE' })
export const leaveWaitlist = (id: number, token: string) =>
  request<void>(`/events/${id}/waitlist`, { token, method: 'DELETE' })
export const myWaitlist = (token: string, signal: AbortSignal) => request<WaitlistEntry[]>('/waitlist/me', { token, signal })
export const adminSales = (token: string, signal: AbortSignal) => request<SalesReport>('/admin/sales', { token, signal })
