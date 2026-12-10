import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, LogOut, MapPin, Search, Settings2, Ticket, UserRound, X } from 'lucide-react'
import { Lineup, Spotlight } from './EventCatalogue'
import { defaultFilters } from './discovery'
import FlowPanel from './flows/FlowPanel'
import type { EventItem, FlowView, Session } from './types'

const sessionKey = 'afterhours.session'
function readSession(): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(sessionKey) || 'null')
    return session?.access_token && session?.user?.id ? session : null
  } catch { return null }
}

function Brand() {
  return <span className="wordmark"><img src="/mark.svg" alt=""/>afterhours<span className="brand-stop">.</span></span>
}

export default function App() {
  const [session, setSession] = useState<Session | null>(readSession)
  const [events, setEvents] = useState<EventItem[]>([])
  const [load, setLoad] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState(defaultFilters)
  const [selected, setSelected] = useState<EventItem | null>(null)
  const [view, setView] = useState<FlowView | null>(null)
  const [returnTo, setReturnTo] = useState<FlowView | null>(null)
  const [menu, setMenu] = useState(false)
  const [mobileSearch, setMobileSearch] = useState(false)
  const [now, setNow] = useState(Date.now)
  const searchRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const refresh = useCallback(() => setLoad(value => value + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    fetch('/api/discover', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Please check your connection and try again.')
        const catalog: EventItem[] = await response.json()
        if (!controller.signal.aborted) setEvents(catalog)
      })
      .catch(() => { if (!controller.signal.aborted) setError('Please check your connection and try again.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [load])

  useEffect(() => {
    const starts = events.map(event => Date.parse(event.starts_at)).filter(start => start > now)
    if (!starts.length) return
    // Browser timers are signed 32-bit values. Recheck distant dates in bounded intervals.
    const delay = Math.min(Math.max(1, Math.min(...starts) - Date.now()), 2_147_483_647)
    const timer = window.setTimeout(() => setNow(Date.now()), delay)
    return () => window.clearTimeout(timer)
  }, [events, now])

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !view) {
        event.preventDefault()
        setMobileSearch(true)
        requestAnimationFrame(() => searchRef.current?.focus())
      }
      if (event.key === 'Escape') { setMobileSearch(false); setMenu(false) }
    }
    function dismissMenu(event: PointerEvent) { if (!menuRef.current?.contains(event.target as Node)) setMenu(false) }
    document.addEventListener('keydown', shortcut)
    document.addEventListener('pointerdown', dismissMenu)
    return () => { document.removeEventListener('keydown', shortcut); document.removeEventListener('pointerdown', dismissMenu) }
  }, [view])

  useEffect(() => {
    const expired = () => {
      sessionStorage.removeItem(sessionKey)
      setSession(null)
      setReturnTo(view === 'admin' ? null : view)
      setView('auth')
    }
    window.addEventListener('afterhours:session-expired', expired)
    return () => window.removeEventListener('afterhours:session-expired', expired)
  }, [view])

  const handleSession = (next: Session | null) => {
    if (next) sessionStorage.setItem(sessionKey, JSON.stringify(next))
    else sessionStorage.removeItem(sessionKey)
    setSession(next)
    setMenu(false)
    setView(next && returnTo !== 'auth' ? returnTo : null)
    setReturnTo(null)
    refresh()
  }
  const open = (target: FlowView) => {
    setMenu(false)
    if (target === 'auth' || (!session && ['bookings', 'admin'].includes(target))) {
      setReturnTo(target === 'auth' ? (view === 'booking' ? view : null) : target)
      setView('auth')
    } else setView(target)
  }
  const openEvent = (event: EventItem) => { setSelected(event); setView('booking') }
  const scrollLineup = () => document.getElementById('lineup')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const discover = () => { setFilters(defaultFilters); setView(null); setMobileSearch(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const latest = events.find(e => e.id === selected?.id) || null
  const cardEvents = [...events.filter(e => e.image_url !== '/images/hero.jpg'), ...events.filter(e => e.image_url === '/images/hero.jpg')]

  return <>
    <a href="#lineup" className="skip-link">Skip to events</a>
    <header className="masthead"><div className="page-width masthead-row">
      <button className="brand-button" aria-label="Afterhours home" onClick={discover}><Brand/></button>
      <nav className="main-nav" aria-label="Main navigation"><button className="current" onClick={discover}>Discover</button><button onClick={() => open('bookings')}>My bookings</button></nav>
      <div className={'global-search ' + (mobileSearch ? 'is-open' : '')}>
        <Search size={17}/><input ref={searchRef} type="search" aria-label="Search events, venues or categories" placeholder="Search events, venues…" value={filters.query}
          onChange={e => setFilters(f => ({ ...f, query: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') { searchRef.current?.blur(); setMobileSearch(false); scrollLineup() } }}/>
        <kbd>Ctrl K</kbd><button className="close-search" aria-label="Close search" onClick={() => setMobileSearch(false)}><X size={18}/></button>
      </div>
      <div className="masthead-end"><span className="city-label"><MapPin size={16}/> Bengaluru</span>
        <button className="mobile-search-button" aria-label="Search events" onClick={() => { setMobileSearch(true); requestAnimationFrame(() => searchRef.current?.focus()) }}><Search size={20}/></button>
        {session ? <div className="account-wrap" ref={menuRef}><button className="account-button" onClick={() => setMenu(!menu)} aria-expanded={menu}><UserRound size={16}/><span>{session.user.name.split(' ')[0]}</span><ChevronDown size={14}/></button>
          {menu && <div className="account-menu"><button onClick={() => open('bookings')}><Ticket size={16}/>My bookings</button>{session.user.role === 'admin' && <button onClick={() => open('admin')}><Settings2 size={16}/>Manage events</button>}<button onClick={() => handleSession(null)}><LogOut size={16}/>Sign out</button></div>}
        </div> : <button className="account-button" onClick={() => open('auth')}><UserRound size={16}/>Sign in</button>}
      </div>
    </div></header>
    <main className="page-width">
      {!filters.query.trim() && <Spotlight events={events} onBook={openEvent} now={now}/>}
      <Lineup events={cardEvents} filters={filters} onFilter={setFilters} onBook={openEvent} now={now} loading={loading} error={error} onRetry={refresh}/>
    </main>
    <footer><div className="page-width footer-row"><button className="brand-button" aria-label="Afterhours home" onClick={discover}><Brand/></button><span><MapPin size={15}/> Bengaluru, India</span><button className="footer-bookings" onClick={() => open('bookings')}>My bookings</button></div></footer>
    {view && <FlowPanel view={view} event={latest} events={events} session={session} onSession={handleSession} onClose={() => { setView(null); setReturnTo(null) }} onRefresh={refresh} onView={open}/>}
  </>
}

