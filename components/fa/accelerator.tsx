'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Download, LocateFixed, Loader2, Lock, LogOut, MapPin, RotateCcw } from 'lucide-react'
import { BOOKING_URL, FIVE_U, MIN_ANSWERS, answeredCount, emptyAnswers, fromFiveU, guessLocation, toFiveU, warRoomUrl, type FiveUAnswers } from '@/lib/fa/quick'
import { downloadMapPdf } from '@/lib/fa/pdf'
import { ui } from '@/lib/fa/ui'
import type { FASession, Idea, Job } from '@/lib/fa/types'
import { api, trackEvent } from './client'
import { AuthForms, type PublicUser } from './auth-forms'
import { Modal } from './modal'
import { CareerMapView, FounderTable, GapsTable, HiredTable, PB, StationThreeHeader, WhatsNext, gapRows, ideasOf, jobsOf } from './opportunity-map'
import { DemoBadge, ErrorNote } from './parts'
import { Roadmap, RoadmapToggle, type RoadItem } from './roadmap'
import { IdeaComposer } from './idea-composer'

export const DISMISS_KEY = 'hf_fa_launcher_dismissed'
const DRAFT_KEY = 'hf_fa_draft_v3'

// The playbook's Station 3 prompt as screens:
// 5 U's → Step 1 Check → Step 2 Value unlock (5 questions) → unfair advantage → Step 3 market gaps
// → Step 4 dual-path tables (+ Step 5 Improve) → Step 6 pick winners → Career Accelerator Map → What's next
type Screen = 'landing' | 'fiveU' | 'check' | 'unlock' | 'working' | 'advantage' | 'gaps' | 'paths' | 'winners' | 'map'
type Loc = { city: string; state: string; country: string }
type Draft = { fiveU: FiveUAnswers; location: Loc }
type Err = { msg: string; retry?: () => void } | null
type AIRes = { session: FASession; aiMode: 'live' | 'demo' }

const screenFor = (s: FASession | null): Screen | null => {
  if (!s?.quick?.fiveU) return null
  if (s.map && s.topIdeas.length) return 'map'
  if (s.ideas.length) return 'paths'
  if (s.gaps.length) return 'gaps'
  if (s.unfairAdvantage) return 'advantage'
  if (s.uaQuestions.length) return 'unlock'
  return null
}

function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    const d = JSON.parse(raw)
    return { fiveU: { ...emptyAnswers(), ...d.fiveU }, location: d.location ?? guessLocation() }
  } catch {
    return null
  }
}
function writeDraft(d: Draft | null) {
  try {
    if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    else localStorage.removeItem(DRAFT_KEY)
  } catch {
    /* storage unavailable */
  }
}

// ---------------------------------------------------------------- main

export function Accelerator({ mode = 'page', onExit }: { mode?: 'page' | 'overlay'; onExit?: () => void }) {
  const [screen, setScreen] = useState<Screen>('landing')
  const [session, setSession] = useState<FASession | null>(null)
  const [user, setUser] = useState<PublicUser | null>(null)
  const [aiMode, setAiMode] = useState<'live' | 'demo'>('live')
  const [draft, setDraftState] = useState<Draft>({ fiveU: emptyAnswers(), location: { city: '', state: '', country: '' } })
  const [working, setWorking] = useState('')
  const [error, setError] = useState<Err>(null)
  const [uStep, setUStep] = useState(0)
  const [qStep, setQStep] = useState(0)
  // The unfair advantage appears as a pop-up right after the value-unlock questions.
  const [popup, setPopup] = useState(false)
  const [gate, setGate] = useState<{ title: string; sub: string; then: () => void } | null>(null)
  const [exitOpen, setExitOpen] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const loadedOnce = useRef(false)

  const setDraft = useCallback((fn: (d: Draft) => Draft) => {
    setDraftState((d) => {
      const next = fn(d)
      writeDraft(next)
      return next
    })
  }, [])

  useEffect(() => {
    if (loadedOnce.current) return
    loadedOnce.current = true
    const d = readDraft()
    setDraftState(d ?? { fiveU: emptyAnswers(), location: guessLocation() })
    api<{ session: FASession | null; user: PublicUser | null; aiMode: 'live' | 'demo' }>('/api/fa/session?peek=1')
      .then((r) => {
        setSession(r.session)
        setUser(r.user)
        setAiMode(r.aiMode)
        const next = screenFor(r.session)
        if (mode === 'page' && next) setScreen(next)
        if (next === 'unlock') setQStep(Math.max(0, r.session!.uaAnswers.findIndex((a) => !a)))
      })
      .catch(() => {})
  }, [mode])

  const [dir, setDir] = useState<'forward' | 'back'>('forward')
  const go = (s: Screen) => {
    setError(null)
    setDir(ORDER.indexOf(s) >= 0 && ORDER.indexOf(s) < ORDER.indexOf(screen) ? 'back' : 'forward')
    setScreen(s)
    top.current?.scrollTo({ top: 0 })
    if (mode === 'page') window.scrollTo({ top: 0 })
  }

  /** One playbook step on the server; shows the working screen, returns to `back` on error. */
  async function step(label: string, body: Record<string, unknown>, next: Screen, back: Screen, after?: (s: FASession) => void) {
    const run = async () => {
      setError(null)
      setWorking(label)
      go('working')
      try {
        const r = await api<AIRes>('/api/fa/ai', { json: body })
        setSession(r.session)
        setAiMode(r.aiMode)
        after?.(r.session)
        go(next)
      } catch (e) {
        setError({ msg: (e as Error).message, retry: run })
        setScreen(back)
      }
    }
    await run()
  }

  /** Leaves the accelerator. Progress stays saved (on this device, and in the account when signed in). */
  function exitNow() {
    setExitOpen(false)
    if (onExit) onExit()
    else window.location.href = '/'
  }

  /** Clears this journey and starts again at the very beginning. Signed-in users keep the old one in their account. */
  async function startOver() {
    setRestarting(true)
    try {
      const r = await api<{ session: FASession; user: PublicUser | null }>('/api/fa/session?new=1')
      setSession(r.session)
      if (r.user) setUser(r.user)
    } catch {
      setSession(null)
    }
    writeDraft(null)
    setDraftState({ fiveU: emptyAnswers(), location: { city: '', state: '', country: '' } })
    setUStep(0)
    setQStep(0)
    setPopup(false)
    setGate(null)
    setRestarting(false)
    setExitOpen(false)
    trackEvent('journey_restarted')
    go('landing')
  }

  // Validating, the portfolio and the business plan need an account; everything before is free.
  function signedIn(title: string, sub: string, then: () => void) {
    if (user) then()
    else setGate({ title, sub, then })
  }
  const validate = (idea: Idea) => {
    trackEvent('validator_opened', { from: 'map', idea: idea.idea })
    signedIn('Sign in to validate your idea', `Create a free account (or log in) to validate "${idea.idea}". You'll get a validation report PDF with an explanation, suggestions and what you need to start.`, () => {
      location.href = `/future-accelerator/validator?idea=${encodeURIComponent(idea.id)}&auto=1`
    })
  }
  const makePortfolio = (job: Job) => {
    trackEvent('plan_opened', { from: 'portfolio', job: job.title })
    signedIn('Sign in to generate your portfolio', `Create a free account (or log in) to generate a portfolio PDF for "${job.title}": your unfair advantage, more jobs to look at and 3 portfolio projects.`, () => {
      location.href = `/future-accelerator/portfolio?job=${encodeURIComponent(job.id)}`
    })
  }
  const makePlan = (job: Job) => {
    trackEvent('plan_opened', { from: 'plan', job: job.title })
    signedIn('Sign in to create your business plan', `Create a free account (or log in) to build a business plan for "${job.title}" that you can add to your resume.`, () => {
      location.href = `/future-accelerator/plan?job=${encodeURIComponent(job.id)}`
    })
  }

  // ---- progress (drives the roadmap)
  const savedAnswers = session?.quick?.fiveU ? fromFiveU(session.quick.fiveU) : null
  const uDone = (i: number) => {
    const key = FIVE_U[i].key
    return answeredCount(draft.fiveU[key]) >= MIN_ANSWERS || (!!savedAnswers && answeredCount(savedAnswers[key]) >= MIN_ANSWERS)
  }
  const allU = FIVE_U.every((_, i) => uDone(i))
  const firstOpenU = FIVE_U.findIndex((_, i) => !uDone(i))
  const has = {
    unlock: !!session?.uaQuestions.length,
    advantage: !!session?.unfairAdvantage,
    gaps: !!session?.gaps.length,
    paths: !!session?.ideas.length,
    map: !!session?.map && !!session.topIdeas.length,
  }

  function loadSavedAnswers() {
    const draftEmpty = FIVE_U.every((q) => answeredCount(draft.fiveU[q.key]) === 0)
    if (draftEmpty && savedAnswers) setDraft((d) => ({ ...d, fiveU: savedAnswers, location: session?.location ?? d.location }))
  }
  function openFiveU(i: number) {
    loadSavedAnswers()
    setUStep(i)
    go('fiveU')
  }
  function openSection(s: Screen, sectionId?: string) {
    go(s)
    if (sectionId) setTimeout(() => document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
  }

  // The roadmap panel: shown or hidden with ⋯ (remembered on this device); on phones it opens over the page.
  const [roadOpen, setRoadOpen] = useState(true)
  const [phoneRoad, setPhoneRoad] = useState(false)
  const closePhoneRoad = useCallback(() => setPhoneRoad(false), [])
  useEffect(() => {
    try { if (localStorage.getItem('hf_fa_roadmap') === '0') setRoadOpen(false) } catch { /* storage unavailable */ }
  }, [])
  const setRoad = (v: boolean) => {
    setRoadOpen(v)
    try { localStorage.setItem('hf_fa_roadmap', v ? '1' : '0') } catch { /* ignore */ }
  }

  const workingOn = screen === 'working' ? working : ''
  const st = (id: Screen, done: boolean, reachable: boolean, busyLabel?: string): RoadItem['status'] =>
    screen === id || (busyLabel && workingOn.startsWith(busyLabel)) ? 'current' : done ? 'done' : reachable ? 'open' : 'locked'
  const roadmap: RoadItem[] = [
    { id: 'start', label: 'Start', sub: 'Spot the problem only you can solve', status: screen === 'landing' ? 'current' : 'done', onClick: () => go('landing') },
    {
      id: 'fiveU', label: "Your 5 U's", sub: 'Three short answers each', status: screen === 'fiveU' ? 'current' : allU ? 'done' : 'open',
      onClick: () => openFiveU(allU ? 0 : firstOpenU),
      children: FIVE_U.map((q, i) => ({
        id: q.key, label: `${q.icon} · U ${q.name}`,
        status: screen === 'fiveU' && uStep === i ? 'current' : uDone(i) ? 'done' : i === 0 || uDone(i - 1) ? 'open' : 'locked',
        onClick: () => openFiveU(i),
      })),
    },
    { id: 'check', label: 'Step 1 · Check', sub: "Your 5 U's listed back", status: st('check', has.unlock, allU), onClick: () => { loadSavedAnswers(); go('check') } },
    { id: 'unlock', label: 'Step 2 · Value unlock', sub: '5 questions about U4 & U5', status: st('unlock', has.advantage, has.unlock, 'Writing your 5'), onClick: () => go('unlock') },
    { id: 'advantage', label: 'My unfair advantage', sub: 'My unfair advantage is…', status: st('advantage', has.gaps, has.advantage, 'Finding your unfair'), onClick: () => { setPopup(false); go('advantage') } },
    { id: 'gaps', label: 'Station 3 · Market gap', sub: 'Top 3 pain points', status: st('gaps', has.paths, has.gaps, 'Finding real problems'), onClick: () => go('gaps') },
    { id: 'paths', label: 'Station 4 · Dual-path generator', sub: '10 ideas + 10 job titles', status: st('paths', has.map, has.paths, 'Generating'), onClick: () => openSection('paths', 'fa-founder') },
    { id: 'improve', label: 'Step 5 · Improve', sub: 'Combine · Zero budget · Skeptic', status: !has.paths ? 'locked' : has.map ? 'done' : 'open', onClick: () => openSection('paths', 'fa-improve') },
    { id: 'winners', label: 'Step 6 · Pick my winners', sub: '1 idea + 1 job for the final stage', status: st('winners', has.map, has.paths, 'Building your Career'), onClick: () => go('winners') },
    { id: 'map', label: 'My Career Accelerator Map', sub: 'Final table, map and pitch', status: st('map', false, has.map), onClick: () => openSection('map', 'fa-career-map') },
    { id: 'next', label: "What's next?", sub: 'War Room · Board Room', status: has.map ? 'open' : 'locked', onClick: () => openSection('map', 'fa-whats-next') },
  ]

  // BACK in the top corner: previous question inside the 5 U's and the value questions, otherwise the previous section.
  const prevSection = (() => {
    const i = ORDER.indexOf(screen)
    const id = i > 0 ? ORDER[i - 1] : undefined
    return id ? roadmap.find((x) => x.id === (ROAD_ID[id] ?? id))?.onClick : undefined
  })()
  const topBack: (() => void) | undefined =
    screen === 'working' || screen === 'landing' ? undefined
    : screen === 'fiveU' ? () => (uStep > 0 ? setUStep(uStep - 1) : go('landing'))
    : screen === 'unlock' && qStep > 0 ? () => setQStep(qStep - 1)
    : prevSection

  const s = session
  return (
    <div ref={top} className="h-full overflow-y-auto bg-black text-white">
      <div className={`mx-auto w-full max-w-7xl px-4 md:px-6 py-6 md:py-10 ${roadOpen ? 'md:grid md:grid-cols-[250px_minmax(0,1fr)] md:gap-10' : ''}`}>
        <Roadmap items={roadmap} open={roadOpen} onClose={() => setRoad(false)} phoneOpen={phoneRoad} onPhoneClose={closePhoneRoad} />
        <div className={`min-w-0 ${['paths', 'winners', 'map', 'gaps'].includes(screen) ? '' : roadOpen ? 'max-w-3xl' : 'mx-auto max-w-3xl'}`}>
          <div className="mb-6 flex items-center justify-end gap-3 md:gap-4">
            <div className="mr-auto flex items-center gap-2">
              <RoadmapToggle open={phoneRoad} onClick={() => setPhoneRoad(true)} className="md:hidden" />
              {!roadOpen && <RoadmapToggle open={false} onClick={() => setRoad(true)} className="hidden md:inline-flex" />}
              {topBack && (
                <button
                  type="button"
                  onClick={topBack}
                  aria-label="Back"
                  className="inline-flex h-9 items-center gap-2 rounded border border-gray-600 px-3 md:px-4 text-sm font-bold tracking-wider text-white transition-colors hover:border-[#D4A017] hover:text-[#D4A017]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden /> BACK
                </button>
              )}
            </div>
            {user ? (
              <Link href="/future-accelerator/dashboard" className="text-sm text-gray-400 hover:text-[#D4A017]">My account · {user.profile.fullName.split(' ')[0]}</Link>
            ) : (
              <Link href="/future-accelerator/dashboard" className="text-sm text-gray-400 hover:text-[#D4A017]">Sign in</Link>
            )}
            <button
              type="button"
              onClick={() => setExitOpen(true)}
              className="inline-flex items-center gap-2 rounded border border-gray-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:border-[#D4A017] hover:text-[#D4A017]"
            >
              <LogOut className="h-4 w-4" aria-hidden /> Exit
            </button>
          </div>

          <div key={screen} className={dir === 'back' ? 'fa-enter-back' : 'fa-enter-forward'}>
          {screen === 'landing' && (
            <Landing
              aiMode={aiMode}
              steps={roadmap}
              resume={screenFor(s)}
              onStart={() => {
                trackEvent('agent_started', { from: mode })
                openFiveU(allU ? 0 : firstOpenU)
              }}
              onContinue={() => go(screenFor(s) ?? 'fiveU')}
              onExit={onExit}
            />
          )}
          {screen === 'fiveU' && (
            <FiveUScreen draft={draft} setDraft={setDraft} step={uStep} setStep={setUStep} onDone={() => go('check')} />
          )}
          {screen === 'check' && (
            <CheckScreen
              answers={draft.fiveU}
              error={error}
              onEdit={(i) => openFiveU(i)}
              onConfirm={() => step('Writing your 5 value-unlock questions', { task: 'unlock', fiveU: toFiveU(draft.fiveU) }, 'unlock', 'check', () => setQStep(0))}
            />
          )}
          {screen === 'unlock' && s && has.unlock && (
            <UnlockScreen
              s={s}
              index={qStep}
              setIndex={setQStep}
              error={error}
              onDone={(answers) => step('Finding your unfair advantage', { task: 'advantage', answers }, 'advantage', 'unlock', () => setPopup(true))}
            />
          )}
          {screen === 'working' && <Working label={working} />}
          {screen === 'advantage' && s && has.advantage && (
            <AdvantageStep
              s={s}
              location={draft.location}
              popup={popup}
              onClose={() => setPopup(false)}
              error={error}
              onEdit={() => openFiveU(0)}
              onNext={(loc) => {
                setDraft((d) => ({ ...d, location: loc }))
                step('Finding real problems people will pay to fix', { task: 'gaps', location: loc }, 'gaps', 'advantage')
              }}
            />
          )}
          {screen === 'gaps' && s && has.gaps && (
            <GapsScreen
              s={s}
              error={error}
              onNext={(selected, own) => step('Generating 10 business ideas and 10 job titles', { task: 'opportunities', selected, own }, 'paths', 'gaps', () => writeDraft(null))}
              onRefresh={() => step('Finding real problems people will pay to fix', { task: 'gaps', location: s.location ?? draft.location }, 'gaps', 'gaps')}
            />
          )}
          {screen === 'paths' && s && has.paths && (
            <PathsScreen s={s} aiMode={aiMode} setSession={setSession} onValidate={validate} onPortfolio={makePortfolio} onPlan={makePlan} onWinners={() => go('winners')} />
          )}
          {screen === 'winners' && s && has.paths && (
            <WinnersScreen s={s} error={error} onDone={(ideaIds, jobIds) => step('Building your Career Accelerator Map', { task: 'winners', ideaIds, jobIds }, 'map', 'winners')} />
          )}
          {screen === 'map' && s && has.map && (
            <MapScreen s={s} user={user} aiMode={aiMode} mode={mode} setSession={setSession} onValidate={validate} onPortfolio={makePortfolio} onPlan={makePlan} onExit={onExit} />
          )}
          {screen !== 'working' && <StepNav screen={screen} items={roadmap} />}
          </div>
        </div>
      </div>

      {exitOpen && (
        <Modal label="Leave the Future Accelerator" onClose={() => !restarting && setExitOpen(false)}>
          <p className={`${ui.eyebrow} mb-2`}>EXIT</p>
          <p className="mb-2 text-xl font-bold text-white">Leave the Future Accelerator?</p>
          <p className="mb-6 text-sm text-gray-400">
            {user ? 'Your progress is saved to your account.' : 'Your progress is saved on this device, so you can come back later.'}
          </p>
          <div className="grid gap-3">
            <button type="button" className={`${ui.btn} w-full`} onClick={exitNow} disabled={restarting}>
              <LogOut className="mr-2 h-4 w-4" aria-hidden /> SAVE AND EXIT
            </button>
            <button type="button" className={`${ui.btnOutline} w-full`} onClick={startOver} disabled={restarting}>
              {restarting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <RotateCcw className="mr-2 h-4 w-4" aria-hidden />}
              {restarting ? 'STARTING OVER…' : 'START OVER FROM THE BEGINNING'}
            </button>
            <p className="text-xs text-gray-500">
              Start over clears your answers and begins again at step one.{user ? ' Your earlier journey stays in your account.' : ''}
            </p>
            <button type="button" className="mt-1 text-sm text-gray-400 underline underline-offset-2 hover:text-[#D4A017]" onClick={() => setExitOpen(false)} disabled={restarting}>
              Stay here
            </button>
          </div>
        </Modal>
      )}

      {gate && (
        <Modal label={gate.title} onClose={() => setGate(null)} wide>
          <AuthForms
            compact
            saveLabel=""
            heading={gate.title}
            sub={gate.sub}
            prefill={s?.location}
            onDone={(r) => {
              setUser(r.user)
              const then = gate.then
              setGate(null)
              then()
            }}
          />
        </Modal>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- back / next between sections

const ORDER: Screen[] = ['landing', 'fiveU', 'check', 'unlock', 'advantage', 'gaps', 'paths', 'winners', 'map']
const ROAD_ID: Partial<Record<Screen, string>> = { landing: 'start' }

/** A BACK and a NEXT button under every section. NEXT only moves to a section that is already unlocked. */
function StepNav({ screen, items }: { screen: Screen; items: RoadItem[] }) {
  const i = ORDER.indexOf(screen)
  if (i < 0) return null
  const item = (sc: Screen | undefined) => (sc ? items.find((x) => x.id === (ROAD_ID[sc] ?? sc)) : undefined)
  const prev = item(ORDER[i - 1])
  const next = item(ORDER[i + 1])
  const nextOpen = !!next && next.status !== 'locked'
  const name = (x: RoadItem) => x.label.replace(/^(Step|Station) \d+ · /, '')
  return (
    <nav className="mt-12 border-t border-gray-800 pt-6" aria-label="Move between sections">
      <div className="mb-4 flex items-center gap-1.5" aria-hidden>
        {ORDER.map((sc, n) => (
          <span key={sc} className={`h-1 flex-1 rounded-full transition-colors duration-500 ${n < i ? 'bg-[#D4A017]/70' : n === i ? 'bg-[#D4A017]' : 'bg-gray-800'}`} />
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        {prev ? (
          <button type="button" onClick={prev.onClick} className="inline-flex items-center gap-2 rounded border border-gray-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:border-[#D4A017] hover:text-[#D4A017]">
            <ArrowLeft className="h-4 w-4" aria-hidden /> <span>BACK<span className="hidden sm:inline font-normal text-gray-400"> · {name(prev)}</span></span>
          </button>
        ) : <span />}
        <span className="hidden md:block text-xs text-gray-500">Section {i + 1} of {ORDER.length}</span>
        {next ? (
          <button
            type="button"
            onClick={nextOpen ? next.onClick : undefined}
            disabled={!nextOpen}
            title={nextOpen ? undefined : 'Finish this section to unlock the next one'}
            className="inline-flex items-center gap-2 rounded bg-[#D4A017] px-4 py-2.5 text-sm font-bold text-black transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:bg-gray-800 disabled:text-gray-500"
          >
            <span>NEXT<span className="hidden sm:inline font-normal"> · {name(next)}</span></span> <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        ) : <span />}
      </div>
      {next && !nextOpen && <p className="mt-2 text-right text-xs text-gray-500">Finish this section to unlock the next one.</p>}
    </nav>
  )
}

// ---------------------------------------------------------------- landing

// The welcome screen, set out like an onboarding checklist: progress at the top,
// the journey in three groups, and the next step open with its button.
const LANDING_GROUPS: { title: string; ids: string[] }[] = [
  { title: 'Discover your unfair advantage', ids: ['fiveU', 'check', 'unlock', 'advantage'] },
  { title: 'Find your opportunities', ids: ['gaps', 'paths', 'improve', 'winners'] },
  { title: 'Launch your future', ids: ['map', 'next'] },
]
const plainLabel = (label: string) => label.replace(/^(Step|Station) \d+ · /, '')

function Landing({ aiMode, steps, resume, onStart, onContinue, onExit }: {
  aiMode: 'live' | 'demo'; steps: RoadItem[]; resume: Screen | null; onStart: () => void; onContinue: () => void; onExit?: () => void
}) {
  const byId = new Map(steps.map((x) => [x.id, x]))
  const all = LANDING_GROUPS.flatMap((g) => g.ids).map((id) => byId.get(id)).filter((x): x is RoadItem => !!x)
  const doneCount = all.filter((x) => x.status === 'done').length
  const nextId = all.find((x) => x.status !== 'done')?.id
  const nextGroup = LANDING_GROUPS.findIndex((g) => nextId && g.ids.includes(nextId))
  const [open, setOpen] = useState<number[]>([nextGroup < 0 ? 0 : nextGroup])
  const toggle = (i: number) => setOpen((o) => (o.includes(i) ? o.filter((x) => x !== i) : [...o, i]))
  const begin = (x: RoadItem) => (x.id === 'fiveU' && !resume ? onStart() : x.id === nextId && resume ? onContinue() : x.onClick?.())

  return (
    <div className="py-4 md:py-8">
      <div className="flex items-center gap-3 mb-4">
        <p className={ui.eyebrow}>FUTURE ACCELERATOR</p>
        <DemoBadge mode={aiMode} />
      </div>
      <h1 className="text-4xl md:text-5xl font-black leading-tight mb-2">Welcome to your Future Accelerator</h1>
      <p className="text-base md:text-lg text-gray-400 mb-6">What&apos;s your idea? Spot the problem only you can solve. Let&apos;s get started.</p>
      <div className="mb-6">
        <IdeaComposer />
        <p className="mt-2 px-1 text-xs text-gray-500">Already have an idea? Describe it and our AI advisor will chat it through with you. No idea yet? Start with your 5 U&apos;s below.</p>
      </div>

      <div className="rounded-xl border border-gray-800 bg-[#111] p-5 md:p-6 mb-6">
        <p className="font-bold text-white mb-1">What you walk out with</p>
        <p className="text-sm text-gray-400 mb-5">Your top 5 business ideas + your top 5 job titles that AI can&apos;t easily replace, built from YOUR life.</p>
        <div className="flex flex-wrap items-center gap-3">
          {resume ? (
            <>
              <button className={ui.btn} onClick={onContinue}>CONTINUE WHERE I LEFT OFF</button>
              <button className={ui.btnGhost} onClick={onStart}>Start again</button>
            </>
          ) : (
            <button className={ui.btn} onClick={onStart}>START WITH MY 5 U&apos;S</button>
          )}
        </div>
      </div>

      <section className="rounded-xl border border-gray-800 bg-[#111] overflow-hidden" aria-label="Setup checklist">
        <div className="px-5 md:px-6 pt-5 pb-4 border-b border-gray-800">
          <div className="flex items-center justify-between gap-3 mb-3">
            <p className="whitespace-nowrap font-bold text-white">Your checklist</p>
            <p className="whitespace-nowrap text-xs md:text-sm text-gray-400">{doneCount} out of {all.length} steps completed</p>
          </div>
          <div className="h-1.5 rounded-full bg-gray-800" role="progressbar" aria-valuemin={0} aria-valuemax={all.length} aria-valuenow={doneCount}>
            <div className="h-1.5 rounded-full bg-[#D4A017] transition-all" style={{ width: `${Math.max(4, (doneCount / all.length) * 100)}%` }} />
          </div>
        </div>

        {LANDING_GROUPS.map((g, gi) => {
          const items = g.ids.map((id) => byId.get(id)).filter((x): x is RoadItem => !!x)
          const isOpen = open.includes(gi)
          const groupDone = items.every((x) => x.status === 'done')
          return (
            <div key={g.title} className="border-b border-gray-800 last:border-b-0">
              <button type="button" onClick={() => toggle(gi)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-3 px-5 md:px-6 py-4 text-left hover:bg-white/[0.02]">
                <span className={`text-lg font-black ${groupDone ? 'text-gray-400' : 'text-white'}`}>{g.title}</span>
                <ChevronDown className={`h-5 w-5 shrink-0 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
              </button>
              {isOpen && (
                <ul className="px-5 md:px-6 pb-5 grid gap-2">
                  {items.map((x) => {
                    const done = x.status === 'done'
                    const locked = x.status === 'locked'
                    const isNext = x.id === nextId
                    const mark = done ? (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#D4A017] text-black"><Check className="h-3.5 w-3.5" aria-hidden /></span>
                    ) : (
                      <span className={`h-6 w-6 shrink-0 rounded-full border-2 border-dashed ${isNext ? 'border-[#D4A017]' : 'border-gray-700'}`} aria-hidden />
                    )
                    if (isNext)
                      return (
                        <li key={x.id} className="rounded-lg border border-gray-700 bg-black/40 p-4">
                          <div className="flex items-start gap-3">
                            {mark}
                            <div className="min-w-0">
                              <p className="font-bold text-white">{plainLabel(x.label)}</p>
                              {x.sub && <p className="text-sm text-gray-400 mb-3">{x.sub}</p>}
                              <button className={ui.btnSm} onClick={() => begin(x)}>{doneCount === 0 ? 'START' : 'CONTINUE'}</button>
                            </div>
                          </div>
                        </li>
                      )
                    return (
                      <li key={x.id}>
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => x.onClick?.()}
                          className="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left enabled:hover:text-[#D4A017] disabled:cursor-not-allowed"
                        >
                          {mark}
                          <span className={done ? 'text-gray-500 line-through' : locked ? 'text-gray-500' : 'text-gray-200'}>{plainLabel(x.label)}</span>
                          {locked && <Lock className="ml-auto h-3.5 w-3.5 text-gray-600" aria-label="Locked" />}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )
        })}
      </section>

      <p className="mt-6 text-sm text-gray-500">AI knows the internet. It does not know your life. The problem you survived is the problem you can solve better than anyone.</p>
      {onExit && (
        <button onClick={onExit} className="mt-6 text-sm text-gray-500 hover:text-[#D4A017]">Skip and explore the website →</button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- the 5 U's: one question at a time, 3 answers each

/** "e.g. gaming, cooking for family, anime" → one example per answer box */
const examplesOf = (example: string) => example.replace(/^e\.g\.\s*/i, '').split(',').map((x) => x.trim()).filter(Boolean)

function FiveUScreen({ draft, setDraft, step, setStep, onDone }: {
  draft: Draft; setDraft: (fn: (d: Draft) => Draft) => void; step: number; setStep: (n: number) => void; onDone: () => void
}) {
  const q = FIVE_U[step]
  const answers = draft.fiveU[q.key]
  const done = answeredCount(answers)
  const ready = done >= MIN_ANSWERS
  const last = step === FIVE_U.length - 1
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  useEffect(() => boxes.current[0]?.focus(), [step])
  const next = () => {
    if (!ready) return boxes.current[answers.findIndex((a) => !a.trim())]?.focus() // show where an answer is still missing
    if (last) onDone()
    else setStep(step + 1)
  }
  /** Enter moves to the next answer box; from the last box it goes on to the next question. */
  const onEnter = (i: number) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.shiftKey) return // never interrupt typing with an input method (e.g. Vietnamese)
    e.preventDefault()
    if (i < 2) boxes.current[i + 1]?.focus()
    else next()
  }

  return (
    <div>
      <div className="mb-8 flex items-center gap-2" aria-hidden>
        {FIVE_U.map((x, i) => <span key={x.key} className={`h-1 flex-1 rounded ${i <= step ? 'bg-[#D4A017]' : 'bg-gray-800'}`} />)}
      </div>
      <p className="text-sm text-gray-500 mb-2">Question {step + 1} of {FIVE_U.length}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          next()
        }}
      >
        <p className={`${ui.eyebrow} mb-3`}>{q.u} {q.icon} · U {q.name}</p>
        <h2 className={`${ui.h2} mb-3`}>{q.question}</h2>
        <p className="text-gray-300 leading-relaxed mb-3">{q.hint}</p>
        <p className="mb-6 rounded border border-gray-800 bg-[#111] px-4 py-3 text-sm text-gray-400">
          <span className="font-bold text-[#D4A017]">Example: </span>{q.example.replace(/^e\.g\.\s*/i, '')}
          {q.tip && <span className="mt-2 block text-gray-300"><span className="font-bold text-[#D4A017]">Tip: </span>{q.tip}</span>}
          {q.optional && <span className="mt-1 block text-xs text-gray-500">Optional. Write only what you&apos;re comfortable sharing.</span>}
        </p>
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <span className="w-6 shrink-0 text-right text-sm font-bold text-[#D4A017]">{i + 1}.</span>
              <input
                ref={(el) => { boxes.current[i] = el }}
                onKeyDown={onEnter(i)}
                enterKeyHint={i < 2 ? 'next' : last ? 'done' : 'next'}
                className={ui.input}
                maxLength={150}
                value={answers[i]}
                aria-label={`${q.question} answer ${i + 1}`}
                placeholder={examplesOf(q.example)[i] ? `e.g. ${examplesOf(q.example)[i]}` : ''}
                onChange={(e) => {
                  const v = e.target.value
                  setDraft((d) => {
                    const list = [...d.fiveU[q.key]]
                    list[i] = v
                    return { ...d, fiveU: { ...d.fiveU, [q.key]: list } }
                  })
                }}
              />
            </div>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-gray-500">{ready ? `${done} of 3 answered` : `Write at least ${MIN_ANSWERS} answers to continue (${done} of 3).`}</p>
          <button type="submit" className={ui.btn} disabled={!ready}>{last ? "SUBMIT MY 5 U'S" : 'NEXT QUESTION →'}</button>
        </div>
      </form>
    </div>
  )
}

// ---------------------------------------------------------------- Step 1 · CHECK

function CheckScreen({ answers, error, onEdit, onConfirm }: { answers: FiveUAnswers; error: Err; onEdit: (i: number) => void; onConfirm: () => void }) {
  return (
    <div>
      <p className={`${ui.eyebrowSm} mb-2`}>STEP 1 · CHECK</p>
      <h2 className={`${ui.h2} mb-2`}>Here are your 5 U&apos;s</h2>
      <p className="text-gray-400 mb-6">Read them back. If any word is unclear or missing, fix it now. We&apos;ll remember them for the whole journey.</p>
      <div className={`${ui.card} divide-y divide-gray-800`}>
        {FIVE_U.map((q, i) => (
          <div key={q.key} className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className={`${ui.eyebrowSm} mb-1`}>{q.u} {q.icon} · U {q.name}</p>
              <ol className="list-decimal pl-5 text-sm text-gray-200">
                {answers[q.key].filter((a) => a.trim()).map((a, n) => <li key={n}>{a}</li>)}
              </ol>
            </div>
            <button onClick={() => onEdit(i)} className="text-sm text-gray-400 underline underline-offset-2 hover:text-[#D4A017]">Edit</button>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button className={ui.btn} onClick={onConfirm}>LOOKS RIGHT · CONTINUE</button>
      </div>
      {error && <div className="mt-4"><ErrorNote error={error.msg} onRetry={error.retry} /></div>}
    </div>
  )
}

// ---------------------------------------------------------------- Step 2 · VALUE UNLOCK (one question at a time)

function UnlockScreen({ s, index, setIndex, error, onDone }: { s: FASession; index: number; setIndex: (n: number) => void; error: Err; onDone: (answers: string[]) => void }) {
  const [answers, setAnswers] = useState<string[]>(() => s.uaQuestions.map((_, i) => s.uaAnswers[i] ?? ''))
  const i = Math.min(index, s.uaQuestions.length - 1)
  const last = i === s.uaQuestions.length - 1
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => box.current?.focus(), [i])
  const ok = answers[i].trim().length >= 2
  const next = (list = answers) => (last ? onDone(list) : setIndex(i + 1))
  return (
    <div>
      <div className="mb-8 flex items-center gap-2" aria-hidden>
        {s.uaQuestions.map((_, n) => <span key={n} className={`h-1 flex-1 rounded ${n <= i ? 'bg-[#D4A017]' : 'bg-gray-800'}`} />)}
      </div>
      <p className={`${ui.eyebrowSm} mb-2`}>STEP 2 · VALUE UNLOCK · 👁️ EYES &amp; 👟 FEET</p>
      <p className="text-sm text-gray-500 mb-2">Question {i + 1} of {s.uaQuestions.length}</p>
      <form onSubmit={(e) => { e.preventDefault(); if (ok) next() }}>
        <h2 className={`${ui.h2} mb-6`}>{s.uaQuestions[i]}</h2>
        <textarea
          ref={box}
          rows={3}
          maxLength={600}
          className={`${ui.input} resize-y`}
          value={answers[i]}
          onChange={(e) => {
            const v = e.target.value
            setAnswers((a) => a.map((x, n) => (n === i ? v : x)))
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (ok) next()
            }
          }}
          placeholder="Your answer, in a few words"
        />
        <div className="mt-6 flex flex-wrap items-center justify-end gap-4">
          <button type="submit" className={ui.btn} disabled={!ok}>{last ? 'SHOW MY UNFAIR ADVANTAGE' : 'NEXT QUESTION →'}</button>
        </div>
        {error && <div className="mt-4"><ErrorNote error={error.msg} onRetry={error.retry} /></div>}
      </form>
    </div>
  )
}

// ---------------------------------------------------------------- working

function Working({ label }: { label: string }) {
  return (
    <div className="py-16" role="status" aria-live="polite">
      <Loader2 className="mb-6 h-8 w-8 animate-spin text-[#D4A017]" aria-hidden />
      <h2 className={`${ui.h2} mb-3`}>{label}…</h2>
      <p className="text-sm text-gray-500">Usually under a minute. Your answers are saved.</p>
    </div>
  )
}

// ---------------------------------------------------------------- unfair advantage (pop-up after Step 2) + Step 3 city and state

function AdvantageStep({ s, location, popup, onClose, error, onEdit, onNext }: {
  s: FASession; location: Loc; popup: boolean; onClose: () => void; error: Err; onEdit: () => void; onNext: (l: Loc) => void
}) {
  const [city, setCity] = useState(location.city || s.location?.city || '')
  const [state, setState] = useState(location.state || s.location?.state || '')
  // The playbook asks for city and state only; a country guessed from the time zone would be wrong for many
  // visitors, so the country is only set when the device's own location provides it.
  const [country, setCountry] = useState('')
  const [locating, setLocating] = useState(false)
  const [locateMsg, setLocateMsg] = useState<string | null>(null)
  const canLocate = typeof navigator !== 'undefined' && 'geolocation' in navigator
  /** Asks the browser for permission, then fills city and state from the device's location. */
  const useMyLocation = () => {
    setLocateMsg(null)
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const place = await api<Loc>('/api/fa/locate', { json: { lat: pos.coords.latitude, lon: pos.coords.longitude } })
          setCity(place.city)
          setState(place.state)
          setCountry(place.country)
          trackEvent('location_detected')
        } catch (e) {
          setLocateMsg((e as Error).message)
        } finally {
          setLocating(false)
        }
      },
      (err) => {
        setLocating(false)
        setLocateMsg(
          err.code === err.PERMISSION_DENIED
            ? 'Location access was not allowed. You can type your city and state instead, or allow location in your browser settings.'
            : "We couldn't get your location. Please type your city and state.",
        )
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
    )
  }
  const ready = city.trim().length > 1 || state.trim().length > 1
  const ua = s.unfairAdvantage!
  const statement = (
    <>
      <p className={`${ui.eyebrow} mb-4`}>✨ MY UNFAIR ADVANTAGE</p>
      <div className="rounded-lg border-2 border-[#D4A017] p-5 md:p-6 mb-4" style={{ backgroundColor: 'rgba(212,160,23,0.08)' }}>
        <p className="text-xl md:text-2xl font-black leading-snug text-white">{ua.statement}</p>
      </div>
      {ua.explanation && (
        <>
          <p className={`${ui.eyebrow} mb-2`}>WHY THIS IS YOUR ADVANTAGE</p>
          <p className="text-gray-300 mb-3">{ua.explanation}</p>
        </>
      )}
      <p className="text-sm font-bold text-white mb-4">✍️ Write this in your &quot;My unfair advantage&quot; box.</p>
    </>
  )
  return (
    <div className="grid gap-6">
      <div className={`${ui.card} p-6 md:p-8`}>
        {statement}
        <button onClick={onEdit} className="text-sm text-gray-400 underline underline-offset-2 hover:text-[#D4A017]">Not quite you? Edit my 5 U&apos;s</button>
      </div>
      <form
        className={`${ui.card} p-6 md:p-8`}
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) onNext({ city: city.trim(), state: state.trim(), country })
        }}
      >
        <p className={`${ui.eyebrowSm} mb-2`}>STEP 3 · WHAT THE WORLD NEEDS</p>
        <p className="font-bold text-white mb-4">Which city and state are you in?</p>
        {canLocate && (
          <div className="mb-4">
            <button type="button" className={ui.btnGhost} onClick={useMyLocation} disabled={locating} aria-describedby="fa-locate-help">
              {locating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <LocateFixed className="mr-2 h-4 w-4" aria-hidden />}
              {locating ? 'FINDING YOUR CITY…' : 'USE MY LOCATION'}
            </button>
            <p id="fa-locate-help" className="mt-2 text-xs text-gray-500">Your browser will ask first. We only use it to fill in your city and state, and don&apos;t store it.</p>
            {locateMsg && <p role="status" className="mt-2 text-sm text-amber-400">{locateMsg}</p>}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 mb-4">
          <div>
            <label className={ui.label} htmlFor="fa-city">CITY</label>
            <input id="fa-city" className={ui.input} value={city} onChange={(e) => { setCity(e.target.value); setCountry('') }} autoComplete="address-level2" placeholder="e.g. Fort Lauderdale" />
          </div>
          <div>
            <label className={ui.label} htmlFor="fa-state">STATE</label>
            <input id="fa-state" className={ui.input} value={state} onChange={(e) => { setState(e.target.value); setCountry('') }} autoComplete="address-level1" placeholder="e.g. Florida" />
          </div>
        </div>
        <button type="submit" className={ui.btn} disabled={!ready}>
          <MapPin className="mr-2 h-4 w-4" aria-hidden /> FIND PROBLEMS I CAN SOLVE
        </button>
        {error && <div className="mt-4"><ErrorNote error={error.msg} onRetry={error.retry} /></div>}
      </form>
      {popup && (
        <Modal label="Your unfair advantage" onClose={onClose}>
          {statement}
          <button className={ui.btn} onClick={onClose}>DONE</button>
        </Modal>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Station 3 · MARKET GAP THAT YOU CAN SOLVE

function GapsScreen({ s, error, onNext, onRefresh }: { s: FASession; error: Err; onNext: (selected: string[], own: { problem: string; who: string }[]) => void; onRefresh: () => void }) {
  const ai = s.gaps.filter((g) => !g.id.startsWith('own_'))
  const [picked, setPicked] = useState<string[]>(() => s.selectedGaps.filter((id) => ai.some((g) => g.id === id)))
  const [own, setOwn] = useState<{ problem: string; who: string }[]>(() =>
    s.gaps.filter((g) => g.id.startsWith('own_') && s.selectedGaps.includes(g.id)).map((g) => ({ problem: g.problem, who: g.who })),
  )
  const ownFilled = own.filter((o) => o.problem.trim().length >= 5)
  const total = picked.length + ownFilled.length
  const rows = [...(picked.map((id) => ai.find((g) => g.id === id)).filter(Boolean) as { problem: string; who: string }[]), ...ownFilled]
  const ownCount = ownFilled.length
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length + ownCount >= 3 ? p : [...p, id]))
  return (
    <div className="grid gap-8">
      <StationThreeHeader />
      <div>
        <p className="mb-3 text-gray-300">Here are {ai.length} real, everyday problems people near you face and would <strong className="text-white">pay</strong> to fix. Pick your top 3.</p>
        {ai.length < 5 && (
          <p role="status" className="mb-3 rounded border border-amber-700 bg-amber-950/40 px-4 py-3 text-sm text-amber-200">
            Only {ai.length} problem{ai.length === 1 ? '' : 's'} here. Press the button below to get 5 new ones based on your unfair advantage, then pick your top 3.
          </p>
        )}
        <div className="mb-4">
          <button type="button" className={ai.length < 5 ? ui.btnOutlineSm : ui.btnGhost} onClick={onRefresh}>
            <RotateCcw className="mr-2 h-4 w-4" aria-hidden /> FIND 5 NEW PROBLEMS
          </button>
        </div>
        <div className="grid gap-3">
          {ai.map((g, i) => {
            const on = picked.includes(g.id)
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => toggle(g.id)}
                aria-pressed={on}
                className={`${ui.card} flex gap-4 p-4 text-left transition-colors ${on ? 'border-[#5DB82A]' : 'hover:border-gray-600'}`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-black" style={on ? { backgroundColor: PB.founder, color: '#fff' } : { border: '2px solid #4b5563', color: '#9ca3af' }}>{i + 1}</span>
                <span className="min-w-0">
                  <span className="block font-bold text-white">{g.problem}</span>
                  <span className="block text-sm text-gray-400"><span className="text-gray-500">Who has it:</span> {g.who}</span>
                  <span className="block text-sm text-gray-400"><span className="text-gray-500">{g.uLinks[0] ?? 'Your U'}:</span> {g.why}</span>
                  {g.willingnessToPay && <span className="block text-sm text-gray-400"><span className="text-gray-500">Why they&apos;d pay:</span> {g.willingnessToPay}</span>}
                </span>
              </button>
            )
          })}
        </div>
        <div className="mt-4">
          {own.map((o, i) => (
            <div key={i} className="mb-2 grid gap-2 md:grid-cols-[1fr_260px_auto]">
              <input className={ui.input} value={o.problem} maxLength={300} placeholder="The problem (in one line)" aria-label="The problem" onChange={(e) => setOwn(own.map((x, n) => (n === i ? { ...x, problem: e.target.value } : x)))} />
              <input className={ui.input} value={o.who} maxLength={200} placeholder="Who has the problem" aria-label="Who has the problem" onChange={(e) => setOwn(own.map((x, n) => (n === i ? { ...x, who: e.target.value } : x)))} />
              <button className={ui.btnGhost} onClick={() => setOwn(own.filter((_, n) => n !== i))}>Remove</button>
            </div>
          ))}
          {picked.length + own.length < 3 && (
            <button className="text-sm text-gray-400 underline underline-offset-2 hover:text-[#D4A017]" onClick={() => setOwn([...own, { problem: '', who: '' }])}>
              + Not feeling it? Write my own
            </button>
          )}
        </div>
      </div>
      <GapsTable rows={rows} />
      <p className="text-sm font-bold text-white">✍️ Write your top 3 pain points and who has them in your workbook.</p>
      <div className="flex flex-wrap items-center gap-4">
        <button className={ui.btn} disabled={total !== 3} onClick={() => onNext(picked, ownFilled)}>GENERATE MY 10 IDEAS + 10 JOBS →</button>
        <span className="text-xs text-gray-500">{total} of 3 picked</span>
      </div>
      {error && <ErrorNote error={error.msg} onRetry={error.retry} />}
    </div>
  )
}

// ---------------------------------------------------------------- Station 4 · DUAL-PATH GENERATOR + Step 5 · IMPROVE

function StationFourHeader() {
  return (
    <div>
      <h2 className="text-2xl md:text-4xl font-normal text-white">STATION 4: <span className="font-bold" style={{ color: PB.title }}>DUAL-PATH GENERATOR</span></h2>
      <div className="mt-2 h-px w-full max-w-3xl" style={{ backgroundColor: PB.title }} />
      <p className="mt-3 text-sm text-gray-400">Two career paths. AI gives you 10 business ideas + 10 job titles, AI-proof first.</p>
    </div>
  )
}

/** Test idea: open the War Room with this idea (and the saved pitch when it is the visitor's #1 idea). */
const testIdeaHref = (s: FASession) => (i: Idea) => warRoomUrl(s.topIdeas[0] === i.id ? s.pitchRef : undefined, i.idea, 'test_idea')

function PathsScreen({ s, aiMode, setSession, onValidate, onPortfolio, onPlan, onWinners }: {
  s: FASession; aiMode: 'live' | 'demo'; setSession: (s: FASession) => void
  onValidate: (i: Idea) => void; onPortfolio: (j: Job) => void; onPlan: (j: Job) => void; onWinners: () => void
}) {
  const fresh = s.refinements.map((r) => r.newIdeaId).filter(Boolean) as string[]
  return (
    <div className="grid gap-12">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <StationFourHeader />
        <DemoBadge mode={aiMode} />
      </div>
      <FounderTable ideas={s.ideas} title={`FOUNDER PATH · ${s.ideas.length} BUSINESS IDEAS`} note="Low risk at the top. Validate any idea to get its report PDF, or Test idea to pitch it in the War Room." onValidate={onValidate} testHref={testIdeaHref(s)} highlight={fresh} />
      <HiredTable jobs={s.jobs} title={`HIRED PATH · ${s.jobs.length} JOB TITLES`} note={`${s.limitations?.[0] ? `${s.limitations[0]} ` : ''}Low risk at the top. Click Generate portfolio on any job title to get your portfolio PDF.`} onPortfolio={onPortfolio} onPlan={onPlan} />
      <ImprovePanel s={s} setSession={setSession} />
      <div className={`${ui.card} p-6 flex flex-wrap items-center justify-between gap-4`}>
        <p className="text-white font-bold">Happy with the list?</p>
        <button className={ui.btn} onClick={onWinners}>I&apos;M HAPPY · PICK MY WINNERS →</button>
      </div>
    </div>
  )
}

function ImprovePanel({ s, setSession }: { s: FASession; setSession: (s: FASession) => void }) {
  const [action, setAction] = useState<'combine' | 'zero-budget' | 'skeptic'>('combine')
  const [a, setA] = useState(s.ideas[0]?.id ?? '')
  const [b, setB] = useState(s.ideas[1]?.id ?? '')
  const [target, setTarget] = useState(`idea:${s.ideas[0]?.id ?? ''}`)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const last = s.refinements.at(-1)

  async function run() {
    setBusy(true)
    setError(null)
    try {
      const [kind, id] = target.split(':')
      const body =
        action === 'combine' ? { action, ideaIds: [a, b] }
        : action === 'zero-budget' ? { action, ideaIds: [a] }
        : kind === 'job' ? { action, ideaIds: [], jobId: id } : { action, ideaIds: [id] }
      const r = await api<AIRes>('/api/fa/ai', { json: { task: 'improve', ...body } })
      setSession(r.session)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const options: ['combine' | 'zero-budget' | 'skeptic', string, string][] = [
    ['combine', 'Combine', "Mix one idea with another idea's customers"],
    ['zero-budget', 'Zero budget', 'Rewrite one idea so you can test it this weekend with $0'],
    ['skeptic', 'Skeptic', 'A tough investor and a tough hiring manager give 3 harsh criticisms'],
  ]
  const select = 'rounded border border-gray-700 bg-black px-3 py-2 text-sm text-white focus:border-[#D4A017] focus:outline-none max-w-full'
  return (
    <section id="fa-improve" className={`${ui.card} p-6 md:p-8 scroll-mt-6`}>
      <p className={`${ui.eyebrowSm} mb-2`}>STEP 5 · IMPROVE</p>
      <h3 className={`${ui.h3} mb-4`}>Happy with the list, or want to try one of these?</h3>
      <div className="grid gap-2 md:grid-cols-3 mb-5">
        {options.map(([k, t, d]) => (
          <button key={k} type="button" aria-pressed={action === k} onClick={() => setAction(k)} className={`rounded-lg border p-4 text-left ${action === k ? 'border-[#D4A017] bg-[#D4A017]/10' : 'border-gray-800 hover:border-gray-600'}`}>
            <span className="block font-bold text-white">{t}</span>
            <span className="block text-sm text-gray-400">{d}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {action !== 'skeptic' && (
          <select className={select} value={a} onChange={(e) => setA(e.target.value)} aria-label="Idea">
            {s.ideas.map((i, n) => <option key={i.id} value={i.id}>{n + 1}. {i.idea}</option>)}
          </select>
        )}
        {action === 'combine' && (
          <>
            <span className="text-sm text-gray-400">with the customers of</span>
            <select className={select} value={b} onChange={(e) => setB(e.target.value)} aria-label="Second idea">
              {s.ideas.filter((i) => i.id !== a).map((i) => <option key={i.id} value={i.id}>{s.ideas.indexOf(i) + 1}. {i.idea}</option>)}
            </select>
          </>
        )}
        {action === 'skeptic' && (
          <select className={select} value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Idea or job to criticise">
            <optgroup label="Business ideas">{s.ideas.map((i, n) => <option key={i.id} value={`idea:${i.id}`}>{n + 1}. {i.idea}</option>)}</optgroup>
            <optgroup label="Job titles">{s.jobs.map((j, n) => <option key={j.id} value={`job:${j.id}`}>{n + 1}. {j.title}</option>)}</optgroup>
          </select>
        )}
        <button className={ui.btnSm} disabled={busy || (action === 'combine' && (!b || a === b))} onClick={run}>{busy ? 'WORKING…' : 'TRY IT'}</button>
      </div>
      {error && <div className="mt-4"><ErrorNote error={error} /></div>}
      {last && (
        <div className="mt-6 rounded-lg border border-gray-800 bg-black p-4">
          <p className={`${ui.eyebrowSm} mb-2`}>LATEST: {last.summary.toUpperCase()}</p>
          {last.newIdeaId && <p className="text-sm text-gray-300">Added to your Founder Path table (highlighted in green).</p>}
          {last.challenges?.map((c, i) => (
            <div key={i} className="mt-3 border-l-2 border-[#FF6B35] pl-3">
              <p className="font-bold text-white">{i + 1}. {c.challenge}</p>
              <p className="text-sm text-gray-400">How to answer: {c.response}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- Step 6 · PICK MY WINNERS

function WinnersScreen({ s, error, onDone }: { s: FASession; error: Err; onDone: (ideaIds: string[], jobIds: string[]) => void }) {
  // One idea and one job go to the final stage; tapping another row switches the pick.
  const first = (mapped: string | undefined, top: string[]) => (mapped ? [mapped] : top.slice(0, 1))
  const [ideas, setIdeas] = useState<string[]>(() => first(s.mapIdeaId, s.topIdeas))
  const [jobs, setJobs] = useState<string[]>(() => first(s.mapJobId, s.topJobs))
  const pick = (set: React.Dispatch<React.SetStateAction<string[]>>) => (id: string) => set((list) => (list[0] === id ? [] : [id]))
  return (
    <div className="grid gap-10">
      <div>
        <p className={`${ui.eyebrowSm} mb-2`}>STEP 6 · PICK MY WINNERS</p>
        <h2 className={`${ui.h2} mb-2`}>Pick 1 idea and 1 job for your final stage</h2>
        <p className="text-gray-300">Choose the one business idea and the one job title that excite you most, not just the lowest risk. They go on your Career Accelerator Map.</p>
      </div>
      <FounderTable ideas={s.ideas} title="FOUNDER PATH · PICK MY 1 IDEA" note={ideas.length ? '1 idea picked' : 'Pick 1 idea'} select={{ picked: ideas, toggle: pick(setIdeas), max: 1 }} />
      <HiredTable jobs={s.jobs} title="HIRED PATH · PICK MY 1 JOB" note={jobs.length ? '1 job picked' : 'Pick 1 job'} select={{ picked: jobs, toggle: pick(setJobs), max: 1 }} />
      <div className="flex flex-wrap items-center gap-4">
        <button className={ui.btn} disabled={!ideas.length || !jobs.length} onClick={() => onDone(ideas, jobs)}>SHOW MY FINAL TABLE →</button>
        <span className="text-xs text-gray-500">Pick 1 idea and 1 job.</span>
      </div>
      {error && <ErrorNote error={error.msg} onRetry={error.retry} />}
    </div>
  )
}

// ---------------------------------------------------------------- FINAL TABLE · CAREER ACCELERATOR MAP · WHAT'S NEXT

function MapScreen({ s, user, aiMode, mode, setSession, onValidate, onPortfolio, onPlan, onExit }: {
  s: FASession; user: PublicUser | null; aiMode: 'live' | 'demo'; mode: 'page' | 'overlay'; setSession: (s: FASession) => void
  onValidate: (i: Idea) => void; onPortfolio: (j: Job) => void; onPlan: (j: Job) => void; onExit?: () => void
}) {
  const [download, setDownload] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const idea1 = s.ideas.find((i) => i.id === (s.mapIdeaId ?? s.topIdeas[0]))
  const job1 = s.jobs.find((j) => j.id === (s.mapJobId ?? s.topJobs[0]))

  async function downloadNow(name?: string) {
    setNote('Preparing your PDF…')
    try {
      await downloadMapPdf(s, { fullName: name ?? user?.profile.fullName, institution: user?.profile.institution })
      trackEvent('pdf_downloaded', { kind: 'career_map' })
      setNote(null)
    } catch (e) {
      setNote((e as Error).message)
    }
  }

  return (
    <div className="grid gap-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={`${ui.eyebrowSm} mb-2`}>MY FINAL TABLE</p>
          <h2 className={ui.h2}>✍️ Copy these into your Founder Path and Hired Path tables.</h2>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <DemoBadge mode={aiMode} />
          <button
            className={ui.btn}
            onClick={() => {
              trackEvent('pdf_download_clicked', { kind: 'career_map' })
              if (user || s.leadEmail) downloadNow()
              else setDownload(true)
            }}
          >
            <Download className="mr-2 h-4 w-4" aria-hidden /> DOWNLOAD MY MAP (PDF)
          </button>
        </div>
      </div>
      {note && <p className="-mt-8 text-sm text-gray-300" aria-live="polite">{note}</p>}

      <GapsTable rows={gapRows(s)} />
      <FounderTable ideas={ideasOf(s)} title="FOUNDER PATH · MY TOP BUSINESS IDEAS" onValidate={onValidate} testHref={testIdeaHref(s)} />
      <HiredTable jobs={jobsOf(s)} title="HIRED PATH · MY TOP JOB TITLES" onPortfolio={onPortfolio} onPlan={onPlan} />
      <CareerMapView s={s} name={user?.profile.fullName} idea={idea1} job={job1} />
      <WhatsNext
        warRoomHref={warRoomUrl(s.pitchRef, idea1?.idea ?? '')}
        bookingHref={BOOKING_URL}
        onWarRoom={() => trackEvent('war_room_clicked', { from: 'map' })}
        onBook={() => trackEvent('booking_clicked', { from: 'map' })}
      />

      {mode === 'overlay' && onExit && (
        <button onClick={onExit} className="w-fit text-sm text-gray-500 hover:text-[#D4A017]">Continue to the HumanFirst website →</button>
      )}

      {download && (
        <DownloadModal
          onClose={() => setDownload(false)}
          onDone={async (email, name, emailed) => {
            setDownload(false)
            setSession({ ...s, leadEmail: email })
            await downloadNow(name)
            setNote(emailed ? `Downloaded. We've also emailed a copy to ${email}.` : 'Downloaded.')
          }}
        />
      )}
    </div>
  )
}

function DownloadModal({ onClose, onDone }: { onClose: () => void; onDone: (email: string, name: string, emailed: boolean) => void }) {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <Modal label="Download your Career Accelerator Map" onClose={onClose}>
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault()
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Please enter a valid email address.')
          setBusy(true)
          setError(null)
          try {
            const r = await api<{ emailed: boolean }>('/api/fa/lead', { json: { email: email.trim(), name: name.trim() || undefined } })
            onDone(email.trim(), name.trim(), r.emailed)
          } catch (err) {
            setError((err as Error).message)
            setBusy(false)
          }
        }}
      >
        <p className={`${ui.eyebrowSm} mb-2`}>DOWNLOAD</p>
        <h3 className="text-2xl md:text-3xl font-black mb-2">Where should we send your map?</h3>
        <p className="text-gray-300 mb-6">Enter your email to download your Career Accelerator Map as a PDF. We&apos;ll email you a copy too, so you don&apos;t lose it.</p>
        <div className="grid gap-4 mb-6">
          <div>
            <label className={ui.label} htmlFor="dl-email">EMAIL ADDRESS *</label>
            <input id="dl-email" type="email" className={ui.input} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" autoFocus />
          </div>
          <div>
            <label className={ui.label} htmlFor="dl-name">YOUR NAME (OPTIONAL, PRINTED ON THE MAP)</label>
            <input id="dl-name" className={ui.input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </div>
        </div>
        <ErrorNote error={error} />
        <button type="submit" className={`${ui.btn} mt-4`} disabled={busy}>{busy ? 'PREPARING…' : 'DOWNLOAD PDF'}</button>
        <p className="mt-4 text-xs text-gray-500">HumanFirst may follow up by email about its programs. You can ask us to delete your data at any time.</p>
      </form>
    </Modal>
  )
}
