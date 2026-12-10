import assert from 'node:assert/strict'
import test from 'node:test'
import { canBook, canCancel, changedDetails, datetimeInBengaluru, fromBengaluruTime, rupeesToPaise } from './tickets.ts'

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
