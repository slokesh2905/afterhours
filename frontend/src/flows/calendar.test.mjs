import test from 'node:test'
import assert from 'node:assert/strict'
import { bookingCalendar } from './calendar.ts'

const ticket = {
  id: 42, booked_at: '2026-12-10T06:00:00Z', tickets: 2,
  event: { name: 'Print, Ink; Club', venue: 'Studio\\Nine\r\nRoom 2', starts_at: '2027-03-01T20:00:00+05:30' },
}

test('exports the advertised start in UTC and keeps a stable UID across venue changes', () => {
  const text = bookingCalendar(ticket)
  const updated = bookingCalendar({ ...ticket, event: { ...ticket.event, venue: 'New venue' } })
  assert.equal(text.match(/^UID:(.+)$/m)[1], updated.match(/^UID:(.+)$/m)[1])
  assert.match(text, /DTSTART:20270301T143000Z\r\n/)
  assert.doesNotMatch(text, /DTEND:|DURATION:/)
  assert.ok(text.endsWith('END:VCALENDAR\r\n'))
})

test('escapes delimiters, embedded line breaks and backslashes in event details', () => {
  const text = bookingCalendar(ticket)
  assert.ok(text.includes('SUMMARY:Print\\, Ink\\; Club\r\n'))
  assert.ok(text.includes('LOCATION:Studio\\\\Nine\\nRoom 2\r\n'))
  assert.doesNotMatch(text.replaceAll('\r\n', ''), /[\r\n]/)
})

test('folds long UTF-8 titles at 75 octets and preserves characters when unfolded', () => {
  const name = 'ಬೆಂಗಳೂರು 🎵 '.repeat(12)
  const text = bookingCalendar({ ...ticket, event: { ...ticket.event, name } })
  for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75)
  assert.ok(text.replaceAll('\r\n ', '').includes('SUMMARY:' + name + '\r\n'))
})
