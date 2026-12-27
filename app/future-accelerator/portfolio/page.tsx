'use client'

import Link from 'next/link'
import { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Briefcase, Download } from 'lucide-react'
import { Header } from '@/components/header'
import { Footer } from '@/components/footer'
import { api, trackEvent } from '@/components/fa/client'
import { AuthForms, type PublicUser } from '@/components/fa/auth-forms'
import { DemoBadge, ErrorNote, Spinner } from '@/components/fa/parts'
import { PB } from '@/components/fa/opportunity-map'
import { BOOKING_URL } from '@/lib/fa/quick'
import { downloadAtsPdf, type AtsContact } from '@/lib/fa/pdf'
import { ui } from '@/lib/fa/ui'
import type { Portfolio } from '@/lib/fa/types'

// Hired path "Generate portfolio": an ATS-friendly portfolio for one job title (plain one-column layout,
// 2-line summary, skills, 2-line project descriptions), plus coaching notes underneath on the page.
// The ATS portfolio downloads as a PDF.

type Contact = AtsContact

/** "mohan kumar" → "Mohan Kumar", "chennai" → "Chennai". Only all-lowercase text is changed, so "McDonald" or "iOS" stay as typed. */
const capitalised = (v: string) => (v && v === v.toLowerCase() ? v.replace(/(^|[\s,.\-'])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase()) : v)

const contactOf = (p: Portfolio, user: PublicUser): Contact => {
  const r = p.resume
  return {
    name: capitalised(r?.name || user.profile.fullName),
    email: r?.email || user.email,
    phone: r?.phone || '',
    location: capitalised(r?.location || [user.profile.city, user.profile.state].filter(Boolean).join(', ')),
    links: r?.links ?? [],
  }
}

/** The ATS portfolio: one column, standard headings, plain text. Matches the downloaded PDF. */
function AtsDocument({ p, c }: { p: Portfolio; c: Contact }) {
  const r = p.resume
  const H = ({ children }: { children: React.ReactNode }) => (
    <h2 className="mt-6 mb-2 border-b border-gray-900 pb-1 text-sm font-bold uppercase tracking-wider">{children}</h2>
  )
  return (
    <article className="rounded-lg bg-white p-6 md:p-10 text-gray-900" aria-label="ATS portfolio">
      <p className="text-2xl md:text-3xl font-black">{c.name}</p>
      <p className="font-bold">{p.jobTitle}</p>
      <p className="mt-1 text-sm text-gray-700 break-words">{[c.email, c.phone, c.location, ...(c.links ?? [])].filter(Boolean).join(' | ')}</p>

      <H>Summary</H>
      <p className="text-sm leading-relaxed">{p.summary}</p>

      {!!p.skills?.length && (
        <>
          <H>Skills</H>
          <p className="text-sm leading-relaxed">{p.skills.join(', ')}</p>
        </>
      )}

      {!!r?.experience.length && (
        <>
          <H>Experience</H>
          <div className="grid gap-3">
            {r.experience.map((e, i) => (
              <div key={i} className="text-sm">
                <p className="font-bold">{[e.title, e.organization].filter(Boolean).join(', ')}</p>
                {(e.location || e.dates) && <p className="text-gray-700">{[e.location, e.dates].filter(Boolean).join(' | ')}</p>}
                <ul className="mt-1 list-disc pl-5">{e.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>
              </div>
            ))}
          </div>
        </>
      )}

      {!!r?.projects.length && (
        <>
          <H>Projects</H>
          <div className="grid gap-3">
            {r.projects.map((x, i) => (
              <div key={i} className="text-sm"><p className="font-bold">{x.title}</p><p>{x.description}</p></div>
            ))}
          </div>
        </>
      )}

      <H>Portfolio Projects</H>
      <div className="grid gap-3">
        {p.projects.map((x) => (
          <div key={x.title} className="text-sm"><p className="font-bold">{x.title}</p><p>{x.description || x.build}</p></div>
        ))}
      </div>

      {!!r?.education.length && (
        <>
          <H>Education</H>
          <div className="grid gap-2">
            {r.education.map((e, i) => (
              <div key={i} className="text-sm">
                <p className="font-bold">{[e.degree, e.school].filter(Boolean).join(', ')}</p>
                {(e.dates || e.details) && <p className="text-gray-700">{[e.dates, e.details].filter(Boolean).join(' | ')}</p>}
              </div>
            ))}
          </div>
        </>
      )}
      {!!r?.certifications.length && (<><H>Certifications</H><ul className="list-disc pl-5 text-sm">{r.certifications.map((x) => <li key={x}>{x}</li>)}</ul></>)}
      {!!r?.achievements.length && (<><H>Achievements</H><ul className="list-disc pl-5 text-sm">{r.achievements.map((x) => <li key={x}>{x}</li>)}</ul></>)}
      {!!r?.languages.length && (<><H>Languages</H><p className="text-sm">{r.languages.join(', ')}</p></>)}
    </article>
  )
}


function PortfolioView({ p: initial, user }: { p: Portfolio; user: PublicUser }) {
  const [p] = useState(initial)
  const [note, setNote] = useState<string | null>(null)
  const c = contactOf(p, user)
  const block = 'rounded-lg bg-white text-fa-ink p-5 md:p-6'
  const head = (t: string) => <h2 className="mb-3 text-sm font-bold tracking-wider text-white px-3 py-2 -mx-5 md:-mx-6 -mt-5 md:-mt-6 rounded-t-lg" style={{ backgroundColor: PB.hired }}>{t}</h2>
  const download = () =>
    downloadAtsPdf(p, c).then(() => trackEvent('pdf_downloaded', { kind: 'ats_portfolio' })).catch((e) => setNote((e as Error).message))
  return (
    <div className="max-w-4xl grid gap-6">
      <div>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <p className={ui.eyebrow}>💼 HIRED PATH · MY ATS PORTFOLIO</p>
          <DemoBadge mode={p.aiMode} />
        </div>
        <h1 className="flex items-center gap-3 text-3xl md:text-5xl font-black leading-[0.95] mb-3"><Briefcase className="h-9 w-9 shrink-0" aria-hidden /> {p.jobTitle.toUpperCase()}</h1>
        <div className="mt-2 h-[3px] w-full" style={{ backgroundColor: PB.founder }} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className={ui.btn} onClick={download}><Download className="mr-2 h-4 w-4" aria-hidden /> DOWNLOAD ATS PORTFOLIO (PDF)</button>
      </div>
      {note && <ErrorNote error={note} />}

      <AtsDocument p={p} c={c} />

      <div className="pt-2">
        <p className={ui.eyebrowSm}>YOUR COACHING NOTES (NOT PART OF THE ATS PORTFOLIO)</p>
      </div>
      <div className={block}>
        {head('MY UNFAIR ADVANTAGE FOR THIS JOB')}
        <ul className="list-disc pl-5 space-y-1 text-sm">{p.advantagePoints.map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
      <div className={block}>
        {head('HOW TO BUILD MY PORTFOLIO PROJECTS')}
        <div className="grid gap-5">
          {p.projects.map((x, i) => (
            <div key={x.title} className="border-l-4 pl-4" style={{ borderColor: PB.founder }}>
              <p className="font-bold">{i + 1}. {x.title}</p>
              <p className="text-sm"><span className="font-bold">Problem it shows I can solve:</span> {x.problem}</p>
              <ol className="mt-1 list-decimal pl-5 text-sm">{x.steps.map((st) => <li key={st}>{st}</li>)}</ol>
              <p className="mt-1 text-sm text-fa-muted"><span className="font-bold">What it proves:</span> {x.shows}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <div className={block}>
          {head('MORE JOBS TO LOOK AT')}
          <ul className="space-y-2 text-sm">{p.moreJobs.map((j) => <li key={j.title}><span className="font-bold">{j.title}</span> · {j.why}</li>)}</ul>
        </div>
        <div className={block}>
          {head('SKILLS & CERTIFICATES TO ADD')}
          <ul className="list-disc pl-5 space-y-1 text-sm">{p.skillsToBuild.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </div>
      <div className={block}>
        {head('MY 30-DAY PORTFOLIO PLAN')}
        <ul className="list-disc pl-5 space-y-1 text-sm">{p.thirtyDayPlan.map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
      <div className="flex flex-wrap gap-3">
        <button className={ui.btn} onClick={download}>DOWNLOAD ATS PORTFOLIO (PDF)</button>
        <a href={BOOKING_URL} target="_blank" rel="noopener noreferrer" className={ui.btnOutline} onClick={() => trackEvent('booking_clicked', { from: 'portfolio' })}>REVIEW IT WITH KK</a>
        <Link href="/future-accelerator" className={ui.btnGhost}>Back to my Opportunity Map</Link>
      </div>
      <p className="text-xs text-fa-faint">Written with AI as a starting point. Portfolio projects are planned work: keep them as &quot;in progress&quot; until you have done them.</p>
    </div>
  )
}

function PortfolioRouter() {
  const params = useSearchParams()
  const jobId = params.get('job')
  const id = params.get('id')
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined)
  const [p, setP] = useState<Portfolio | null>(null)
  const [error, setError] = useState<{ msg: string; retry?: () => void } | null>(null)
  const started = useRef(false)

  useEffect(() => {
    api<{ user: PublicUser | null }>('/api/fa/auth').then((r) => setUser(r.user)).catch(() => setUser(null))
  }, [])
  useEffect(() => {
    if (!user || started.current) return
    started.current = true
    const run = () => {
      setError(null)
      const req = id
        ? api<{ portfolio: Portfolio }>(`/api/fa/portfolio?id=${encodeURIComponent(id)}`)
        : api<{ portfolio: Portfolio }>('/api/fa/portfolio', { json: { jobId } })
      req
        .then((r) => {
          setP(r.portfolio)
          if (!id) window.history.replaceState(null, '', `/future-accelerator/portfolio?id=${encodeURIComponent(r.portfolio.id)}`)
        })
        .catch((e) => setError({ msg: e.message, retry: run }))
    }
    if (id || jobId) run()
  }, [user, id, jobId])

  if (user === undefined) return <Spinner label="Loading…" />
  if (!user) {
    return (
      <div className="max-w-3xl">
        <AuthForms compact saveLabel="" heading="Sign in to generate your portfolio" sub="Create a free account (or log in). Your portfolios are saved to your account." onDone={(r) => setUser(r.user)} />
      </div>
    )
  }
  if (!id && !jobId) {
    return (
      <div className={`${ui.card} p-8 max-w-3xl`}>
        <p className="text-fa-ink font-bold mb-4">Choose a job title on your Opportunity Map first.</p>
        <Link href="/future-accelerator" className={ui.btn}>GO TO MY OPPORTUNITY MAP</Link>
      </div>
    )
  }
  if (error) return <ErrorNote error={error.msg} onRetry={error.retry} />
  if (!p) return <Spinner label={id ? 'Loading your portfolio…' : 'Generating your portfolio… this can take up to a minute'} />
  return <PortfolioView p={p} user={user} />
}

export default function PortfolioPage() {
  return (
    <main className="fa-theme bg-fa-page text-fa-ink min-h-screen">
      <Header />
      <section className="px-4 md:px-6 py-16 md:py-20">
        <div className="max-w-6xl mx-auto">
          <Suspense fallback={<Spinner />}>
            <PortfolioRouter />
          </Suspense>
        </div>
      </section>
      <Footer />
    </main>
  )
}
