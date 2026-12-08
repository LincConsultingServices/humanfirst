'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'

const LOGIN_PAGE = '/future-accelerator/dashboard'

/**
 * "Join Waitlist": joins with the logged-in HumanFirst account (no email to type).
 * Not logged in → the login / sign-up page, which brings them back here to finish joining.
 */
export function WaitlistButton({ label, className, feature, featureName }: { label: string; className: string; feature: string; featureName: string }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const busy = useRef(false)

  const join = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setError(null)
    setMessage(null)
    setLoading(true)
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feature, pageUrl: window.location.href }),
        cache: 'no-store',
      })
      if (res.status === 401) {
        // Come back to this page after logging in, and finish joining there.
        const back = `${window.location.pathname}?waitlist=${encodeURIComponent(feature)}`
        window.location.assign(`${LOGIN_PAGE}?next=${encodeURIComponent(back)}`)
        return
      }
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.joined) setError(data?.error || 'Something went wrong. Please try again.')
      else setMessage(data.message)
      setOpen(true)
    } catch {
      setError('Network error. Please check your connection and try again.')
      setOpen(true)
    } finally {
      busy.current = false
      setLoading(false)
    }
  }, [feature])

  // Back from the login page with ?waitlist=<feature>: finish joining automatically.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('waitlist') !== feature) return
    params.delete('waitlist')
    const rest = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`)
    join()
  }, [feature, join])

  return (
    <>
      <button type="button" onClick={join} disabled={loading} aria-busy={loading} className={className}>
        {loading ? 'Joining…' : label}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-[#111] text-white border-gray-800 p-7 md:p-9 [&>button]:text-gray-400 [&>button]:hover:text-white">
          <p className="text-xs tracking-[0.18em] text-[#D4A017]">{featureName.toUpperCase()}</p>
          <DialogTitle className="text-3xl md:text-4xl font-black">{error ? 'Not joined yet' : 'Join the Waitlist'}</DialogTitle>
          {error ? (
            <>
              <DialogDescription role="alert" className="text-amber-500 leading-relaxed">{error}</DialogDescription>
              <div>
                <button type="button" onClick={join} disabled={loading} className={className}>{loading ? 'Joining…' : 'Try again'}</button>
              </div>
            </>
          ) : (
            <DialogDescription role="status" className="text-gray-300 leading-relaxed">{message}</DialogDescription>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
