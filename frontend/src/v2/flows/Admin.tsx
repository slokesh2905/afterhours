import { useEffect, useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EventPhoto, eventDate } from '../EventCatalogue'
import { priceLabel } from '../../discovery'
import type { EventItem, Session } from '../../types'
import { Button, Card, Dialog, EmptyState, Input, Skeleton, Toast, errorClass, fieldClass, pageTitle, pageWidth, secondary } from '../../ui'
import { errorMessage, request } from '../../flows/api'
import { changedDetails, datetimeInBengaluru, fromBengaluruTime, rupeesToPaise } from '../../flows/tickets'

type Editor = { kind: 'new' } | { kind: 'edit' | 'seats' | 'delete'; event: EventItem }
const art = ['music', 'art', 'food', 'comedy', 'sport', 'theatre', 'hero'].map(name => '/images/' + name + '.jpg')

export function Admin({ session }: { session: Session }) {
  const [events, setEvents] = useState<EventItem[]>([])
  const [editor, setEditor] = useState<Editor | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const token = session.access_token

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    request<EventItem[]>('/events', { token, signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setEvents([...result].reverse()) })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token, revision])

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
    } catch (err) { setError(errorMessage(err)) }
    finally { setBusy(false) }
  }

  const selected = editor && editor.kind !== 'new' ? editor.event : undefined
  const editing = editor?.kind === 'new' || editor?.kind === 'edit'
  const heading = editor?.kind === 'new' ? 'New event' : editing ? 'Edit event' : 'Manage events'
  return <section className={pageWidth + ' py-10 sm:py-16'}>
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><h1 className={pageTitle}>{heading}</h1>
      {!editing && <p className="mt-3 text-fg-muted">{events.length} upcoming events · All times in IST</p>}</div>
      {!editing && <div className="flex flex-wrap gap-2"><Link to="/admin/sales" className={secondary}>Sales dashboard</Link>
        <Button onClick={() => start({ kind: 'new' })}><Plus size={17}/> Create event</Button></div>}
    </div>
    {notice && <Toast onClose={() => setNotice('')}>{notice}</Toast>}
    {editing ? <Card className="max-w-3xl p-5 sm:p-8"><form className="grid gap-5" onSubmit={submit}>
      <Input label="Event name" name="name" defaultValue={selected?.name} required maxLength={160}/>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><Input label="Unique event code" name="code" defaultValue={selected?.code} required maxLength={40} aria-invalid={error.toLowerCase().includes('code') || undefined} aria-describedby={error.toLowerCase().includes('code') ? 'event-form-error' : undefined}/>
          {error.toLowerCase().includes('code') && <p id="event-form-error" role="alert" className="mt-1 text-body-sm text-danger">{error}</p>}</div>
        <Input label="Category" name="category" list="event-categories" defaultValue={selected?.category} required maxLength={60}/>
      </div>
      <datalist id="event-categories">{[...new Set(['Music', 'Comedy', 'Art', 'Food', 'Sport', 'Theatre', ...events.map(event => event.category)])].map(category => <option key={category}>{category}</option>)}</datalist>
      <Input label="Venue" name="venue" defaultValue={selected?.venue} required maxLength={160}/>
      <Input label="Start date and time (Bengaluru, IST)" name="starts_at" type="datetime-local" defaultValue={selected ? datetimeInBengaluru(selected.starts_at) : ''} required/>
      <div className="grid gap-4 sm:grid-cols-2"><Input label="Price per ticket (₹)" name="price" type="number" min="0" step="0.01" defaultValue={selected ? selected.price_paise / 100 : ''} required/>
        {editor.kind === 'new' && <Input label="Seats available" name="seats" type="number" min="0" step="1" required/>}</div>
      <label className="grid gap-1.5 text-body-sm font-medium">Event image<select className={fieldClass} name="image_url" defaultValue={selected?.image_url ?? ''}>
        <option value="">Category default</option>
        {[...new Set([...(selected?.image_url ? [selected.image_url] : []), ...art])].map(url => <option key={url} value={url}>{url.split('/').at(-1)?.split('.')[0]}</option>)}
      </select></label>
      <label className="grid gap-1.5 text-body-sm font-medium">Description<textarea className={fieldClass} name="description" defaultValue={selected?.description} rows={4} maxLength={5000}/></label>
      {error && !error.toLowerCase().includes('code') && <p role="alert" className={errorClass}>{error}</p>}
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" disabled={busy} onClick={() => start(null)}>Back</Button>
        <Button disabled={busy}>{busy ? 'Saving…' : editor.kind === 'new' ? 'Create event' : 'Save changes'}</Button></div>
    </form></Card> : <>
      {!editor && error && <p role="alert" className={errorClass + ' mb-4'}>{error} <button className="underline" onClick={() => { setError(''); setRevision(n => n + 1) }}>Retry</button></p>}
      {loading && !events.length ? <Skeleton label="Loading events"/> : !events.length ? <EmptyState title="No upcoming events"/> :
        <Card className="af-manage-list overflow-hidden">
          <div className="hidden grid-cols-[2.5fr_1.35fr_.85fr_.65fr_.8fr_2.1fr] gap-3 bg-surface-sunken px-5 py-3 text-label uppercase text-fg-muted lg:grid">
            {['Event', 'Date & time', 'Category', 'Price', 'Seats left', 'Actions'].map(label => <span key={label}>{label}</span>)}
          </div>
          {events.map(event => <article key={event.id} className="grid grid-cols-2 items-center gap-3 border-t border-line px-4 py-5 text-body-sm lg:grid-cols-[2.5fr_1.35fr_.85fr_.65fr_.8fr_2.1fr] lg:px-5">
            <div className="col-span-2 flex min-w-0 items-center gap-3 lg:col-span-1">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl"><EventPhoto event={event}/></div>
              <div><h2 className="font-bold">{event.name}</h2><p className="text-fg-muted">{event.code} · {event.venue}</p></div>
            </div>
            <p>{eventDate(event)}</p><p>{event.category}</p><p>{priceLabel(event.price_paise)}</p>
            <p className={event.seats_available ? '' : 'font-bold text-danger'}>{event.seats_available ? event.seats_available + ' seats available' : 'Sold out'}</p>
            <div className="col-span-2 flex flex-wrap gap-2 lg:col-span-1">
              <Button variant="secondary" onClick={() => start({ kind: 'edit', event })}><Pencil size={14}/> Edit</Button>
              <Button variant="secondary" onClick={() => start({ kind: 'seats', event })}><Plus size={14}/> Add seats</Button>
              <Button variant="danger" onClick={() => start({ kind: 'delete', event })}><Trash2 size={14}/> Delete</Button>
            </div>
          </article>)}
        </Card>}
    </>}
    {(editor?.kind === 'seats' || editor?.kind === 'delete') && <Dialog title={editor.kind === 'seats' ? 'Add seats' : 'Delete event?'} busy={busy} onClose={() => start(null)}>
      <form className="grid gap-4" onSubmit={submit}>
        {editor.kind === 'seats' ? <><p>{editor.event.name} has {editor.event.seats_available} seats available.</p><Input label="Additional seats" name="seats" type="number" min="1" step="1" required/></>
          : <p>Delete <strong>{editor.event.name}</strong>? Events with booking history must be kept.</p>}
        {error && <p className={errorClass} role="alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button variant="secondary" type="button" disabled={busy} onClick={() => start(null)}>Back</Button>
          <Button variant={editor.kind === 'delete' ? 'danger' : 'primary'} disabled={busy}>{busy ? 'Saving…' : editor.kind === 'delete' ? 'Delete event' : 'Add seats'}</Button></div>
      </form>
    </Dialog>}
  </section>
}
