import test from 'node:test'
import assert from 'node:assert/strict'
import { bookingLabel, buildQuery, defaultFilters } from '../src/discovery.ts'

test('free price ceiling is sent and reset clears every filter', () => {
  assert.equal(buildQuery({ ...defaultFilters, max: '0' }, 'date', 1).get('max_price_paise'), '0')
  assert.deepEqual(Object.fromEntries(buildQuery(defaultFilters, 'date', 1)), { sort: 'date', limit: '6', offset: '0' })
})

test('booking is unavailable from the event start, or immediately when sold out', () => {
  const event = { starts_at: '2027-01-02T18:45:00Z', seats_available: 2 }
  assert.equal(bookingLabel(event, Date.parse(event.starts_at)), 'Started')
  assert.equal(bookingLabel({ ...event, seats_available: 0 }, 0), 'Sold out')
  assert.equal(bookingLabel(event, 0), 'Book')
})
