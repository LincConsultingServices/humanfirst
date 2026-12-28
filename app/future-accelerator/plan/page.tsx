'use client'

import Link from 'next/link'
import { Suspense, useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Header } from '@/components/header'
import { Footer } from '@/components/footer'
import { api, trackEvent } from '@/components/fa/client'
import { AuthForms, type PublicUser } from '@/components/fa/auth-forms'
import { DemoBadge, ErrorNote, RiskBadge, Spinner } from '@/components/fa/parts'
import { BOOKING_URL } from '@/lib/fa/quick'
import { downloadPlanPdf } from '@/lib/fa/pdf'
import { ui } from '@/lib/fa/ui'
import type { BusinessPlan, Job, PlanOption } from '@/lib/fa/types'

const OWN = -1

// ---------------------------------------------------------------- choose the interview problem

function PlanBuilder({ jobId, user, onCreated }: { jobId: string; user: PublicUser; onCreated: (p: BusinessPlan, note: string) => void }) {
  const [job, setJob] = useState<Job | null>(null)
  const [options, setOptions] = useState<PlanOption[]>([])
  const [mode, setMode] = useState<'live' | 'demo'>('live')
  const [pick, setPick] = useState<number | null>(null)
  const [own, setOwn] = useState({ problem: '', solution: '' })
  const [company, setCompany] = useState('')
  const [otherCompany, setOtherCompany] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ msg: string; retry?: () => void } | null>(null)

  const load = useCallback(() => {
    setError(null)
    api<{ job: Job; options: PlanOption[]; aiMode: 'live' | 'demo' }>('/api/fa/plan', { json: { action: 'options', jobId } })
      .then((r) => {
        setJob(r.job)
        setOptions(r.options)
        setMode(r.aiMode)
        if (r.job.targetCompanies[0]) setCompany(r.job.targetCompanies[0])
      })
      .catch((e) => setError({ msg: e.message, retry: load }))
  }, [jobId])
  useEffect(load, [load])

  if (!job) return error ? <ErrorNote error={error.msg} onRetry={error.retry} /> : <Spinner label="Finding problems you could pitch to solve…" />

  const chosen = pick === OWN ? own : pick != null ? options[pick] : null
  const ready = !!chosen && chosen.problem.trim().length >= 10 && company.trim().length >= 2

  async function submit() {
    if (!chosen) return
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ plan: BusinessPlan; to: string; emailed?: boolean; emailNote?: string }>('/api/fa/plan', {
        json: { action: 'create', jobId, company: company.trim(), problem: chosen.problem.trim(), solution: chosen.solution.trim() },
      })
      onCreated(r.plan, r.emailed ? `We've emailed your business plan to ${r.to}.` : r.emailNote ?? '')
    } catch (e) {
      setError({ msg: (e as Error).message, retry: submit })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-center gap-3 mb-4"><p className={ui.eyebrow}>💼 HIRED PATH · BUSINESS PLAN</p><DemoBadge mode={mode} /></div>
      <h1 className="text-4xl md:text-6xl font-black leading-[0.95] mb-4">{job.title.toUpperCase()}</h1>
      <div className="flex flex-wrap items-center gap-3 mb-10">
        <RiskBadge risk={job.risk} />
        {job.emerging && <span className="text-[11px] tracking-wider text-fa-primary">EMERGING</span>}
        <span className="text-sm text-fa-muted">{job.solution}</span>
      </div>

      <div className={`${ui.card} p-5 md:p-8 grid gap-8`}>
        <div>
          <p className="font-black text-fa-ink text-lg mb-1">1. Which company would you apply to?</p>
          <p className="text-sm text-fa-muted mb-4">Suggestions near your city, not verified vacancies.</p>
          <div className="flex flex-wrap gap-2">
            {job.targetCompanies.map((c) => (
              <button key={c} type="button" aria-pressed={!otherCompany && company === c}
                onClick={() => { setOtherCompany(false); setCompany(c) }}
                className={`rounded-full border px-3.5 py-1.5 text-sm ${!otherCompany && company === c ? 'border-fa-primary text-fa-ink bg-fa-primary/10' : 'border-fa-line text-fa-body hover:border-fa-accent'}`}>
                {c}
              </button>
            ))}
            <button type="button" aria-pressed={otherCompany} onClick={() => { setOtherCompany(true); setCompany('') }}
              className={`rounded-full border border-dashed px-3.5 py-1.5 text-sm ${otherCompany ? 'border-fa-primary text-fa-ink' : 'border-fa-line text-fa-muted hover:border-fa-primary'}`}>
              Another company
            </button>
          </div>
          {otherCompany && (
            <input className={`${ui.input} mt-3 max-w-md`} value={company} onChange={(e) => setCompany(e.target.value)} maxLength={120} placeholder="Company name" aria-label="Company name" autoFocus />
          )}
        </div>

        <fieldset>
          <legend className="font-black text-fa-ink text-lg mb-1">2. The problem I&apos;d pitch to solve in my interview</legend>
          <p className="text-sm text-fa-muted mb-4">
            &quot;If I apply as a {job.title} at {company || '___'}, this is the problem I&apos;ll solve starting on day one.&quot; Choose one of these, based on your unfair advantage, or write your own.
          </p>
          <div className="grid gap-3">
            {options.map((o, i) => (
              <label key={i} className={`${ui.card} flex cursor-pointer gap-4 p-4 transition-colors ${pick === i ? 'border-fa-primary' : 'hover:border-fa-accent'}`}>
                <input type="radio" name="fa-problem" className="mt-1 accent-fa-primary" checked={pick === i} onChange={() => setPick(i)} />
                <span>
                  <span className="block font-bold text-fa-ink mb-1">{o.problem}</span>
                  <span className="block text-sm text-fa-muted">{o.solution}</span>
                </span>
              </label>
            ))}
            <label className={`${ui.card} flex cursor-pointer gap-4 p-4 transition-colors ${pick === OWN ? 'border-fa-primary' : 'hover:border-fa-accent'}`}>
              <input type="radio" name="fa-problem" className="mt-1 accent-fa-primary" checked={pick === OWN} onChange={() => setPick(OWN)} />
              <span className="flex-1">
                <span className="block font-bold text-fa-ink mb-1">✍️ Write my own</span>
                {pick === OWN && (
                  <span className="mt-3 grid gap-3">
                    <textarea rows={2} className={ui.input} value={own.problem} onChange={(e) => setOwn({ ...own, problem: e.target.value })} maxLength={500} placeholder="The problem I'll solve starting on day one…" aria-label="The problem" />
                    <textarea rows={2} className={ui.input} value={own.solution} onChange={(e) => setOwn({ ...own, solution: e.target.value })} maxLength={500} placeholder="How I'll solve it (optional)…" aria-label="My solution" />
                  </span>
                )}
              </span>
            </label>
          </div>
        </fieldset>

        <div className="space-y-4">
          <ErrorNote error={error?.msg ?? null} onRetry={error?.retry} />
          <button className={ui.btn} disabled={!ready || busy} onClick={submit}>{busy ? 'WRITING YOUR BUSINESS PLAN…' : 'CREATE MY BUSINESS PLAN'}</button>
          <p className="text-xs text-fa-faint">We&apos;ll show your plan here and email it to {user.email}.</p>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- the finished plan

function PlanView({ p, user, note }: { p: BusinessPlan; user: PublicUser; note: string }) {
  const [msg, setMsg] = useState(note)
  const x = p.plan
  const Block = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <p className={`${ui.eyebrowSm} mb-2`}>{title}</p>
      <div className="text-fa-body leading-relaxed">{children}</div>
    </div>
  )
  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-center gap-3 mb-4"><p className={ui.eyebrow}>MY BUSINESS PLAN</p><DemoBadge mode={p.aiMode} /></div>
      <h1 className="text-3xl md:text-5xl font-black leading-[0.95] mb-3">{x.headline}</h1>
      <p className="text-fa-muted mb-6">{p.jobTitle} · {p.company}</p>
      {msg && <p className="mb-6 rounded border border-fa-primary px-4 py-3 text-sm text-fa-ink" aria-live="polite">{msg}</p>}

      <div className="rounded-lg border-2 border-fa-primary p-5 md:p-6 mb-6" style={{ backgroundColor: 'rgba(107,123,175,0.08)' }}>
        <p className={`${ui.eyebrowSm} mb-2`}>MY INTERVIEW PITCH</p>
        <p className="text-lg md:text-xl font-black text-fa-ink leading-snug">&quot;{x.interviewPitch}&quot;</p>
      </div>

      <div className={`${ui.card} p-5 md:p-8 grid gap-6 md:grid-cols-2`}>
        <Block title="THE PROBLEM I WILL SOLVE">{x.problem}</Block>
        <Block title="MY SOLUTION">{x.solution}</Block>
        <div className="md:col-span-2"><Block title="WHY ME">{x.whyMe}</Block></div>
        <Block title="FIRST 30 DAYS">{x.days30}</Block>
        <Block title="DAYS 31–60">{x.days60}</Block>
        <Block title="DAYS 61–90">{x.days90}</Block>
        <Block title="HOW I'LL MEASURE SUCCESS"><ul className="list-disc pl-5 space-y-1">{x.measures.map((m) => <li key={m}>{m}</li>)}</ul></Block>
      </div>

      <div className={`${ui.card} border-fa-primary p-5 md:p-8 mt-6`}>
        <p className={`${ui.eyebrowSm} mb-2`}>ADD THIS TO MY RESUME · PROJECTS SECTION</p>
        <p className="font-bold text-fa-ink mb-2">{x.resumeTitle}</p>
        <ul className="list-disc pl-5 space-y-1 text-fa-body">{x.resumeBullets.map((b) => <li key={b}>{b}</li>)}</ul>
        <button
          className={`${ui.btnGhost} mt-4`}
          onClick={() => navigator.clipboard?.writeText([x.resumeTitle, ...x.resumeBullets.map((b) => `• ${b}`)].join('\n')).then(() => setMsg('Copied the resume section. Paste it under "Projects" on your resume.')).catch(() => {})}
        >
          Copy for my resume
        </button>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <button className={ui.btn} onClick={() => downloadPlanPdf(p, user.profile.fullName).then(() => trackEvent('pdf_downloaded', { kind: 'business_plan' })).catch((e) => setMsg((e as Error).message))}>DOWNLOAD PDF</button>
        <button className={ui.btnOutline} onClick={() => { setMsg('Sending…'); api<{ to: string }>('/api/fa/plan', { json: { action: 'email', id: p.id } }).then((r) => setMsg(`Emailed to ${r.to}.`)).catch((e) => setMsg((e as Error).message)) }}>EMAIL ME THE PLAN</button>
        <a href={BOOKING_URL} target="_blank" rel="noopener noreferrer" className={ui.btnOutline} onClick={() => trackEvent('booking_clicked', { from: 'business_plan' })}>PRACTICE WITH KK</a>
        <Link href="/future-accelerator" className={ui.btnGhost}>Back to my Opportunity Map</Link>
      </div>
      <p className="mt-6 text-xs text-fa-faint">Written with AI as a starting point. Check the company&apos;s real situation before your interview.</p>
    </div>
  )
}

// ---------------------------------------------------------------- router

function PlanRouter() {
  const params = useSearchParams()
  const jobId = params.get('job')
  const id = params.get('id')
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined)
  const [plan, setPlan] = useState<BusinessPlan | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<{ user: PublicUser | null }>('/api/fa/auth').then((r) => setUser(r.user)).catch(() => setUser(null))
  }, [])
  useEffect(() => {
    if (!user || !id) return
    api<{ plan: BusinessPlan }>(`/api/fa/plan?id=${encodeURIComponent(id)}`).then((r) => setPlan(r.plan)).catch((e) => setError(e.message))
  }, [user, id])

  if (user === undefined) return <Spinner label="Loading…" />
  if (!user) {
    return (
      <div className="max-w-3xl">
        <AuthForms compact saveLabel="" heading="Sign in to create your business plan" sub="Create a free account (or log in). Your business plans are saved to your account and emailed to you." onDone={(r) => setUser(r.user)} />
      </div>
    )
  }
  if (error) return <ErrorNote error={error} />
  if (plan) return <PlanView p={plan} user={user} note={note} />
  if (id) return <Spinner label="Loading your business plan…" />
  if (!jobId) {
    return (
      <div className={`${ui.card} p-8 max-w-3xl`}>
        <p className="text-fa-ink font-bold mb-4">Choose a job title on your Opportunity Map first.</p>
        <Link href="/future-accelerator" className={ui.btn}>GO TO MY OPPORTUNITY MAP</Link>
      </div>
    )
  }
  return (
    <PlanBuilder
      jobId={jobId}
      user={user}
      onCreated={(p, n) => {
        setNote(n)
        setPlan(p)
        window.history.replaceState(null, '', `/future-accelerator/plan?id=${encodeURIComponent(p.id)}`)
        window.scrollTo({ top: 0 })
      }}
    />
  )
}

export default function PlanPage() {
  return (
    <main className="fa-theme bg-fa-page text-fa-ink min-h-screen">
      <Header />
      <section className="px-4 md:px-6 py-16 md:py-20">
        <div className="max-w-6xl mx-auto">
          <Suspense fallback={<Spinner />}>
            <PlanRouter />
          </Suspense>
        </div>
      </section>
      <Footer />
    </main>
  )
}
