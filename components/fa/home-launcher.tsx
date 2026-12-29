'use client'

import { faFont } from './font'
import { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Accelerator, DISMISS_KEY } from './accelerator'

// The first screen on humanfirstbykk.com: the Future Accelerator, full screen.
// Closing it (or "Continue to HumanFirst homepage") reveals the normal homepage for the
// rest of this browser session; it opens again on the next visit.
export function HomeLauncher() {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    let dismissed = false
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      /* storage unavailable: still open */
    }
    if (!dismissed) setOpen(true)
  }, [])

  const close = useCallback(() => {
    setOpen(false)
    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key === 'Escape' && !['TEXTAREA', 'INPUT', 'SELECT'].includes(el.tagName)) close()
    }
    window.addEventListener('keydown', onKey)
    const t = setTimeout(() => setShown(true), 20)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
      clearTimeout(t)
    }
  }, [open, close])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="HumanFirst Future Accelerator"
      className={`${faFont} fixed inset-0 z-[60] fa-theme flex flex-col bg-fa-page text-fa-ink transition-opacity duration-300 motion-reduce:transition-none ${shown ? 'opacity-100' : 'opacity-0'}`}
    >
      <div className="flex items-center justify-between m-2 mb-0 rounded-2xl border border-white/80 bg-white/75 px-4 md:px-5 py-2.5 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <img src="/brand/humanfirst-logo-black.png" alt="HUMANFIRST Leadership Institute, America" className="h-7 md:h-8 w-auto" />
          <span className="hidden sm:inline text-xs tracking-[0.06em] text-fa-primary">FUTURE ACCELERATOR 2.0</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="hidden sm:flex items-center gap-2 text-xs text-fa-muted"><span className="h-2 w-2 rounded-full bg-fa-line" aria-hidden /> AI online</span>
          <button onClick={close} className="rounded p-2 text-fa-ink hover:text-fa-primary" aria-label="Close and go to the website">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <Accelerator mode="overlay" onExit={close} />
      </div>
    </div>
  )
}
