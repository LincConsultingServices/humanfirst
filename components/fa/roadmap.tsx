'use client'

import { Check, ChevronDown, Lock } from 'lucide-react'

export type RoadStatus = 'done' | 'current' | 'open' | 'locked'
export type RoadItem = { id: string; label: string; sub?: string; status: RoadStatus; onClick?: () => void; children?: RoadItem[] }

// The journey's roadmap: every section in order. Finished and reachable sections are links;
// later ones stay locked until the step before them is done.
function Dot({ status, n }: { status: RoadStatus; n?: string }) {
  if (status === 'done') return <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#D4A017] text-black"><Check className="h-3.5 w-3.5" aria-hidden /></span>
  if (status === 'locked') return <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-gray-800 text-gray-600"><Lock className="h-3 w-3" aria-hidden /></span>
  return (
    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-black ${status === 'current' ? 'border-[#D4A017] text-[#D4A017]' : 'border-gray-600 text-gray-300'}`}>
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
        <span className={`block ${nested ? 'text-[13px]' : 'text-sm font-bold'} ${item.status === 'current' ? 'text-[#D4A017]' : item.status === 'locked' ? 'text-gray-600' : 'text-gray-200'}`}>{item.label}</span>
        {item.sub && <span className={`block text-[11px] ${item.status === 'locked' ? 'text-gray-700' : 'text-gray-500'}`}>{item.sub}</span>}
      </span>
      <span className="sr-only">({statusText[item.status]})</span>
    </>
  )
  const cls = `flex w-full items-start gap-3 rounded px-2 py-1.5 ${item.status === 'current' ? 'bg-[#D4A017]/10' : ''}`
  return clickable ? (
    <button type="button" onClick={item.onClick} className={`${cls} transition-colors hover:bg-white/5`}>{body}</button>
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
            <ol className="ml-5 mt-1 grid gap-0.5 border-l border-gray-800 pl-3">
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

export function Roadmap({ items }: { items: RoadItem[] }) {
  const all = items.flatMap((i) => (i.children ? [i, ...i.children] : [i]))
  const current = all.find((i) => i.status === 'current')
  const doneCount = items.filter((i) => i.status === 'done').length
  return (
    <>
      {/* Desktop: fixed panel on the left */}
      <aside className="hidden md:block" aria-label="Your roadmap">
        <div className="sticky top-6 rounded-lg border border-gray-800 bg-[#111] p-4">
          <p className="mb-1 text-xs tracking-[0.18em] text-[#D4A017]">YOUR ROADMAP</p>
          <p className="mb-4 text-xs text-gray-500">{doneCount} of {items.length} sections done</p>
          <List items={items} />
        </div>
      </aside>
      {/* Phone: collapsed at the top */}
      <details className="group mb-6 rounded-lg border border-gray-800 bg-[#111] md:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4">
          <span>
            <span className="block text-xs tracking-[0.18em] text-[#D4A017]">YOUR ROADMAP</span>
            <span className="block text-sm text-gray-300">{current ? current.label : `${doneCount} of ${items.length} done`}</span>
          </span>
          <ChevronDown className="h-4 w-4 text-gray-500 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="border-t border-gray-800 p-3">
          <List items={items} />
        </div>
      </details>
    </>
  )
}
