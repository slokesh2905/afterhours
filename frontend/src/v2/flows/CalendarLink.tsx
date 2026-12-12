import { useMemo } from 'react'
import { CalendarPlus } from 'lucide-react'
import { secondary } from '../../ui'
import type { Booking } from '../../flows/api'
import { bookingCalendar } from '../../flows/calendar'
import { canCancel } from '../../flows/tickets'

export function CalendarLink({ booking }: { booking: Booking }) {
  const href = useMemo(() => 'data:text/calendar;charset=utf-8,' + encodeURIComponent(bookingCalendar(booking)), [booking])
  if (!canCancel(booking)) return null
  return <a className={secondary} href={href} download={'afterhours-' + booking.id + '.ics'}>
    <CalendarPlus size={16} aria-hidden="true" /> Add to calendar
  </a>
}
