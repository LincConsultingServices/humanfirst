'use client'

import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

// A centred pop-up in the site's card style. Escape or the × closes it (when onClose is given).
export function Modal({ label, onClose, children, wide = false }: { label: string; onClose?: () => void; children: React.ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    box.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      prev?.focus?.()
    }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-fa-ink/40 backdrop-blur-sm p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`relative max-h-[90vh] w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} overflow-y-auto rounded-lg border border-fa-tint2 bg-fa-surface p-6 md:p-8 text-fa-ink shadow-2xl focus:outline-none`}
      >
        {onClose && (
          <button onClick={onClose} className="absolute right-3 top-3 rounded p-2 text-fa-muted hover:text-fa-primary" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        )}
        {children}
      </div>
    </div>
  )
}
