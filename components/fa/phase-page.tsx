'use client'

import { Suspense } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { Header } from '@/components/header'
import { faFont } from '@/components/fa/font'
import { Spinner } from '@/components/fa/parts'

const HOME = '/future-accelerator'
const SCROLLER = 'fa-phase-scroll'
const RETURN_KEY = 'hf_fa_return'

export const backButtonClass =
  'inline-flex h-10 shrink-0 items-center gap-2 rounded border border-fa-primary/50 bg-fa-surface px-4 text-sm font-medium text-fa-ink shadow-sm transition-colors hover:border-fa-primary hover:text-fa-primary'

/** The page scrolls inside its own frame, not the window. */
export function scrollPhaseTop() {
  document.getElementById(SCROLLER)?.scrollTo({ top: 0, behavior: 'smooth' })
}

/** Remembers which section opened a phase page, so its BACK button returns there. */
export function rememberSection(screen: string, part: number) {
  try { sessionStorage.setItem(RETURN_KEY, JSON.stringify({ screen, part })) } catch { /* storage unavailable */ }
}
export function takeSection(): { screen: string; part: number } | null {
  try {
    const raw = sessionStorage.getItem(RETURN_KEY)
    sessionStorage.removeItem(RETURN_KEY)
    const r = raw ? JSON.parse(raw) : null
    return r && typeof r.screen === 'string' ? { screen: r.screen, part: Number(r.part) || 0 } : null
  } catch {
    return null
  }
}

/** Where BACK leads. `from` is set by the page that opened this one; without it, BACK returns to the journey. */
function backTarget(path: string, params: URLSearchParams): { href: string; label: string } {
  if (path === `${HOME}/validator/report`) return { href: `${HOME}/validator?id=${encodeURIComponent(params.get('id') ?? '')}`, label: 'My validation' }
  if (path === `${HOME}/map`) return { href: `${HOME}/dashboard`, label: 'My dashboard' }
  const from = params.get('from')
  if (from === 'dashboard') return { href: `${HOME}/dashboard`, label: 'My dashboard' }
  if (from === 'ideas') return { href: `${HOME}/validator`, label: 'My ideas' }
  if (from === 'chat') return { href: '/', label: 'Home' }
  return { href: HOME, label: 'Future Accelerator' }
}

function PhaseBar({ title }: { title: string }) {
  const path = usePathname() ?? ''
  const { href, label } = backTarget(path, new URLSearchParams(useSearchParams()?.toString()))
  return (
    <div className="flex items-center gap-4 px-4 py-2.5 md:px-8 print:hidden">
      {/* A plain link on purpose: it stops anything still loading here from pulling the visitor forward again. */}
      <a href={href} className={backButtonClass} aria-label={`Back to ${label}`}>
        <ArrowLeft className="h-4 w-4" aria-hidden /> BACK<span className="hidden font-normal tracking-normal sm:inline">· {label}</span>
      </a>
      <p className="min-w-0 flex-1 truncate text-right text-xs tracking-[0.06em] text-fa-primary md:text-sm">{title}</p>
    </div>
  )
}

/** The frame of every phase page: it fills the screen, and BACK stays visible while the content scrolls. */
export function PhasePage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className={`${faFont} fa-theme flex h-[100dvh] flex-col overflow-hidden bg-fa-page text-fa-ink print:h-auto print:overflow-visible`}>
      <Header light />
      <Suspense fallback={<div className="h-[60px]" />}>
        <PhaseBar title={title} />
      </Suspense>
      <div id={SCROLLER} className="min-h-0 flex-1 overflow-y-auto print:overflow-visible">
        <div className="flex min-h-full w-full flex-col px-4 py-6 md:px-8 md:py-8">
          <Suspense fallback={<Spinner />}>{children}</Suspense>
        </div>
      </div>
    </main>
  )
}
