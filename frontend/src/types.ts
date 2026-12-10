export interface EventItem {
  id: number
  code: string
  name: string
  venue: string
  category: string
  starts_at: string
  price_paise: number
  seats_available: number
  image_url: string
  description: string
}

export interface Session {
  access_token: string
  token_type: string
  user: { id: number; name: string; email: string; role: 'user' | 'admin' }
}

export type FlowView = 'auth' | 'booking' | 'bookings' | 'admin'
