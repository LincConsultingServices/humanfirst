'use client'

import Link from 'next/link'
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Header } from '@/components/header'
import { Footer } from '@/components/footer'
import { api, trackEvent } from '@/components/fa/client'
import { ErrorNote, Spinner } from '@/components/fa/parts'
import { CareerMapView, FounderTable, GapsTable, HiredTable, WhatsNext, gapRows, ideasOf, jobsOf } from '@/components/fa/opportunity-map'
import type { PublicUser } from '@/components/fa/auth-forms'
import { BOOKING_URL, warRoomUrl } from '@/lib/fa/quick'
import { downloadMapPdf } from '@/lib/fa/pdf'
import { ui } from '@/lib/fa/ui'
import type { FASession } from '@/lib/fa/types'

// A saved Career Accelerator Map (opened from the dashboard). Read-only: validating an idea or
// generating a portfolio happens on /future-accelerator, which opens this map on this device.
function MapContent() {
  const params = useSearchParams()
  const [s, setS] = useState<FASession | null>(null)
  const [user, setUser] = useState<PublicUser | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const id = params.get('id')
    api<{ session: FASession; user: PublicUser | null }>(`/api/fa/session${id ? `?open=${encodeURIComponent(id)}` : ''}`)
      .then((r) => { setS(r.session); setUser(r.user) })
      .catch((e) => setError(e.message))
  }, [params])

  async function download() {
    if (!s) return
    setSaving(true)
    try {
      await downloadMapPdf(s, user?.profile)
      trackEvent('pdf_downloaded', { kind: 'career_map' })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (error) return <ErrorNote error={error} />
  if (!s) return <Spinner label="Loading your map…" />
  if (!s.topIdeas.length) {
    return (
      <div className={`${ui.card} p-8`}>
        <p className="text-fa-ink font-bold mb-4">You don&apos;t have a Career Accelerator Map yet.</p>
        <Link href="/future-accelerator" className={ui.btn}>CONTINUE MY FUTURE ACCELERATOR</Link>
      </div>
    )
  }
  const idea1 = s.ideas.find((i) => i.id === (s.mapIdeaId ?? s.topIdeas[0]))
  const job1 = s.jobs.find((j) => j.id === (s.mapJobId ?? s.topJobs[0]))
  return (
    <div className="grid gap-12">
      <div className="flex flex-wrap gap-3">
        <button className={ui.btn} onClick={download} disabled={saving}>{saving ? 'PREPARING PDF…' : 'DOWNLOAD PDF'}</button>
        <Link href="/future-accelerator" className={ui.btnOutline}>VALIDATE AN IDEA OR GENERATE A PORTFOLIO</Link>
      </div>
      <GapsTable rows={gapRows(s)} title="My top 3 problems" />
      <FounderTable ideas={ideasOf(s)} title="FOUNDER PATH · MY TOP BUSINESS IDEAS" />
      <HiredTable jobs={jobsOf(s)} title="HIRED PATH · MY TOP JOB TITLES" />
      <CareerMapView s={s} name={user?.profile.fullName} idea={idea1} job={job1} />
      <WhatsNext warRoomHref={warRoomUrl(s.pitchRef, idea1?.idea ?? '')} bookingHref={BOOKING_URL} />
    </div>
  )
}

export default function MapPage() {
  return (
    <main className="fa-theme bg-fa-page text-fa-ink min-h-screen">
      <Header />
      <section className="px-4 md:px-6 py-12 md:py-16">
        <div className="max-w-6xl mx-auto">
          <Suspense fallback={<Spinner />}>
            <MapContent />
          </Suspense>
        </div>
      </section>
      <Footer />
    </main>
  )
}
