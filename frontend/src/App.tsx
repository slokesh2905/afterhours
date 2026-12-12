import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Compass, Heart, LogOut, MapPin, Moon, Search, Settings2, Sun, Ticket, TrendingUp, UserRound, X } from 'lucide-react'
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Lineup } from './EventCatalogue'
import { Auth } from './flows/Auth'
import { Admin } from './flows/Admin'
import { BookingDetail, type SignIn } from './flows/BookingDetail'
import { BookingConfirmation } from './flows/BookingConfirmation'
import { Bookings } from './flows/Bookings'
import { errorMessage, savedEvents, setSaved } from './flows/api'
import { SalesDashboard } from './SalesDashboard'
import { Saved } from './Saved'
import type { EventItem, Session } from './types'
import { Button, EmptyState, Toast, buttonClass, pageWidth, secondary } from './ui'

const sessionKey = 'afterhours.session'
const themeKey = 'afterhours.theme'

function readSession(): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(sessionKey) || 'null')
    return session?.access_token && session?.user?.id ? session : null
  } catch { return null }
}

function Brand() {
  return <Link to="/" aria-label="Afterhours home" className="inline-flex shrink-0 items-center gap-2 font-display text-[1.72rem] font-extrabold leading-none tracking-tight">
    <img src="/mark.svg" alt="" width="36" height="36"/>afterhours.
  </Link>
}

function EventRoute(props: React.ComponentProps<typeof BookingDetail>) {
  const { id } = useParams()
  return <BookingDetail key={id} {...props}/>
}

function Shell() {
  const [session, setSession] = useState<Session | null>(readSession)
  const [dark, setDark] = useState(() => localStorage.getItem(themeKey) === 'dark')
  const [menu, setMenu] = useState(false)
  const [mobileSearch, setMobileSearch] = useState(false)
  const [toast, setToast] = useState('')
  const [saved, updateSaved] = useState<EventItem[]>([])
  const [savedLoading, setSavedLoading] = useState(Boolean(session))
  const [savedError, setSavedError] = useState('')
  const [savedRevision, setSavedRevision] = useState(0)
  const [pendingSaves, setPendingSaves] = useState<ReadonlySet<number>>(new Set())
  const sessionRef = useRef(session)
  const searchRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const query = location.pathname === '/' ? search.get('q') || '' : ''
  const authPage = location.pathname === '/signin'
  const token = session?.access_token
  const notify = useCallback((message: string) => setToast(message), [])

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem(themeKey, dark ? 'dark' : 'light')
  }, [dark])

  useEffect(() => {
    setMenu(false)
    window.scrollTo(0, 0)
  }, [location.pathname])

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setMobileSearch(true)
        requestAnimationFrame(() => searchRef.current?.focus())
      }
      if (event.key === 'Escape') {
        setMenu(false)
        setMobileSearch(false)
      }
    }
    function dismiss(event: PointerEvent) { if (!menuRef.current?.contains(event.target as Node)) setMenu(false) }
    document.addEventListener('keydown', keydown)
    document.addEventListener('pointerdown', dismiss)
    return () => { document.removeEventListener('keydown', keydown); document.removeEventListener('pointerdown', dismiss) }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 4_500)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const onAuth: SignIn = useCallback(state => {
    navigate('/signin', { state: { returnTo: location.pathname + location.search, ...state } })
  }, [location.pathname, location.search, navigate])

  const changeSession = useCallback((next: Session | null) => {
    sessionRef.current = next
    if (next) sessionStorage.setItem(sessionKey, JSON.stringify(next))
    else sessionStorage.removeItem(sessionKey)
    setSession(next)
    updateSaved([])
    setSavedError('')
    setSavedLoading(Boolean(next))
    setPendingSaves(new Set())
    setMenu(false)
  }, [])

  useEffect(() => {
    const expired = () => { changeSession(null); onAuth(); notify('Your session has expired. Sign in to continue.') }
    window.addEventListener('afterhours:session-expired', expired)
    return () => window.removeEventListener('afterhours:session-expired', expired)
  }, [changeSession, notify, onAuth])

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    setSavedError('')
    setSavedLoading(true)
    savedEvents(token, controller.signal)
      .then(items => { if (!controller.signal.aborted) updateSaved(items) })
      .catch(err => { if (!controller.signal.aborted) setSavedError(errorMessage(err)) })
      .finally(() => { if (!controller.signal.aborted) setSavedLoading(false) })
    return () => controller.abort()
  }, [token, savedRevision])

  const savedIds = new Set(saved.map(item => item.id))
  async function onSave(event: EventItem) {
    if (!token) return onAuth()
    if (pendingSaves.has(event.id) || savedLoading) return
    const adding = !savedIds.has(event.id)
    setPendingSaves(previous => new Set([...previous, event.id]))
    try {
      await setSaved(event.id, adding, token)
      if (sessionRef.current?.access_token !== token) return
      updateSaved(previous => adding ? [event, ...previous.filter(item => item.id !== event.id)] : previous.filter(item => item.id !== event.id))
      notify(adding ? 'Event saved.' : 'Event removed from Saved.')
    } catch (err) {
      if (sessionRef.current?.access_token === token) notify(errorMessage(err))
    } finally {
      if (sessionRef.current?.access_token === token) setPendingSaves(previous => new Set([...previous].filter(id => id !== event.id)))
    }
  }

  function searchFor(value: string) {
    navigate({ pathname: '/', search: value ? new URLSearchParams({ q: value }).toString() : '' }, { replace: location.pathname === '/' })
  }

  function protectedPage(render: (account: Session) => ReactNode, admin = false) {
    if (!session) return <Navigate replace to="/signin" state={{ returnTo: location.pathname + location.search }}/>
    if (admin && session.user.role !== 'admin') return <div className={pageWidth + ' py-10'}><EmptyState title="Admin access required"><Link className={secondary} to="/">Discover events</Link></EmptyState></div>
    return render(session)
  }

  const save = { savedIds, pendingSaves, onSave }
  const nav = ({ isActive }: { isActive: boolean }) => 'whitespace-nowrap px-3 py-2 text-body-sm font-bold ' + (isActive ? 'bg-surface-inverse text-fg-inverse' : 'text-fg-muted hover:text-fg')
  const menuItem = 'flex w-full items-center gap-2 px-4 py-2.5 text-left text-body-sm hover:bg-surface-sunken'
  return <div className="flex min-h-screen flex-col">
    <a className="sr-only z-50 bg-accent p-3 text-on-accent focus:not-sr-only focus:absolute" href="#main">Skip to content</a>
    {!authPage && <header className="relative z-20 border-b border-line bg-surface">
      <div className={pageWidth + ' flex min-h-[72px] flex-wrap items-center justify-between gap-x-3 gap-y-3 py-3 lg:flex-nowrap'}>
        <Brand/>
        <nav aria-label="Main navigation" className="mr-auto hidden items-center gap-1 lg:flex">
          <NavLink end to="/" className={nav}>Discover</NavLink><NavLink to="/saved" className={nav}>Saved</NavLink><NavLink to="/bookings" className={nav}>My bookings</NavLink>
        </nav>
        <form className={'order-3 h-11 min-w-0 flex-1 basis-full items-center gap-2 border border-line bg-surface-raised px-3 lg:order-none lg:flex lg:max-w-72 lg:basis-auto ' + (mobileSearch || query ? 'flex' : 'hidden')} role="search"
          onSubmit={event => { event.preventDefault(); searchRef.current?.blur(); setMobileSearch(false); document.getElementById('lineup')?.scrollIntoView() }}>
          <Search size={17} className="shrink-0 text-fg-muted"/><input ref={searchRef} type="search" aria-label="Search events, venues or categories" placeholder="Search events" value={query} className="w-full min-w-0 bg-transparent text-body-sm"
            onChange={event => searchFor(event.target.value)}/>
          <kbd className="hidden whitespace-nowrap bg-surface-sunken px-1 text-caption text-fg-muted xl:block">Ctrl K</kbd>
          <button type="button" className="lg:hidden" aria-label="Close search" onClick={() => { setMobileSearch(false); if (query) searchFor('') }}><X size={17}/></button>
        </form>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className="grid h-10 w-9 place-items-center lg:hidden" aria-label="Open search" aria-expanded={mobileSearch || Boolean(query)}
            onClick={() => { setMobileSearch(true); requestAnimationFrame(() => searchRef.current?.focus()) }}><Search size={19}/></button>
          <span className="hidden items-center gap-1 border border-line bg-surface-sunken px-2 py-2 text-label font-semibold xl:flex"><MapPin size={14}/> Bengaluru</span>
          <Button variant="secondary" className="!px-2.5" aria-label={dark ? 'Light theme' : 'Dark theme'} onClick={() => setDark(value => !value)}>{dark ? <Sun size={17}/> : <Moon size={17}/>}</Button>
          {session ? <div className="relative" ref={menuRef}>
            <Button variant="secondary" aria-expanded={menu} onClick={() => setMenu(value => !value)}>
              <span className="grid h-6 w-6 place-items-center rounded-full bg-ink-950 text-caption text-lime-300" aria-hidden="true">{session.user.name.trim().slice(0, 1).toUpperCase()}</span>
              <span className="max-w-24 truncate">{session.user.name.split(' ')[0]}</span><ChevronDown size={14}/>
            </Button>
            {menu && <div className="absolute right-0 top-full mt-2 w-48 border border-line bg-surface-raised py-1 shadow-lg">
              <Link className={menuItem} to="/saved" onClick={() => setMenu(false)}><Heart size={16}/>Saved</Link>
              <Link className={menuItem} to="/bookings" onClick={() => setMenu(false)}><Ticket size={16}/>My bookings</Link>
              {session.user.role === 'admin' && <><Link className={menuItem} to="/admin/events" onClick={() => setMenu(false)}><Settings2 size={16}/>Manage events</Link>
                <Link className={menuItem} to="/admin/sales" onClick={() => setMenu(false)}><TrendingUp size={16}/>Sales dashboard</Link></>}
              <button className={menuItem} onClick={() => { changeSession(null); navigate('/') }}><LogOut size={16}/>Sign out</button>
            </div>}
          </div> : location.pathname !== '/signin' && <button className={buttonClass + ' border-surface-inverse bg-surface-inverse text-fg-inverse'} onClick={() => onAuth()}><UserRound size={16}/> Sign in</button>}
        </div>
      </div>
    </header>}
    <main id="main" className="flex-1">
      <Routes>
        <Route path="/" element={<div className={pageWidth + ' pb-14 pt-5 sm:pt-8'}><Lineup key={query} query={query} onClearSearch={() => searchFor('')} {...save}/></div>}/>
        <Route path="/events/:id" element={<EventRoute session={session} onAuth={onAuth} notify={notify} {...save}/>}/>
        <Route path="/saved" element={protectedPage(() => <Saved events={saved} loading={savedLoading} error={savedError} onRetry={() => setSavedRevision(n => n + 1)} {...save}/>)}/>
        <Route path="/bookings" element={protectedPage(account => <Bookings session={account} notify={notify}/>)}/>
        <Route path="/bookings/:id/confirmed" element={protectedPage(account => <BookingConfirmation key={location.pathname} session={account}/>)}/>
        <Route path="/signin" element={<Auth onSession={next => {
          changeSession(next)
          const nextPath = location.state?.returnTo
          navigate(typeof nextPath === 'string' && nextPath.startsWith('/') && !nextPath.startsWith('//') && nextPath !== '/signin' ? nextPath : '/',
            { replace: true, state: { quantity: location.state?.quantity } })
        }}/>} />
        <Route path="/admin/events" element={protectedPage(account => <Admin session={account}/>, true)}/>
        <Route path="/admin/sales" element={protectedPage(account => <SalesDashboard session={account}/>, true)}/>
        <Route path="*" element={<div className={pageWidth + ' py-10'}><EmptyState title="Page not found"><Link to="/" className={secondary}>Discover events</Link></EmptyState></div>}/>
      </Routes>
    </main>
    {!authPage && <nav aria-label="Main navigation" className="sticky bottom-0 z-10 grid grid-cols-3 border-y border-line bg-surface/95 text-caption font-semibold backdrop-blur lg:hidden">
      {([{ path: '/', label: 'Discover', Icon: Compass }, { path: '/saved', label: 'Saved', Icon: Heart }, { path: '/bookings', label: 'My bookings', Icon: Ticket }]).map(({ path, label, Icon }) =>
        <NavLink key={path} to={path} end={path === '/'} className="grid justify-items-center gap-0.5 p-1.5">
          {({ isActive }) => <><span className={'grid h-7 w-14 place-items-center ' + (isActive ? 'bg-accent text-on-accent' : 'text-fg-muted')}><Icon size={17}/></span>{label}</>}
        </NavLink>)}
    </nav>}
    {!authPage && <footer className="border-t border-line"><div className={pageWidth + ' flex flex-wrap items-center justify-between gap-5 py-9'}>
      <Brand/><p className="max-w-md text-body-sm text-fg-muted">Reservations only. Reserve seats to hold them for a few minutes, then confirm.</p>
      <span className="text-body-sm text-fg-muted">Bengaluru · All times IST</span>
    </div></footer>}
    {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
  </div>
}

export default function App() {
  return <BrowserRouter><Shell/></BrowserRouter>
}
