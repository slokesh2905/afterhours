import { useEffect, useState, type FormEvent } from 'react'
import type { EventItem, Session } from '../types'
import { errorMessage, request } from './api'
import { changedDetails, datetimeInBengaluru, fromBengaluruTime, money, rupeesToPaise, showTime } from './tickets'

type Editor = { kind: 'new' } | { kind: 'edit' | 'seats' | 'delete'; event: EventItem }
const art = ['music', 'art', 'food', 'comedy', 'sport', 'theatre', 'hero'].map(name => '/images/' + name + '.jpg')

export function Admin({ session, onRefresh }: { session: Session; onRefresh: () => void }) {
  const [events, setEvents] = useState<EventItem[]>([])
  const [editor, setEditor] = useState<Editor | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    request<EventItem[]>('/events', { token: session.access_token, signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setEvents(result) })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [session.access_token, revision])

  function start(next: Editor | null) {
    setNotice('')
    setError('')
    setEditor(next)
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || !editor) return
    const form = new FormData(e.currentTarget)
    const value = (name: string) => String(form.get(name) ?? '').trim()
    const token = session.access_token
    setBusy(true)
    setError('')
    try {
      if (editor.kind === 'delete') {
        await request('/events/' + editor.event.id, { method: 'DELETE', token })
        setNotice('Event deleted.')
      } else if (editor.kind === 'seats') {
        await request(`/events/${editor.event.id}/add-seats`, { method: 'POST', token, data: { seats: Number(value('seats')) } })
        setNotice('Seats added to ' + editor.event.name + '.')
      } else {
        const data = {
          code: value('code'), name: value('name'), venue: value('venue'), category: value('category'),
          starts_at: fromBengaluruTime(value('starts_at')), price_paise: rupeesToPaise(value('price')),
          image_url: value('image_url'), description: value('description'),
          ...(editor.kind === 'new' ? { seats_available: Number(value('seats')) } : {}),
        }
        if (editor.kind === 'new') {
          await request('/events', { method: 'POST', token, data })
          setNotice('Event created.')
        } else {
          const changes = changedDetails(editor.event, data)
          if (Object.keys(changes).length) {
            await request('/events/' + editor.event.id, { method: 'PUT', token, data: changes })
            setNotice('Event updated.')
          } else setNotice('No changes to save.')
        }
      }
      setEditor(null)
      setRevision(n => n + 1)
      onRefresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally { setBusy(false) }
  }

  const selected = editor && editor.kind !== 'new' ? editor.event : undefined
  const heading = editor ? { new: 'Create an event', edit: 'Edit event', seats: 'Add seats', delete: 'Delete event?' }[editor.kind] : 'Manage events'

  return <section className="af-body">
    <h2 id="af-title">{heading}</h2>
    {error && <div className="af-error" role="alert">{error} {!editor && <button className="af-link" onClick={() => setRevision(n => n + 1)}>Retry</button>}</div>}
    {notice && <p className="af-notice" role="status">{notice}</p>}
    {editor ? <form className="af-form" onSubmit={submit}>
      {editor.kind === 'new' || editor.kind === 'edit' ? <>
        <label>Event name<input name="name" defaultValue={selected?.name} required maxLength={160} /></label>
        <div className="af-pair">
          <label>Unique event code<input name="code" defaultValue={selected?.code} required maxLength={40} /></label>
          <label>Category<input name="category" list="af-categories" defaultValue={selected?.category} required maxLength={60} /></label>
        </div>
        <datalist id="af-categories">{Array.from(new Set(['Music', 'Comedy', 'Art', 'Food', 'Sport', 'Theatre', ...events.map(i => i.category)])).map(i => <option key={i}>{i}</option>)}</datalist>
        <label>Venue<input name="venue" defaultValue={selected?.venue} required maxLength={160} /></label>
        <label>Start date and time (Bengaluru, IST)<input type="datetime-local" name="starts_at" defaultValue={selected ? datetimeInBengaluru(selected.starts_at) : ''} required /></label>
        <div className="af-pair"><label>Price per ticket (₹)<input type="number" min="0" step="0.01" name="price" defaultValue={selected ? selected.price_paise / 100 : ''} required /></label>
          {editor.kind === 'new' && <label>Seats available<input type="number" min="0" step="1" name="seats" required /></label>}
        </div>
        <label>Event image<select name="image_url" defaultValue={selected?.image_url ?? art[0]}>
          <option value="">Category default</option>
          {Array.from(new Set([...(selected?.image_url ? [selected.image_url] : []), ...art])).map(url => <option key={url} value={url}>{url.split('/').at(-1)?.split('.')[0]}</option>)}
        </select></label>
        <label>Description<textarea name="description" defaultValue={selected?.description} rows={3} maxLength={2000} /></label>
      </> : editor.kind === 'seats' ? <>
        <p>{editor.event.name} has {editor.event.seats_available} seats available.</p>
        <label>Additional seats<input type="number" name="seats" min="1" step="1" required /></label>
      </> : <p>Delete <strong>{editor.event.name}</strong>? Events with booking history must be kept.</p>}
      <div className="af-actions"><button type="button" className="af-secondary" disabled={busy} onClick={() => start(null)}>Back</button>
        <button className={editor.kind === 'delete' ? 'af-danger' : 'af-primary'} disabled={busy}>
          {busy ? 'Saving…' : { new: 'Create event', edit: 'Save changes', seats: 'Add seats', delete: 'Delete event' }[editor.kind]}
        </button></div>
    </form> : <>
      <div className="af-list-head"><p>{loading ? 'Loading events…' : events.length + ' upcoming events'}</p>
        <button className="af-primary" onClick={() => start({ kind: 'new' })}>Create event</button></div>
      <div className="af-manage-list">{events.map(event => <article key={event.id}>
        <span className="af-kicker">{event.code}</span>
        <h3>{event.name}</h3><p>{showTime(event.starts_at)} · {event.venue}</p>
        <p>{money(event.price_paise)} per ticket · {event.seats_available} seats available</p>
        <div className="af-actions"><button className="af-secondary" onClick={() => start({ kind: 'edit', event })}>Edit</button>
          <button className="af-secondary" onClick={() => start({ kind: 'seats', event })}>Add seats</button>
          <button className="af-delete-link" onClick={() => start({ kind: 'delete', event })}>Delete</button></div>
      </article>)}</div>
    </>}
  </section>
}
