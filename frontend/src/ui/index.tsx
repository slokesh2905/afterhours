import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { Minus, Plus, X } from 'lucide-react'

export const pageWidth = 'mx-auto w-full max-w-[1248px] px-4 sm:px-6'
export const pageTitle = 'font-display text-display-lg font-extrabold uppercase sm:text-display-xl'
export const buttonClass = 'inline-flex min-h-10 items-center justify-center gap-2 border px-4 py-2 text-body-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50'
export const primary = buttonClass + ' border-accent bg-accent text-on-accent hover:brightness-95'
export const secondary = buttonClass + ' border-line-strong bg-surface-raised text-fg hover:bg-surface-sunken'
export const darkButton = buttonClass + ' border-white/30 bg-black/25 text-white hover:bg-black/60'
export const fieldClass = 'w-full min-w-0 border border-line-strong bg-surface-raised px-3 py-2 text-body-sm text-fg aria-[invalid=true]:border-danger'
export const cardClass = 'rounded-card border border-line bg-surface-raised'
export const errorClass = 'border border-danger/30 bg-danger-soft p-3 text-body-sm text-danger'

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'dark' | 'danger' }) {
  const styles = { primary, secondary, dark: darkButton, danger: buttonClass + ' border-danger bg-danger-soft text-danger' }
  return <button className={styles[variant] + ' ' + className} {...props}/>
}

export function Chip({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'accent' | 'outline' | 'urgent' }) {
  const tones = { plain: 'border-line bg-surface-sunken text-fg', accent: 'border-accent bg-accent text-on-accent', outline: 'border-white/25 bg-black/45 text-white', urgent: 'border-[#ff6b48] bg-[#ff6b48] text-ink-950' }
  return <span className={'inline-flex items-center gap-1.5 border px-2.5 py-1 text-label font-bold ' + tones[tone]}>{children}</span>
}

export function Input({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="grid gap-1.5 text-body-sm font-medium">{label}<input className={fieldClass} {...props}/></label>
}

export function Stepper({ value, max, onChange, disabled }: { value: number; max: number; onChange: (value: number) => void; disabled?: boolean }) {
  return <div className="inline-flex items-center border border-line" aria-label="Ticket quantity">
    <button type="button" className="grid h-12 w-11 place-items-center disabled:opacity-35" disabled={disabled || value <= 1} aria-label="Remove one ticket" onClick={() => onChange(value - 1)}><Minus size={16}/></button>
    <output className="min-w-10 text-center text-xl font-bold" aria-live="polite">{value}</output>
    <button type="button" className="grid h-12 w-11 place-items-center disabled:opacity-35" disabled={disabled || value >= max} aria-label="Add one ticket" onClick={() => onChange(value + 1)}><Plus size={16}/></button>
  </div>
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={cardClass + ' ' + className}>{children}</div>
}

export function TicketStub({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  return <article className="overflow-hidden rounded-stub border border-line bg-surface-raised shadow-sm">
    <div className="p-5 sm:p-7">{children}</div>
    <div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-line-strong p-5 sm:px-7">
      <span className="absolute -left-2 -top-2 h-4 w-4 rounded-full border border-line bg-surface" aria-hidden="true"/>
      <span className="absolute -right-2 -top-2 h-4 w-4 rounded-full border border-line bg-surface" aria-hidden="true"/>{footer}
    </div>
  </article>
}

export function StatusBadge({ children, danger = false }: { children: ReactNode; danger?: boolean }) {
  return danger ? <span className="inline-block bg-danger-soft px-2.5 py-1 text-label font-bold text-danger">{children}</span> : <Chip tone="accent">{children}</Chip>
}

export function Dialog({ title, children, onClose, busy }: { title: string; children: ReactNode; onClose: () => void; busy?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const current = dialog.current
    current?.showModal()
    return () => current?.close()
  }, [])
  return <dialog ref={dialog} aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) onClose() }} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-card border border-line bg-surface-raised p-6 text-fg shadow-xl backdrop:bg-ink-950/70">
    <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-display text-display-sm font-extrabold uppercase">{title}</h2>
      <button type="button" disabled={busy} aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div>{children}
  </dialog>
}

export function Toast({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return <div role="status" className="fixed bottom-5 right-4 z-40 flex max-w-[calc(100%-2rem)] animate-toast-in items-center gap-4 border border-line bg-surface-inverse px-4 py-3 text-body-sm text-fg-inverse shadow-lg">
    {children}<button aria-label="Dismiss notification" onClick={onClose}><X size={16}/></button>
  </div>
}

export function Tabs<T extends string>({ items, active, onChange }: { items: { value: T; label: string }[]; active: T; onChange: (value: T) => void }) {
  return <div className="flex flex-wrap gap-2 border-b border-line pb-3" aria-label="Booking status">
    {items.map(item => <Button key={item.value} variant={item.value === active ? 'primary' : 'secondary'} aria-pressed={item.value === active} onClick={() => onChange(item.value)}>{item.label}</Button>)}
  </div>
}

export function StatTile({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return <Card className="p-4 sm:p-5"><p className="text-label text-fg-muted">{label}</p><p className="mt-2 break-words font-display text-display-sm font-extrabold uppercase">{value}</p>{detail && <p className="mt-1 text-caption text-fg-subtle">{detail}</p>}</Card>
}

export function Skeleton({ label = 'Loading', className = 'h-40' }: { label?: string; className?: string }) {
  return <div role="status" aria-label={label} className={'animate-pulse rounded-card bg-surface-sunken ' + className}/>
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return <div className="grid justify-items-center gap-4 rounded-card border border-dashed border-line-strong bg-surface-raised px-5 py-14 text-center">
    {icon}<h2 className="font-display text-display-sm font-extrabold uppercase">{title}</h2>{children}
  </div>
}
