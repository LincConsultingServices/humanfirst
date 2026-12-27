'use client'

import { useEffect } from 'react'
import { Check, Lock, MoreVertical, X } from 'lucide-react'

export type RoadStatus = 'done' | 'current' | 'open' | 'locked'
export type RoadItem = { id: string; label: string; sub?: string; status: RoadStatus; onClick?: () => void; children?: RoadItem[] }

// The journey's roadmap: every section in order. Finished and reachable sections are links;
// later ones stay locked until the step before them is done.
function Dot({ status, n }: { status: RoadStatus; n?: string }) {
  if (status === 'done') return <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-fa-primary text-white"><Check className="h-3.5 w-3.5" aria-hidden /></span>
  if (status === 'locked') return <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-fa-tint2 text-fa-accent"><Lock className="h-3 w-3" aria-hidden /></span>
  return (
    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-black ${status === 'current' ? 'border-fa-primary text-fa-primary' : 'border-fa-line text-fa-body'}`}>
      {n}
    </span>
  )
}

const statusText: Record<RoadStatus, string> = { done: 'done', current: 'you are here', open: 'available', locked: 'locked' }

function Row({ item, n, nested }: { item: RoadItem; n: string; nested?: boolean }) {
  const clickable = !!item.onClick && item.status !== 'locked' && item.status !== 'current'
  const body = (
    <>
      <Dot status={item.status} n={n} />
      <span className="min-w-0 text-left">
        <span className={`block ${nested ? 'text-[13px]' : 'text-sm font-bold'} ${item.status === 'current' ? 'text-fa-primary' : item.status === 'locked' ? 'text-fa-accent' : 'text-fa-body'}`}>{item.label}</span>
        {item.sub && <span className={`block text-[11px] ${item.status === 'locked' ? 'text-fa-accent' : 'text-fa-faint'}`}>{item.sub}</span>}
      </span>
      <span className="sr-only">({statusText[item.status]})</span>
    </>
  )
  const cls = `flex w-full items-start gap-3 rounded px-2 py-1.5 ${item.status === 'current' ? 'bg-fa-primary/10' : ''}`
  return clickable ? (
    <button type="button" onClick={item.onClick} className={`${cls} transition-colors hover:bg-fa-tint`}>{body}</button>
  ) : (
    <div className={cls} aria-current={item.status === 'current' ? 'step' : undefined}>{body}</div>
  )
}

function List({ items }: { items: RoadItem[] }) {
  return (
    <ol className="grid gap-1">
      {items.map((item, i) => (
        <li key={item.id}>
          <Row item={item} n={String(i + 1)} />
          {item.children && (
            <ol className="ml-5 mt-1 grid gap-0.5 border-l border-fa-tint2 pl-3">
              {item.children.map((c, j) => (
                <li key={c.id}><Row item={c} n={`U${j + 1}`} nested /></li>
              ))}
            </ol>
          )}
        </li>
      ))}
    </ol>
  )
}

/** Same items, but every click also runs `after` (closes the phone panel). */
const withAfter = (items: RoadItem[], after: () => void): RoadItem[] =>
  items.map((i) => ({
    ...i,
    onClick: i.onClick && (() => { after(); i.onClick!() }),
    children: i.children && withAfter(i.children, after),
  }))

/** The ⋯ button that shows or hides the roadmap. */
export function RoadmapToggle({ open, onClick, className = '' }: { open: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={open ? 'Hide roadmap' : 'Show roadmap'}
      aria-expanded={open}
      title={open ? 'Hide roadmap' : 'Show roadmap'}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-fa-line text-fa-body transition-colors hover:border-fa-primary hover:text-fa-primary ${className}`}
    >
      <MoreVertical className="h-4 w-4" aria-hidden />
    </button>
  )
}

// Desktop: a panel on the left with its own scroll, hidden or shown with ⋯.
// Phone: hidden until ⋯ is tapped, then a side panel over the page.
export function Roadmap({ items, open, onClose, phoneOpen, onPhoneClose }: {
  items: RoadItem[]; open: boolean; onClose: () => void; phoneOpen: boolean; onPhoneClose: () => void
}) {
  const doneCount = items.filter((i) => i.status === 'done').length
  useEffect(() => {
    if (!phoneOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onPhoneClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phoneOpen, onPhoneClose])

  const head = (button: React.ReactNode) => (
    <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-3 border-b border-fa-tint2">
      <div>
        <p className="mb-1 text-xs tracking-[0.18em] text-fa-primary">YOUR ROADMAP</p>
        <p className="text-xs text-fa-faint">{doneCount} of {items.length} sections done</p>
      </div>
      {button}
    </div>
  )
  return (
    <>
      {open && (
        <aside className="hidden md:block" aria-label="Your roadmap">
          <div className="sticky top-6 flex max-h-[calc(100dvh-7rem)] flex-col rounded-lg border border-fa-tint2 bg-fa-surface">
            {head(<RoadmapToggle open onClick={onClose} />)}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 [scrollbar-width:thin] [scrollbar-color:#B7C8D9_transparent]">
              <List items={items} />
            </div>
          </div>
        </aside>
      )}
      {phoneOpen && (
        <div className="fixed inset-0 z-[70] md:hidden" role="dialog" aria-modal="true" aria-label="Your roadmap">
          <button type="button" className="absolute inset-0 bg-fa-ink/60" aria-label="Close roadmap" onClick={onPhoneClose} />
          <div className="absolute inset-y-0 left-0 flex w-[85%] max-w-xs flex-col border-r border-fa-tint2 bg-fa-surface shadow-2xl">
            {head(
              <button type="button" onClick={onPhoneClose} aria-label="Close roadmap" className="inline-flex h-9 w-9 items-center justify-center rounded border border-fa-line text-fa-body hover:text-fa-primary">
                <X className="h-4 w-4" />
              </button>,
            )}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
              <List items={withAfter(items, onPhoneClose)} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
