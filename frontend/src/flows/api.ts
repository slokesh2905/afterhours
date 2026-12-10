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

type ApiOptions = { method?: string; token?: string; data?: unknown; signal?: AbortSignal }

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
  return data as T
}

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Please try again.'
