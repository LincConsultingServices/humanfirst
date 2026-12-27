'use client'

import { Briefcase, Rocket } from 'lucide-react'
import type { CareerMap, FASession, Idea, Job, MarketGap } from '@/lib/fa/types'
import { trackEvent } from './client'

// Views that copy the Future Accelerator playbook pages (white paper, in the agent's blues):
// Station 3 market-gap table, the Founder and Hired path tables, the Career Accelerator Map
// and "What's next?". Ideas and jobs are always listed safest first (Low risk at the top).

export const PB = {
  dark: '#2B2F5B', // Station 3 / map labels
  title: '#4E5B8F', // "MARKET GAP THAT YOU CAN SOLVE"
  founder: '#4E5B8F',
  founderLight: '#E6EEF4',
  hired: '#2B2F5B',
  hiredLight: '#D7E3F2',
}

export function ideasOf(s: FASession): Idea[] {
  return s.topIdeas.map((id) => s.ideas.find((i) => i.id === id)).filter(Boolean) as Idea[]
}
export function jobsOf(s: FASession): Job[] {
  return s.topJobs.map((id) => s.jobs.find((j) => j.id === id)).filter(Boolean) as Job[]
}

const paper = 'rounded-lg bg-white text-fa-ink overflow-hidden shadow-[0_0_0_1px_#D7E3F2]'
const th = 'px-3 py-3 text-left text-xs font-bold text-white align-bottom border-r border-white/30 last:border-r-0'
const td = 'px-3 py-3 text-sm align-top border-t border-r border-fa-line last:border-r-0 leading-relaxed'

function PageTitle({ icon, children, color }: { icon?: React.ReactNode; children: React.ReactNode; color: string }) {
  return (
    <div className="mb-3">
      <h3 className="flex items-center gap-3 text-2xl md:text-3xl font-normal tracking-tight text-fa-ink">{icon}{children}</h3>
      <div className="mt-2 h-[3px] w-full" style={{ backgroundColor: color }} />
    </div>
  )
}

function Risk({ risk }: { risk: Idea['risk'] }) {
  const color = risk === 'Low' ? '#4E5B8F' : risk === 'High' ? '#A93A34' : '#5A6285'
  return <span className="text-xs font-bold" style={{ color }}>{risk === 'Neutral' ? 'Neutral' : `${risk} risk`}</span>
}

type Select = { picked: string[]; toggle: (id: string) => void; max: number }

function PickCell({ id, select }: { id: string; select: Select }) {
  const n = select.picked.indexOf(id)
  const on = n >= 0
  return (
    <td className={`${td} w-10 text-center`}>
      <button
        type="button"
        onClick={() => select.toggle(id)}
        aria-pressed={on}
        aria-label={on ? (select.max > 1 ? `Picked #${n + 1}, click to remove` : 'Picked, click to remove') : 'Pick'}
        disabled={select.max > 1 && !on && select.picked.length >= select.max}
        className={`mx-auto flex h-7 w-7 items-center justify-center rounded border-2 text-xs font-black disabled:opacity-30 ${on ? 'border-fa-ink bg-fa-ink text-white' : 'border-fa-accent text-transparent hover:border-fa-ink'}`}
      >
        {on ? (select.max > 1 ? n + 1 : '✓') : '✓'}
      </button>
    </td>
  )
}

// ---------------------------------------------------------------- Station 3

export function StationThreeHeader() {
  return (
    <div className="mb-6">
      <h2 className="text-2xl md:text-4xl font-normal text-fa-ink">STATION 3: OUT: <span className="font-bold" style={{ color: PB.title }}>MARKET GAP THAT YOU CAN SOLVE</span></h2>
      <div className="mt-2 h-px w-full max-w-3xl" style={{ backgroundColor: PB.title }} />
      <p className="mt-3 text-sm text-fa-muted">8 minutes | Find the real-world pain people will pay to remove, using your Unfair Advantage</p>
    </div>
  )
}

export function GapsTable({ rows }: { rows: { problem: string; who: string }[] }) {
  return (
    <div>
      <p className="mb-3 text-lg font-bold text-fa-ink">
        Choose your top 3 Market Gaps or Pain Points <span className="text-sm font-normal text-fa-muted">(Not feeling it? <em>You can write on your own too</em>):</span>
      </p>
      <div className={paper}>
        <table className="w-full border-collapse">
          <thead style={{ backgroundColor: PB.dark }}>
            <tr><th className={`${th} w-10`}>#</th><th className={th}>The problem</th><th className={`${th} w-[35%]`}>Who has the problem</th></tr>
          </thead>
          <tbody>
            {[0, 1, 2].map((i) => (
              <tr key={i}>
                <td className={`${td} font-bold`} style={{ color: PB.dark }}>{i + 1}</td>
                <td className={td}>{rows[i]?.problem ?? ''}</td>
                <td className={td}>{rows[i]?.who ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function gapRows(s: FASession): MarketGap[] {
  return s.selectedGaps.map((id) => s.gaps.find((g) => g.id === id)).filter(Boolean) as MarketGap[]
}

// ---------------------------------------------------------------- Founder / Hired tables

export function FounderTable({ ideas, title = 'FOUNDER PATH · MY TOP BUSINESS IDEA', note = 'Pick your top preference from the AI. Circle the risk level. Low risk at the top.', onValidate, testHref, select, highlight }: {
  ideas: Idea[]; title?: string; note?: string; onValidate?: (i: Idea) => void; testHref?: (i: Idea) => string; select?: Select; highlight?: string[]
}) {
  return (
    <section id="fa-founder" className="scroll-mt-6">
      <PageTitle icon={<Rocket className="h-7 w-7" aria-hidden />} color={PB.founder}>{title}</PageTitle>
      <p className="mb-4 text-sm font-bold text-fa-body">{note}</p>
      <div className={`${paper} overflow-x-auto`}>
        <table className="w-full min-w-[1000px] border-collapse">
          <thead style={{ backgroundColor: PB.founder }}>
            <tr>
              {select && <th className={th}>Pick</th>}
              <th className={`${th} w-10`}>#</th>
              <th className={th}>Idea</th>
              <th className={th}>Solution only I can build</th>
              <th className={th}>Target audience</th>
              <th className={th}>AI disruption risk</th>
              <th className={th}>Business keywords</th>
              <th className={th}>First step with $0 this week</th>
              {onValidate && <th className={th}><span className="sr-only">Validate</span></th>}
            </tr>
          </thead>
          <tbody>
            {ideas.map((i, n) => (
              <tr key={i.id} style={highlight?.includes(i.id) ? { backgroundColor: PB.founderLight } : undefined}>
                {select && <PickCell id={i.id} select={select} />}
                <td className={`${td} font-bold`} style={{ color: PB.dark }}>{n + 1}</td>
                <td className={`${td} min-w-[140px] font-bold`}>
                  {i.idea}
                  {i.origin && i.origin !== 'generated' && <span className="mt-1 block text-[10px] tracking-wider" style={{ color: PB.dark }}>{i.origin === 'combine' ? 'COMBINED' : '$0 VERSION'}</span>}
                </td>
                <td className={td}>{i.solution}</td>
                <td className={td}>{i.audience}</td>
                <td className={`${td} text-center`}><Risk risk={i.risk} /></td>
                <td className={`${td} text-fa-muted`}>{i.keywords.join(', ')}</td>
                <td className={td}>{i.firstStep}</td>
                {onValidate && (
                  <td className={`${td} whitespace-nowrap`}>
                    <div className="flex flex-col gap-2">
                      <button className="rounded px-3 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90" style={{ backgroundColor: PB.founder }} onClick={() => onValidate(i)}>
                        VALIDATE
                      </button>
                      {testHref && (
                        <a
                          href={testHref(i)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded border-2 px-3 py-[6px] text-center text-xs font-bold transition-colors hover:bg-fa-tint"
                          style={{ borderColor: PB.founder, color: PB.dark }}
                          aria-label={`Test ${i.idea} in the War Room (opens in a new tab)`}
                          onClick={() => trackEvent('test_idea_clicked', { idea: i.idea })}
                        >
                          TEST IDEA
                        </a>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function HiredTable({ jobs, title = 'HIRED PATH · MY TOP JOB TITLE', note = 'Pick your top preference from the AI. Circle the risk level. Low risk at the top.', onPortfolio, onPlan, select }: {
  jobs: Job[]; title?: string; note?: string; onPortfolio?: (j: Job) => void; onPlan?: (j: Job) => void; select?: Select
}) {
  return (
    <section id="fa-hired" className="scroll-mt-6">
      <PageTitle icon={<Briefcase className="h-7 w-7" aria-hidden />} color={PB.founder}>{title}</PageTitle>
      <p className="mb-4 text-sm font-bold text-fa-body">{note}</p>
      <div className={`${paper} overflow-x-auto`}>
        <table className="w-full min-w-[1000px] border-collapse">
          <thead style={{ backgroundColor: PB.hired }}>
            <tr>
              {select && <th className={th}>Pick</th>}
              <th className={`${th} w-10`}>#</th>
              <th className={th}>Job title</th>
              <th className={th}>Solution only I can build</th>
              <th className={th}>Target companies</th>
              <th className={th}>AI disruption risk</th>
              <th className={th}>Resume keywords</th>
              <th className={th}>First step to build my portfolio this week</th>
              {(onPortfolio || onPlan) && <th className={th}><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody>
            {jobs.map((j, n) => (
              <tr key={j.id}>
                {select && <PickCell id={j.id} select={select} />}
                <td className={`${td} font-bold`} style={{ color: PB.dark }}>{n + 1}</td>
                <td className={`${td} min-w-[140px] font-bold`}>
                  {j.title}
                  {j.emerging && <span className="mt-1 block text-[10px] tracking-wider" style={{ color: PB.dark }}>EMERGING</span>}
                </td>
                <td className={td}>{j.solution}</td>
                <td className={td}>{j.targetCompanies.join(', ')}</td>
                <td className={`${td} text-center`}><Risk risk={j.risk} /></td>
                <td className={`${td} text-fa-muted`}>{j.keywords.join(', ')}</td>
                <td className={td}>{j.portfolioStep}</td>
                {(onPortfolio || onPlan) && (
                  <td className={`${td} whitespace-nowrap`}>
                    <div className="grid gap-2">
                      {onPortfolio && (
                        <button className="rounded px-3 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90" style={{ backgroundColor: PB.hired }} onClick={() => onPortfolio(j)}>
                          GENERATE PORTFOLIO
                        </button>
                      )}
                      {onPlan && (
                        <button className="rounded border-2 px-3 py-1.5 text-xs font-bold transition-opacity hover:opacity-80" style={{ borderColor: PB.hired, color: PB.hired }} onClick={() => onPlan(j)}>
                          BUSINESS PLAN
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-fa-faint">Target companies are suggestions near your city, not verified vacancies.</p>
    </section>
  )
}

// ---------------------------------------------------------------- MY CAREER ACCELERATOR MAP (playbook page)

export function CareerMapView({ s, name, idea, job }: { s: FASession; name?: string; idea?: Idea; job?: Job }) {
  const m: CareerMap | undefined = s.map
  const pain = gapRows(s)[0]?.problem ?? idea?.problem
  const label = 'px-3 py-2 text-xs font-bold text-white align-top'
  const cell = 'px-3 py-2 text-sm align-top border border-fa-line'
  const row = (k: string, v?: string | string[]) => (
    <p className="border-t border-white/60 px-3 py-2 text-sm">
      <span className="font-bold">{k} </span>{Array.isArray(v) ? v.join(', ') : v}
    </p>
  )
  return (
    <section id="fa-career-map" className="scroll-mt-6">
      <div className={`${paper} p-4 md:p-8`}>
        <p className="text-center text-xs font-bold tracking-wider" style={{ color: PB.title }}>START WITH U</p>
        <h2 className="text-center text-2xl md:text-4xl font-black" style={{ color: PB.dark }}>MY CAREER ACCELERATOR MAP</h2>
        <p className="mb-5 text-center text-xs text-fa-faint">Print this page. Fill it. Stick it on your wall. Look at it every morning.</p>

        <table className="mb-4 w-full border-collapse">
          <tbody>
            <tr><th className={`${label} w-[28%]`} style={{ backgroundColor: PB.dark }}>My name</th><td className={cell}>{name || <span className="text-fa-muted">Sign in to add your name</span>}</td></tr>
            <tr><th className={label} style={{ backgroundColor: PB.dark }}>My unfair advantage is...</th><td className={cell}>{(s.unfairAdvantage?.statement ?? '').replace(/^my unfair advantage is\s*/i, '')}</td></tr>
            <tr><th className={label} style={{ backgroundColor: PB.dark }}>The pain only I can see</th><td className={cell}>{pain}</td></tr>
          </tbody>
        </table>

        <div className="mb-4 grid border border-fa-line md:grid-cols-2">
          <div style={{ backgroundColor: PB.founderLight }}>
            <p className="flex items-center justify-center gap-2 py-2 text-sm font-bold text-white" style={{ backgroundColor: PB.founder }}><Rocket className="h-4 w-4" aria-hidden /> FOUNDER PATH</p>
            {row('My #1 idea:', idea?.idea)}
            {row('Solution only I can build:', idea?.solution)}
            {row('Target audience:', idea?.audience)}
            {row('AI disruption risk:', idea?.risk)}
            {row('Business keywords:', idea?.keywords)}
            {row('First step with $0 this week:', idea?.firstStep)}
          </div>
          <div style={{ backgroundColor: PB.hiredLight }}>
            <p className="flex items-center justify-center gap-2 py-2 text-sm font-bold text-white" style={{ backgroundColor: PB.hired }}><Briefcase className="h-4 w-4" aria-hidden /> HIRED PATH</p>
            {row('My #1 job title:', job ? `${job.title}${job.emerging ? ' (Emerging)' : ''}` : '')}
            {row('Solution only I can build:', job?.solution)}
            {row('Target companies:', job?.targetCompanies)}
            {row('AI disruption risk:', job?.risk)}
            {row('Resume keywords:', job?.keywords)}
            {row('First step to build my portfolio this week:', job?.portfolioStep)}
          </div>
        </div>

        {m && (
          <div className="grid border border-fa-line md:grid-cols-2">
            <table className="w-full border-collapse">
              <thead><tr><th colSpan={3} className={`${label} text-left`} style={{ backgroundColor: PB.dark }}>My next 3 actions</th></tr></thead>
              <tbody>
                {([['This week', m.nextActions.thisWeek], ['In 14 days', m.nextActions.in14Days], ['In 30 days', m.nextActions.in30Days]] as const).map(([k, v]) => (
                  <tr key={k}>
                    <td className={`${cell} w-8 text-center`} style={{ color: PB.dark }}>☐</td>
                    <td className={`${cell} w-24 font-bold`} style={{ color: PB.dark }}>{k}</td>
                    <td className={cell}>{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="p-4 text-sm text-white leading-relaxed" style={{ backgroundColor: PB.dark }}>
              <p className="mb-2 text-center font-bold">MY PITCH:</p>
              <p>&quot;Because I have <strong>{m.pitch.advantage}</strong>...&quot;</p>
              <p>&quot;...I see a problem most people miss: <strong>{m.pitch.problem}</strong>.&quot;</p>
              <p>&quot;My solution is <strong>{m.pitch.solution}</strong>.</p>
              {m.pitch.onlyBecause && <p>Only I can build it because <strong>{m.pitch.onlyBecause.replace(/\.$/, '')}</strong>.&quot;</p>}
              {m.pitch.founderLine && <p className="mt-2">As an aspiring Founder, &quot;{m.pitch.founderLine}&quot;</p>}
              {m.pitch.ceoLine && <p className="mt-1">As an aspiring CEO &quot;{m.pitch.ceoLine}&quot;</p>}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- WHAT'S NEXT? (playbook page)

export function WhatsNext({ warRoomHref, bookingHref, onWarRoom, onBook }: { warRoomHref: string; bookingHref: string; onWarRoom?: () => void; onBook?: () => void }) {
  const cell = 'px-4 py-3 text-sm border-t border-r border-fa-line last:border-r-0'
  return (
    <section id="fa-whats-next" className="scroll-mt-6">
      <PageTitle color={PB.founder}>WHAT&apos;S NEXT?</PageTitle>
      <p className="mb-4 text-sm font-bold text-fa-body">Two ways to keep going with HumanFirst Leadership Institute, America.</p>
      <div className={paper}>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="w-1/2 px-4 py-3 text-left text-sm font-bold text-white" style={{ backgroundColor: PB.founder }}>Phase II - Founder Next · WAR ROOM</th>
              <th className="w-1/2 px-4 py-3 text-left text-sm font-bold text-white" style={{ backgroundColor: PB.hired }}>Phase III - CEO Next · BOARD ROOM</th>
            </tr>
          </thead>
          <tbody>
            <tr><td className={cell}>Pressure-test your idea</td><td className={cell}>Solve real business case studies</td></tr>
            <tr><td className={cell}>Live a year of entrepreneurship in one hour</td><td className={cell}>Use Six Sigma process tools</td></tr>
            <tr><td className={cell}>Leave with a 30-day plan to your first customer</td><td className={cell}>Get a skills scorecard and a 1-on-1 CEO interview</td></tr>
            <tr>
              <td className={cell}>
                <a href={warRoomHref} onClick={onWarRoom} className="inline-block rounded px-4 py-2 text-xs font-bold text-white hover:opacity-90" style={{ backgroundColor: PB.founder }}>ENTER THE WAR ROOM</a>
              </td>
              <td className={cell}>
                <a href={bookingHref} target="_blank" rel="noopener noreferrer" onClick={onBook} className="inline-block rounded px-4 py-2 text-xs font-bold text-white hover:opacity-90" style={{ backgroundColor: PB.hired }}>BOOK A CALL ABOUT THE BOARD ROOM</a>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  )
}
