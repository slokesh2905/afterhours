import test from 'node:test'
import assert from 'node:assert/strict'
import { bookingLabel, buildQuery, defaultFilters } from '../src/discovery.ts'

test('free price ceiling is sent and reset clears every filter', () => {
  assert.equal(buildQuery({ ...defaultFilters, max: '0' }, 'date', 1).get('max_price_paise'), '0')
  assert.deepEqual(Object.fromEntries(buildQuery(defaultFilters, 'date', 1)), { sort: 'date', limit: '6', offset: '0' })
})

test('rupee price filters are sent as whole paise', () => {
  const params = buildQuery({ ...defaultFilters, min: '19.99', max: '1499.5' }, 'date', 1)
  assert.equal(params.get('min_price_paise'), '1999')
  assert.equal(params.get('max_price_paise'), '149950')
})

test('Bengaluru day bounds keep their offset when the query string is encoded', () => {
  const params = buildQuery({ ...defaultFilters, from: '2026-12-20', to: '2026-12-21' }, 'date', 1)
  const encoded = params.toString()
  assert.match(encoded, /date_from=2026-12-20T00%3A00%3A00%2B05%3A30/)
  assert.match(encoded, /date_to=2026-12-21T23%3A59%3A59\.999%2B05%3A30/)
  assert.equal(new URLSearchParams(encoded).get('date_from'), '2026-12-20T00:00:00+05:30')
})

test('later pages continue from the previous page', () => {
  assert.equal(buildQuery(defaultFilters, 'price_asc', 3).get('offset'), '12')
})

test('booking is unavailable from the event start, or immediately when sold out', () => {
  const event = { starts_at: '2027-01-02T18:45:00Z', seats_available: 2 }
  assert.equal(bookingLabel(event, Date.parse(event.starts_at)), 'Started')
  assert.equal(bookingLabel({ ...event, seats_available: 0 }, 0), 'Sold out')
  assert.equal(bookingLabel(event, 0), 'Book')
})

test('an event whose remaining seats are all held reads as on hold, unless the hold is yours', () => {
  const event = { starts_at: '2027-01-02T18:45:00Z', seats_available: 2, seats_held: 2 }
  assert.equal(bookingLabel(event, 0), 'On hold')
  assert.equal(bookingLabel(event, 0, 2), 'Book')
  assert.equal(bookingLabel({ ...event, seats_available: 0, seats_held: 0 }, 0), 'Sold out')
})
