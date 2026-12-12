import assert from 'node:assert/strict'
import test from 'node:test'
import { WAITLIST_MAX, bookableSeats, canBook, canCancel, changedDetails, clockLabel, datetimeInBengaluru, fromBengaluruTime, rupeesToPaise, secondsLeft, ticketLimit } from './tickets.ts'

const startsAt = '2027-03-01T10:30:00Z'
const event = { starts_at: startsAt, seats_available: 2 }
const before = Date.parse(startsAt) - 1

test('booking closes at showtime or when stock runs out', () => {
  assert.equal(canBook(event, before), true)
  assert.equal(canBook(event, before + 1), false)
  assert.equal(canBook({ ...event, seats_available: 0 }, before), false)
})

test('only a confirmed ticket for a future event offers cancellation', () => {
  const booking = { event, status: 'confirmed' }
  assert.equal(canCancel(booking, before), true)
  assert.equal(canCancel(booking, before + 1), false)
  assert.equal(canCancel({ ...booking, status: 'cancelled' }, before), false)
})

test('Bengaluru local event times round-trip in any browser timezone', () => {
  assert.equal(datetimeInBengaluru(startsAt), '2027-03-01T16:00')
  assert.equal(fromBengaluruTime('2027-03-01T16:00'), '2027-03-01T10:30:00.000Z')
})

test('ticket prices preserve paise and reject invalid precision', () => {
  assert.equal(rupeesToPaise('499.95'), 49995)
  assert.equal(rupeesToPaise('499.9'), 49990)
  assert.equal(rupeesToPaise('0'), 0)
  assert.throws(() => rupeesToPaise('1.005'))
  assert.throws(() => rupeesToPaise('-10'))
})

test('editing only the venue preserves newer inventory, title, and sub-minute start time', () => {
  const original = { name: 'Print Club', venue: 'Studio A', starts_at: '2027-03-01T10:30:12.345Z' }
  const form = { ...original, venue: 'Studio B', starts_at: '2027-03-01T10:30:00.000Z' }
  assert.deepEqual(changedDetails(original, form), { venue: 'Studio B' })
})

test('seats other people are holding cannot be booked, but your own hold or offer always can', () => {
  assert.equal(bookableSeats({ seats_available: 2 }), 2)
  assert.equal(bookableSeats({ seats_available: 2, seats_held: 2 }), 0)
  assert.equal(bookableSeats({ seats_available: 2, seats_held: 2 }, 2), 2)
  assert.equal(bookableSeats({ seats_available: 3, seats_held: 2 }, 1), 2)
  assert.equal(bookableSeats({ seats_available: 1, seats_held: 3 }), 0)
})

test('the Book button follows what this person can book, not raw stock', () => {
  const held = { ...event, seats_held: 2 }
  assert.equal(canBook(held, before), false)
  assert.equal(canBook(held, before, 2), true)
  assert.equal(canBook(held, before + 1, 2), false)
})

test('a hold countdown rounds up, never goes negative and reads as m:ss', () => {
  const now = 1_000_000
  assert.equal(secondsLeft(new Date(now + 90_500).toISOString(), now), 91)
  assert.equal(secondsLeft(new Date(now - 5).toISOString(), now), 0)
  assert.equal(clockLabel(247), '4:07')
  assert.equal(clockLabel(0), '0:00')
  assert.equal(clockLabel(600), '10:00')
})

test('the ticket chooser follows bookable seats, and opens up to a cap when you can only queue', () => {
  assert.equal(WAITLIST_MAX, 10)
  assert.equal(ticketLimit({ seats_available: 3 }), 3)
  assert.equal(ticketLimit({ seats_available: 0 }), WAITLIST_MAX)
  assert.equal(ticketLimit({ seats_available: 2, seats_held: 2 }), WAITLIST_MAX)
  assert.equal(ticketLimit({ seats_available: 2, seats_held: 2 }, 2), 2)
})
