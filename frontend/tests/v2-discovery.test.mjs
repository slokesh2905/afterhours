import test from 'node:test'
import assert from 'node:assert/strict'
import { bookingTabs, buildQuery, countdown, fillPercent, urgency } from '../src/discovery.ts'

test('discovery encodes Bengaluru calendar dates, paise and second page offset', () => {
  const query = buildQuery({ query: ' Art & food ', category: 'Art', from: '2027-01-01', to: '2027-01-03', min: '10.29', max: '0' }, 'price_desc', 2)
  assert.deepEqual(Object.fromEntries(query), {
    q: 'Art & food', category: 'Art', date_from: '2027-01-01T00:00:00+05:30',
    date_to: '2027-01-03T23:59:59.999+05:30', min_price_paise: '1029', max_price_paise: '0',
    sort: 'price_desc', limit: '6', offset: '6',
  })
})

test('ticket state labels and sales percentage respect boundaries', () => {
  const now = Date.parse('2027-01-01T00:00Z')
  assert.equal(countdown('2027-01-03T04:00Z', now), 'Starts in 2d 4h')
  assert.equal(countdown('2027-01-01T00:00Z', now), 'Started')
  assert.equal(urgency(0), null)
  assert.equal(urgency(10), 'Only 10 left')
  assert.equal(urgency(11), null)
  assert.equal(fillPercent(2 / 3), '67%')
})

test('only future confirmed bookings are upcoming', () => {
  const now = Date.parse('2027-01-01T00:00Z')
  const items = [
    { status: 'confirmed', event: { starts_at: '2027-01-02T00:00Z' } },
    { status: 'confirmed', event: { starts_at: '2027-01-01T00:00Z' } },
    { status: 'cancelled', event: { starts_at: '2027-01-02T00:00Z' } },
  ]
  assert.deepEqual(bookingTabs(items, now), { upcoming: [items[0]], past: [items[1]], cancelled: [items[2]] })
})
