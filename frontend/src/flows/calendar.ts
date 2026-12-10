import type { Booking } from './api'

function utcStamp(iso: string) {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function textValue(value: string) {
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/([,;])/g, '\\$1')
}

const utf8 = new TextEncoder()
function folded(line: string) {
  let result = ''
  let bytes = 0
  for (const character of line) {
    const width = utf8.encode(character).length
    if (bytes + width > 75) {
      result += '\r\n '
      bytes = 1
    }
    result += character
    bytes += width
  }
  return result
}

export function bookingCalendar(booking: Booking) {
  const stamp = utcStamp(booking.booked_at)
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Afterhours//Event Tickets//EN',
    'BEGIN:VEVENT', 'UID:' + booking.id + '-' + stamp + '@afterhours.invalid',
    'DTSTAMP:' + stamp, 'DTSTART:' + utcStamp(booking.event.starts_at),
    'SUMMARY:' + textValue(booking.event.name), 'LOCATION:' + textValue(booking.event.venue),
    'DESCRIPTION:Afterhours booking #' + booking.id + ' (' + booking.tickets + (booking.tickets === 1 ? ' ticket)' : ' tickets)'),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(folded).join('\r\n')
}
