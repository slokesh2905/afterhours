import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { eventDate } from './EventCatalogue'
import { fillPercent, priceLabel } from '../discovery'
import { adminSales, errorMessage, type SalesReport } from '../flows/api'
import type { Session } from '../types'
import { Button, Card, EmptyState, Skeleton, StatTile, pageTitle, pageWidth, secondary } from '../ui'

export function SalesDashboard({ session }: { session: Session }) {
  const [report, setReport] = useState<SalesReport | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const token = session.access_token
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    adminSales(token, controller.signal)
      .then(data => { if (!controller.signal.aborted) setReport(data) })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)) })
    return () => controller.abort()
  }, [token, revision])

  return <section className={pageWidth + ' py-10 sm:py-16'}>
    <div className="mb-8 flex flex-wrap items-end justify-between gap-3"><div><h1 className={pageTitle}>Sales dashboard</h1><p className="mt-3 text-fg-muted">Ticket sales and inventory across all events.</p></div>
      <Link to="/admin/events" className={secondary}>Manage events</Link></div>
    {error ? <EmptyState title="Sales couldn’t load"><p role="alert">{error}</p><Button onClick={() => setRevision(n => n + 1)}>Try again</Button></EmptyState> :
      !report ? <Skeleton label="Loading sales"/> :
      <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Revenue" value={report.totals.revenue_paise ? priceLabel(report.totals.revenue_paise) : '₹0'} detail="Confirmed bookings"/>
          <StatTile label="Tickets sold" value={report.totals.tickets_sold} detail={report.totals.bookings + ' confirmed bookings'}/>
          <StatTile label="Overall fill" value={fillPercent(report.totals.fill_rate)} detail={report.totals.seats_available + ' seats available'}/>
          <StatTile label="On waitlist" value={report.totals.waitlist_count} detail={report.totals.cancelled_bookings + ' cancelled bookings'}/>
        </div>
        <h2 className="mb-4 mt-10 font-display text-display-md font-extrabold uppercase">Per event</h2>
        {report.events.length === 0 ? <EmptyState title="No events yet"/> : <Card className="overflow-hidden">
          <div className="hidden gap-3 bg-surface-sunken px-5 py-3 text-label uppercase text-fg-muted lg:grid lg:grid-cols-[2fr_repeat(7,minmax(0,1fr))]">
            {['Event', 'Tickets sold', 'Bookings', 'Cancelled', 'Revenue', 'Fill rate', 'Waitlist', 'Seats left'].map(label => <span key={label}>{label}</span>)}
          </div>
          {report.events.map(row => <article key={row.event.id} className="grid grid-cols-2 items-center gap-x-3 gap-y-2 border-t border-line p-5 text-body-sm lg:grid-cols-[2fr_repeat(7,minmax(0,1fr))]">
            <div className="col-span-2 min-w-0 lg:col-span-1"><Link to={'/events/' + row.event.id} className="font-bold">{row.event.name}</Link><p className="text-caption text-fg-muted">{eventDate(row.event)}</p></div>
            {[
              ['Tickets sold', row.tickets_sold], ['Bookings', row.bookings], ['Cancelled', row.cancelled_bookings],
              ['Revenue', row.revenue_paise ? priceLabel(row.revenue_paise) : '₹0'], ['Fill rate', fillPercent(row.fill_rate)],
              ['Waitlist', row.waitlist_count], ['Seats left', row.seats_available],
            ].map(([label, value]) => <div key={label}><span className="block text-caption text-fg-muted lg:sr-only">{label}</span>{value}</div>)}
          </article>)}
        </Card>}
      </>}
  </section>
}
