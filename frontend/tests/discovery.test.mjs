import test from 'node:test'
import assert from 'node:assert/strict'
import { filterEvents, defaultFilters, bookingLabel } from '../src/discovery.ts'

const events = [
  { id: 1, name: 'After Dark', category: 'Music', venue: 'The Warehouse', starts_at: '2027-01-02T18:45:00Z', price_paise: 50000, seats_available: 2 },
  { id: 2, name: 'Late Laughs', category: 'Comedy', venue: 'The Warehouse', starts_at: '2027-01-03T12:30:00Z', price_paise: 70000, seats_available: 0 },
  { id: 3, name: 'Studio Night', category: 'Art', venue: 'East Hall', starts_at: '2027-01-04T10:00:00Z', price_paise: 0, seats_available: 12 },
]

test('discovery combines text, category, inclusive local dates and rupee price filters', () => {
  const filters = { ...defaultFilters, query: ' wareHOUSE ', category: 'Music', from: '2027-01-03', to: '2027-01-03', min: '500', max: '500' }
  assert.deepEqual(filterEvents(events, filters).map(e => e.id), [1])
})

test('free price ceiling excludes paid events and reset restores every result', () => {
  assert.deepEqual(filterEvents(events, { ...defaultFilters, max: '0' }).map(e => e.id), [3])
  assert.equal(filterEvents(events, defaultFilters).length, 3)
})

test('booking is unavailable from the event start, or immediately when sold out', () => {
  assert.equal(bookingLabel(events[0], new Date(events[0].starts_at).getTime()), 'Started')
  assert.equal(bookingLabel(events[1], 0), 'Sold out')
  assert.equal(bookingLabel(events[0], 0), 'Book')
})
