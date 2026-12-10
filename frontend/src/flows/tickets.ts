type TimedEvent = { starts_at: string }

export function canBook(event: TimedEvent & { seats_available: number }, now = Date.now()) {
  return event.seats_available > 0 && Date.parse(event.starts_at) > now
}

export function canCancel(booking: { event: TimedEvent; status: string }, now = Date.now()) {
  return booking.status === 'confirmed' && Date.parse(booking.event.starts_at) > now
}

export function datetimeInBengaluru(iso: string) {
  // India has one time zone and does not observe daylight saving.
  return new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 16)
}

export function fromBengaluruTime(value: string) {
  return new Date(value + '+05:30').toISOString()
}

export function changedDetails(original: TimedEvent, edited: TimedEvent) {
  const initialValues = new Map(Object.entries(original))
  return Object.fromEntries(Object.entries(edited).filter(([key, value]) => {
    // The form edits showtime to the minute. Preserve the original instant on unrelated edits.
    if (key === 'starts_at') return datetimeInBengaluru(original.starts_at) !== datetimeInBengaluru(value)
    return initialValues.get(key) !== value
  }))
}

export function rupeesToPaise(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
    throw new Error('Enter a price in rupees with up to two decimal places.')
  }
  const [whole, fraction = ''] = value.split('.')
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(result)) throw new Error('Enter a smaller price.')
  return result
}

export function money(paise: number) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', minimumFractionDigits: paise % 100 ? 2 : 0,
  }).format(paise / 100)
}

export function showTime(iso: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short',
    year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(new Date(iso)) + ' IST'
}
