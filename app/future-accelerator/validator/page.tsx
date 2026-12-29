'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { RefreshCw, RotateCcw } from 'lucide-react'
import { PhasePage, scrollPhaseTop } from '@/components/fa/phase-page'
import { api, trackEvent } from '@/components/fa/client'
import { AuthForms, type PublicUser } from '@/components/fa/auth-forms'
import { IDEA_DRAFT_KEY } from '@/components/fa/idea-composer'
import { DemoBadge, ErrorNote, Spinner, TypingDots } from '@/components/fa/parts'
import { Composer } from '@/components/fa/composer'
import { EmailReportButton } from '@/components/fa/email-report'
import { Topics } from '@/components/fa/topics'
import { FixFirst, reportTopics, ScoreSummary, Scorecard, type ReportTab } from '@/components/fa/report-view'
import { BOOKING_URL, WAR_ROOM_URL } from '@/lib/fa/quick'
import { shortSources } from '@/lib/fa/cite'
import { downloadValidationPdf } from '@/lib/fa/pdf'
import { recClass, ui } from '@/lib/fa/ui'
import type { FASession, Validation } from '@/lib/fa/types'

const SUGGESTIONS = [
  'Who is my most likely first paying customer?',
  'What is the biggest reason this could fail?',
  'How could I test this with $0 this week?',
  'Which pricing model would suit this best?',
  'How would I reach my first 10 customers?',
]

function warRoomLink(v: Validation) {
  const last = v.versions.at(-1)
  const q = new URLSearchParams({ hf_ref: v.id, hf_idea: v.title.slice(0, 120), utm_source: 'humanfirst', utm_medium: 'idea_validator', utm_campaign: 'future_accelerator' })
  if (last) {
    q.set('hf_score', String(last.report.total))
    q.set('hf_rec', last.report.recommendation)
  }
  return `${WAR_ROOM_URL}?${q.toString()}`
}

// ---------------------------------------------------------------- start screen
function StartScreen({ onCreated }: { onCreated: (v: Validation, auto?: boolean) => void }) {
  const params = useSearchParams()
  const [session, setSession] = useState<FASession | null>(null)
  const [mode, setMode] = useState<'live' | 'demo'>('live')
  const [ideaId, setIdeaId] = useState<string>('')
  const [f, setF] = useState({ title: '', description: '', url: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [existing, setExisting] = useState<Validation[]>([])

  useEffect(() => {
    api<{ session: FASession; aiMode: 'live' | 'demo' }>('/api/fa/session').then((r) => {
      setSession(r.session)
      setMode(r.aiMode)
      // From the start page's "Describe your idea…" chat box: open the advisor chat on that idea.
      if (params.get('from') === 'chat') {
        const raw = sessionStorage.getItem(IDEA_DRAFT_KEY)
        sessionStorage.removeItem(IDEA_DRAFT_KEY)
        const draft = raw ? (JSON.parse(raw) as { text?: string; url?: string }) : null
        if (draft?.text && draft.text.length >= 10) {
          setBusy(true)
          api<{ validation: Validation }>('/api/fa/validator', {
            json: { action: 'create', title: ideaTitle(draft.text), description: draft.text, url: draft.url || '' },
          })
            .then((x) => onCreated(x.validation))
            .catch((e) => { setF({ title: ideaTitle(draft.text!), description: draft.text!, url: draft.url || '' }); setError((e as Error).message); setBusy(false) })
          return
        }
      }
      const want = params.get('idea')
      const idea = r.session.ideas.find((i) => i.id === want)
      if (idea) pick(idea.id, r.session)
      // "Quick check first" from the results: start the analysis straight away.
      if (idea && params.get('auto') === '1') {
        setBusy(true)
        api<{ validation: Validation }>('/api/fa/validator', {
          json: { action: 'create', ideaId: idea.id, title: idea.idea, description: ideaDescription(idea) },
        })
          .then((x) => onCreated(x.validation, true))
          .catch((e) => { setError((e as Error).message); setBusy(false) })
      }
    }).catch(() => {})
    api<{ validations: Validation[] }>('/api/fa/validator').then((r) => setExisting(r.validations)).catch(() => {})
  }, [params]) // eslint-disable-line react-hooks/exhaustive-deps

  function pick(id: string, s = session) {
    setIdeaId(id)
    const idea = s?.ideas.find((i) => i.id === id)
    if (idea) setF({ title: idea.idea, description: ideaDescription(idea), url: '' })
    else setF({ title: '', description: '', url: '' })
  }

  async function start(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ validation: Validation }>('/api/fa/validator', { json: { action: 'create', ideaId: ideaId || undefined, ...f } })
      onCreated(r.validation)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const top = session ? session.topIdeas.map((id) => session.ideas.find((i) => i.id === id)).filter(Boolean) : []
  const others = session ? session.ideas.filter((i) => !session.topIdeas.includes(i.id)) : []

  return (
    <>
      <div className="grid flex-1 content-center items-center gap-8 lg:grid-cols-2 lg:gap-12">
      <div>
        <div className="flex items-center gap-3 mb-4"><p className={ui.eyebrow}>CHECK MY BUSINESS IDEA</p><DemoBadge mode={mode} /></div>
        <h1 className="text-3xl sm:text-4xl xl:text-5xl font-black mb-5">Is Your Business Idea Actually Worth Building?</h1>
        <p className="text-base md:text-lg text-fa-body leading-relaxed">Tell us your idea. You get a score out of 100, the biggest risks, and what to do next.</p>
      </div>

      <form onSubmit={start} className={`${ui.card} p-5 md:p-7`}>
        {(top.length > 0 || others.length > 0) && (
          <div className="mb-6">
            <label className={ui.label} htmlFor="v-pick">CHOOSE ONE OF YOUR BUSINESS IDEAS</label>
            <select id="v-pick" className={ui.input} value={ideaId} onChange={(e) => pick(e.target.value)}>
              <option value="">✍️ Enter a new idea instead</option>
              {top.length > 0 && <optgroup label="My Opportunity Map">{top.map((i) => <option key={i!.id} value={i!.id}>{i!.idea}</option>)}</optgroup>}
              {others.length > 0 && <optgroup label="Other generated ideas">{others.map((i) => <option key={i.id} value={i.id}>{i.idea}</option>)}</optgroup>}
            </select>
          </div>
        )}
        <div className="grid gap-4">
          <div><label className={ui.label} htmlFor="v-title">IDEA NAME</label><input id="v-title" className={ui.input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={140} placeholder="e.g. Weekend coding club for 10–14 year olds" /></div>
          <div><label className={ui.label} htmlFor="v-desc">DESCRIBE THE IDEA (EDIT FREELY)</label><textarea id="v-desc" rows={4} className={ui.input} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={2000} placeholder="What is it, who is it for, and what problem does it solve?" /></div>
          <div><label className={ui.label} htmlFor="v-url">EXISTING WEBSITE OR PRODUCT URL (OPTIONAL)</label><input id="v-url" className={ui.input} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></div>
        </div>
        <div className="mt-6 space-y-4">
          <ErrorNote error={error} />
          <button type="submit" className={ui.btn} disabled={busy || f.title.trim().length < 3 || f.description.trim().length < 10}>{busy ? 'STARTING…' : 'VALIDATE MY BUSINESS IDEA'}</button>
          {session?.unfairAdvantage && <p className="text-xs text-fa-faint">The advisor already knows your 5 U&apos;s, unfair advantage and city.</p>}
        </div>
      </form>
      </div>

      {existing.length > 0 && (
        <div className="mt-12">
          <h2 className={`${ui.h3} mb-4`}>YOUR PREVIOUS VALIDATIONS</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {existing.map((v) => {
              const last = v.versions.at(-1)?.report
              return (
                <Link key={v.id} href={`/future-accelerator/validator?id=${v.id}&from=ideas`} className={`${ui.card} block p-5 transition-all duration-300 hover:border-fa-primary`}>
                  <p className="text-fa-ink font-bold mb-2">{v.title}</p>
                  {last ? <span className={`inline-block rounded px-2 py-1 text-xs font-bold ${recClass(last.recommendation)}`}>{last.total}/100 · {last.recommendation}</span> : <span className="text-xs text-fa-muted">In progress</span>}
                </Link>
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}

// ---------------------------------------------------------------- workspace
// One column, in the order people read it: the score and what it means, the report, then
// (optional) the advisor chat for improving the idea and re-assessing.
function ValidatorWorkspace({ id }: { id: string }) {
  const [v, setV] = useState<Validation | null>(null)
  const [mode, setMode] = useState<'live' | 'demo'>('live')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<{ msg: string; retry?: () => void } | null>(null)
  const [ver, setVer] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState<ReportTab | 'chat'>('overview')
  const params = useSearchParams()
  const autoRan = useRef(false)
  useEffect(() => {
    if (!v || autoRan.current || params.get('auto') !== '1' || v.versions.length) return
    autoRan.current = true
    act({ action: 'report' }, 'Researching the market and scoring your idea… this can take a minute or two.')
  }, [v]) // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState({ title: '', description: '' })
  const endRef = useRef<HTMLDivElement>(null)

  const load = useCallback(() => {
    api<{ validation: Validation; aiMode: 'live' | 'demo' }>(`/api/fa/validator?id=${encodeURIComponent(id)}`)
      .then((r) => { setV(r.validation); setMode(r.aiMode) })
      .catch((e) => setError({ msg: e.message, retry: load }))
  }, [id])
  useEffect(load, [load])
  useEffect(() => { endRef.current?.parentElement?.scrollTo({ top: 1e6, behavior: 'smooth' }) }, [v?.messages.length, busy, tab])

  async function act(body: Record<string, unknown>, label: string) {
    const go = async () => {
      setBusy(label)
      setError(null)
      try {
        const r = await api<{ validation: Validation; aiMode: 'live' | 'demo' }>('/api/fa/validator', { json: { id, ...body } })
        setV(r.validation)
        setMode(r.aiMode)
        if (body.action === 'report') {
          setVer(null)
          setTab('overview')
          scrollPhaseTop()
        }
      } catch (e) {
        setError({ msg: (e as Error).message, retry: go })
      } finally {
        setBusy(null)
      }
    }
    await go()
  }

  if (!v) return error ? <ErrorNote error={error.msg} onRetry={error.retry} /> : <Spinner label="Loading validation…" />
  const shownVersion = ver ? v.versions.find((x) => x.version === ver) : v.versions.at(-1)
  const r = shownVersion && shortSources(shownVersion.report)
  const openTab = (t: ReportTab | 'chat') => { setTab(t); scrollPhaseTop() }
  const scoring = !!busy && busy.startsWith('Research')
  const send = (content: string) => { if (content.trim()) act({ action: 'message', content: content.trim() }, 'Your advisor is thinking…') }

  const pdf = () => downloadValidationPdf(v, ver).then(() => trackEvent('pdf_downloaded', { kind: 'validation' })).catch((e) => setError({ msg: (e as Error).message }))
  const rescore = () => act({ action: 'report' }, 'Researching the market and scoring your idea… this can take a minute or two.')

  const chatBody = (
    <>
      <div className={`space-y-4 overflow-y-auto p-5 h-[max(180px,calc(100dvh-31rem))]`}>
        {v.messages.slice(1).map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex justify-end"><div className="max-w-[85%] rounded-lg border border-fa-primary/40 px-4 py-3 text-sm text-fa-ink whitespace-pre-line" style={{ backgroundColor: 'rgba(59,98,196,0.1)' }}>{m.content}</div></div>
          ) : (
            <div key={i} className="flex gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-fa-primary text-[11px] font-black text-white" aria-hidden>HF</div>
              <div className="rounded-lg border border-fa-tint2 bg-fa-surface px-4 py-3 text-sm text-fa-body leading-relaxed whitespace-pre-line">{m.content}</div>
            </div>
          ),
        )}
        {busy && !scoring && <TypingDots label={busy.replace(/…$/, '')} />}
        <div ref={endRef} />
      </div>
      <div className="border-t border-fa-tint2 p-4 space-y-3">
        <div className="flex gap-2 overflow-x-auto [scrollbar-width:thin] pb-1">
          {SUGGESTIONS.map((q) => <button key={q} disabled={!!busy} onClick={() => send(q)} className="shrink-0 rounded border border-fa-line px-3 py-1.5 text-xs text-fa-body hover:border-fa-primary hover:text-fa-primary disabled:opacity-50">{q}</button>)}
        </div>
        <Composer placeholder="Answer the advisor or ask a question…" disabled={!!busy} onSend={(t) => send(t)} />
        <div className="flex flex-row-reverse flex-wrap items-center justify-end gap-x-6 gap-y-3">
          <div className="flex gap-4">
            <button className="inline-flex items-center gap-1 text-xs text-fa-muted hover:text-fa-primary disabled:opacity-50" disabled={!!busy} onClick={() => act({ action: 'regenerate' }, 'Rewriting the last reply…')}><RefreshCw className="h-3 w-3" /> Regenerate reply</button>
            <button className="inline-flex items-center gap-1 text-xs text-fa-muted hover:text-fa-primary disabled:opacity-50" disabled={!!busy} onClick={() => confirm('Clear this conversation and start again? Saved reports are kept.') && act({ action: 'restart' }, 'Restarting…')}><RotateCcw className="h-3 w-3" /> Restart chat</button>
          </div>
          <button className={ui.btnSm} disabled={!!busy} onClick={rescore}>{v.versions.length ? 'SCORE MY IDEA AGAIN' : 'SCORE MY IDEA'}</button>
        </div>
      </div>
    </>
  )

  const editForm = (
    <div className="space-y-3">
      <input className={ui.input} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={140} aria-label="Idea name" />
      <textarea rows={3} className={ui.input} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} maxLength={2000} aria-label="Idea description" />
      <div className="flex gap-3">
        <button className={ui.btnSm} disabled={!!busy} onClick={() => { setEditing(false); act({ action: 'report', title: draft.title, description: draft.description }, 'Researching your updated idea and scoring it again… this can take a minute or two.') }}>SAVE & RE-SCORE</button>
        <button className={ui.btnGhost} onClick={() => setEditing(false)}>Cancel</button>
      </div>
    </div>
  )
  const ideaLinks = (
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-fa-muted">
      <button className="hover:text-fa-primary underline underline-offset-2" onClick={() => { setDraft({ title: v.title, description: v.description }); setEditing(true) }}>Edit idea</button>
      <Link href="/future-accelerator" className="hover:text-fa-primary underline underline-offset-2">Back to my Opportunity Map</Link>
    </div>
  )

  // Before the first score: the idea, then the advisor chat and the SCORE button.
  if (!r || scoring) {
    return (
      <div className="grid flex-1 content-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-10">
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-3"><p className={ui.eyebrowSm}>VALIDATE MY IDEA</p><DemoBadge mode={mode} /></div>
          {editing ? editForm : (
            <>
              <h1 className="text-2xl md:text-4xl font-black leading-none mb-3">{v.title}</h1>
              <p className="text-fa-muted mb-3">{v.description}</p>
              {ideaLinks}
            </>
          )}
        </div>
        <div className="min-w-0 space-y-4">
        {scoring && (
          <div className={`${ui.card} p-8`} role="status" aria-live="polite">
            <Spinner label={busy!} context="validator" />
            <p className="mt-4 text-sm text-fa-faint">We&apos;re looking at demand, competitors, costs and risks. Stay on this page.</p>
          </div>
        )}
        <ErrorNote error={error?.msg ?? null} onRetry={error?.retry} />
        {!scoring && (
          <div className={ui.card}>
            <div className="p-5 border-b border-fa-tint2">
              <p className="font-black text-fa-ink">HumanFirst Business Advisor</p>
              <p className="text-sm text-fa-muted">Answer a few questions for a sharper result, then score your idea.</p>
            </div>
            {chatBody}
          </div>
        )}
        </div>
      </div>
    )
  }

  // After scoring: a pinned summary strip with the score and actions, then one tab at a time.
  const latest = v.versions.at(-1)!
  return (
    <div>
      <div className="sticky top-0 z-30 -mx-4 -mt-6 px-4 md:-mx-8 md:-mt-8 md:px-8 bg-fa-tint/90 backdrop-blur-xl border-b border-fa-tint2 pt-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-3">
          <div className="min-w-0 basis-full lg:basis-0 lg:flex-1">
            <p className={`${ui.eyebrowSm} mb-0.5 whitespace-nowrap`}>VALIDATE MY IDEA{shownVersion!.version !== latest.version ? ` · VERSION ${shownVersion!.version}` : ''}</p>
            <p className="truncate font-black text-fa-ink md:text-lg" title={v.title}>{v.title}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-2xl md:text-3xl font-black text-fa-ink">{r.total}<span className="text-sm text-fa-faint">/100</span></span>
            <span className={`rounded px-2.5 py-1 text-xs md:text-sm font-black ${recClass(r.recommendation)}`}>{r.recommendation}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={ui.btnGhost} onClick={pdf}>PDF</button>
            <EmailReportButton validationId={v.id} version={ver} />
            <a href={warRoomLink(v)} target="_blank" rel="noopener noreferrer" className={ui.btnSm} onClick={() => trackEvent('war_room_clicked', { from: 'validator', score: r.total, recommendation: r.recommendation })}>WAR ROOM</a>
          </div>
        </div>
        <nav className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]" aria-label="Report sections" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => openTab(t.id)}
              className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-bold transition-colors ${tab === t.id ? 'border-fa-primary text-fa-primary' : 'border-transparent text-fa-muted hover:text-fa-ink'}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="pt-6 space-y-4" role="tabpanel">
        <ErrorNote error={error?.msg ?? null} onRetry={error?.retry} />
        {tab === 'overview' && (
          <Topics key={`o${shownVersion!.version}`} then={{ label: 'Scorecard', go: () => openTab('scorecard') }} topics={[
            { label: 'Score', body: <ScoreSummary r={r} /> },
            { label: 'Fix first', body: <FixFirst r={r} /> },
            ...reportTopics(r, 'summary'),
            { label: 'What you wrote', body: (
            <div className={`${ui.card} p-5 md:p-6 space-y-4`}>
              <p className={ui.eyebrowSm}>WHAT YOU WROTE</p>
              {editing ? editForm : <><p className="text-sm text-fa-body">{v.description}</p>{ideaLinks}</>}
              {v.versions.length > 1 && (
                <div>
                  <p className="text-xs text-fa-faint mb-2">Version history</p>
                  <div className="flex flex-wrap gap-2">
                    {v.versions.map((x, i) => {
                      const prev = v.versions[i - 1]?.report.total
                      const delta = prev != null ? x.report.total - prev : null
                      const active = (ver ?? latest.version) === x.version
                      return (
                        <button key={x.version} onClick={() => setVer(x.version)} className={active ? ui.btnSm : ui.btnGhost} title={x.title}>
                          v{x.version}: {x.report.total} {delta != null && delta !== 0 ? `(${delta > 0 ? '+' : ''}${delta})` : ''}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
            ) },
            { label: 'War Room', body: (
            <div className="rounded-lg border border-fa-primary bg-fa-surface p-6 md:p-8">
              <p className={`${ui.eyebrowSm} mb-2`}>PHASE II — FOUNDER NEXT</p>
              <h2 className="text-2xl md:text-3xl font-black mb-3">Now practise selling it.</h2>
              <p className="text-fa-body mb-5">War Room is a one-hour business simulation. You leave with a 30-day plan to reach your first customer.</p>
              <div className="flex flex-wrap gap-3">
                <a href={warRoomLink(v)} target="_blank" rel="noopener noreferrer" className={ui.btn} onClick={() => trackEvent('war_room_clicked', { from: 'validator_bottom', score: r.total, recommendation: r.recommendation })}>TAKE YOUR IDEA TO WAR ROOM</a>
                <a href={BOOKING_URL} target="_blank" rel="noopener noreferrer" className={ui.btnOutline} onClick={() => trackEvent('booking_clicked', { from: 'validator' })}>BOOK A CALL WITH KK</a>
              </div>
            </div>
            ) },
          ]} />
        )}
        {tab === 'scorecard' && <Topics then={{ label: 'Market', go: () => openTab('market') }} topics={[{ label: 'Scorecard', body: <Scorecard r={r} columns /> }]} />}
        {tab === 'market' && <Topics key="market" then={{ label: 'Money', go: () => openTab('money') }} topics={reportTopics(r, 'market')} />}
        {tab === 'money' && <Topics key="money" then={{ label: 'Risks', go: () => openTab('risks') }} topics={reportTopics(r, 'money')} />}
        {tab === 'risks' && <Topics key="risks" then={{ label: 'Action plan', go: () => openTab('action') }} topics={reportTopics(r, 'risks')} />}
        {tab === 'action' && (
          <Topics key="action" then={{ label: 'Advisor chat', go: () => openTab('chat') }} topics={[
            ...reportTopics(r, 'action'),
            { label: 'Real tests', body: (
            <div className={`${ui.card} p-5 md:p-6`}>
              <h3 className={`${ui.eyebrowSm} mb-1`}>TEST IT WITH REAL PEOPLE</h3>
              <p className="text-sm text-fa-muted mb-4">Only real customers can tell you if they will buy. Try these tests, write down what happened, then score the idea again.</p>
              <div className="space-y-3">
                {(latest.report.experiments ?? []).map((e) => <ExperimentRow key={e.id} e={e} disabled={!!busy || shownVersion!.version !== latest.version} onSave={(d) => act({ action: 'experiment', experimentId: e.id, ...d }, 'Saving result…')} />)}
              </div>
            </div>
            ) },
          ]} />
        )}
        {tab === 'chat' && (
          <div className={ui.card}>
            <div className="p-5 border-b border-fa-tint2">
              <p className="font-black text-fa-ink">Improve your idea with the HumanFirst Advisor</p>
              <p className="text-sm text-fa-muted">Answer a few questions or ask your own, then score the idea again.</p>
            </div>
            {chatBody}
          </div>
        )}
      </div>
    </div>
  )
}

const TABS: { id: ReportTab | 'chat'; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'market', label: 'Market' },
  { id: 'money', label: 'Money' },
  { id: 'risks', label: 'Risks' },
  { id: 'action', label: 'Action plan' },
  { id: 'chat', label: 'Advisor chat' },
]

function ExperimentRow({ e, onSave, disabled }: { e: NonNullable<Validation['versions'][number]['report']['experiments']>[number]; onSave: (d: { actualResult: string; meaning?: string; nextAction?: string }) => void; disabled: boolean }) {
  const [d, setD] = useState({ actualResult: e.actualResult ?? '', meaning: e.meaning ?? '', nextAction: e.nextAction ?? '' })
  const [open, setOpen] = useState(false)
  return (
    <div className={`${ui.card} p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex-1 min-w-[240px]">
          <p className="font-black text-fa-ink mb-1">{e.experiment} {e.actualResult && <span className="ml-2 text-[11px] tracking-wider text-fa-primary">RESULT RECORDED</span>}</p>
          <div className="grid gap-1 md:grid-cols-2 text-sm text-fa-body">
            <p><span className="text-fa-faint">What you expect: </span>{e.hypothesis}</p>
            <p><span className="text-fa-faint">Who: </span>{e.audience}</p>
            <p><span className="text-fa-faint">What to do: </span>{e.action}</p>
            <p><span className="text-fa-faint">It worked if: </span>{e.expectedEvidence}</p>
          </div>
        </div>
        <button className={ui.btnGhost} onClick={() => setOpen(!open)}>{open ? 'Close' : e.actualResult ? 'Edit result' : 'Record result'}</button>
      </div>
      {open && (
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <div><label className={ui.label} htmlFor={`${e.id}-actualResult`}>ACTUAL RESULT</label><textarea id={`${e.id}-actualResult`} rows={2} className={ui.input} value={d.actualResult} onChange={(x) => setD({ ...d, actualResult: x.target.value })} maxLength={1500} /></div>
          <div><label className={ui.label} htmlFor={`${e.id}-meaning`}>WHAT IT MEANS</label><textarea id={`${e.id}-meaning`} rows={2} className={ui.input} value={d.meaning} onChange={(x) => setD({ ...d, meaning: x.target.value })} maxLength={1500} /></div>
          <div><label className={ui.label} htmlFor={`${e.id}-nextAction`}>NEXT ACTION</label><textarea id={`${e.id}-nextAction`} rows={2} className={ui.input} value={d.nextAction} onChange={(x) => setD({ ...d, nextAction: x.target.value })} maxLength={1500} /></div>
          <div className="md:col-span-3"><button className={ui.btnSm} disabled={disabled || !d.actualResult.trim()} onClick={() => { onSave(d); setOpen(false) }}>SAVE RESULT</button></div>
        </div>
      )}
    </div>
  )
}

function ValidatorRouter() {
  const params = useSearchParams()
  const router = useRouter()
  const id = params.get('id')
  // Validating an idea needs an account (the map's "Validate idea" asks first; this covers direct links).
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined)
  useEffect(() => {
    api<{ user: PublicUser | null }>('/api/fa/auth').then((r) => setUser(r.user)).catch(() => setUser(null))
  }, [])
  if (user === undefined) return <Spinner label="Loading…" />
  if (!user) {
    return (
      <div className="m-auto w-full max-w-3xl">
        <AuthForms compact saveLabel="" heading="Sign in to validate your idea" sub="Create a free account (or log in). Your validation reports are saved to your account." onDone={(r) => setUser(r.user)} />
      </div>
    )
  }
  return id ? <ValidatorWorkspace id={id} /> : <StartScreen onCreated={(v, auto) => router.push(`/future-accelerator/validator?id=${v.id}${auto ? '&auto=1' : '&from=ideas'}`)} />
}

/** A short name for an idea typed in the chat box: its first sentence, at most 10 words. */
function ideaTitle(text: string) {
  const first = text.trim().split(/(?<=[.!?])\s/)[0].replace(/[.!?]+$/, '')
  const words = first.split(/\s+/)
  const t = words.slice(0, 10).join(' ') + (words.length > 10 ? '…' : '')
  return (t.length >= 3 ? t : 'My idea').slice(0, 140)
}

/** The idea in a few sentences for the validator: each part once (backend ideas use the problem as their description). */
function ideaDescription(idea: { description: string; problem?: string; solution?: string; audience?: string }) {
  const clean = (t?: string) => (t ?? '').trim().replace(/[.\s]+$/, '')
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  const desc = clean(idea.description)
  const parts = [desc]
  const problem = clean(idea.problem)
  if (problem && !same(problem, desc)) parts.push(`Problem: ${problem}`)
  const solution = clean(idea.solution)
  if (solution && !same(solution, desc)) parts.push(`Solution: ${solution}`)
  if (clean(idea.audience)) parts.push(`Target audience: ${clean(idea.audience)}`)
  return parts.filter(Boolean).join('. ') + '.'
}

export default function ValidatorPage() {
  return (
    <PhasePage title="VALIDATE MY IDEA">
      <ValidatorRouter />
    </PhasePage>
  )
}
