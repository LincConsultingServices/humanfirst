'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { scoreVerdict } from '@/lib/fa/quick'
import { recClass, ui } from '@/lib/fa/ui'
import type { ValidationReport } from '@/lib/fa/types'

export const DISCLAIMER =
  'This score is an AI-assisted preliminary assessment, not proof of market demand or a guarantee of commercial success. Verified facts come from the listed sources; everything else is an estimate or assumption to test with real customers.'

function Section({ title, children, open: initial = false, print }: { title: string; children: React.ReactNode; open?: boolean; print?: boolean }) {
  const [open, setOpen] = useState(initial)
  if (print) {
    return (
      <div className="mb-5 break-inside-avoid">
        <h3 className="text-[11px] tracking-[0.18em] text-[#9a7410] font-bold mb-2">{title.toUpperCase()}</h3>
        <div className="text-sm text-gray-900 space-y-2">{children}</div>
      </div>
    )
  }
  return (
    <div className={ui.card}>
      <button className="flex w-full items-center justify-between gap-3 p-4 md:p-5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="font-black text-fa-ink">{title}</span>
        <ChevronDown className={`h-4 w-4 text-fa-faint transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="border-t border-fa-tint2 p-4 md:p-5 text-sm text-fa-body space-y-3 leading-relaxed">{children}</div>}
    </div>
  )
}

const List = ({ items, ordered }: { items: string[]; ordered?: boolean }) =>
  items.length ? (
    ordered ? <ol className="list-decimal pl-5 space-y-1">{items.map((t, i) => <li key={i}>{t}</li>)}</ol> : <ul className="list-disc pl-5 space-y-1">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
  ) : (
    <p className="text-fa-faint">None recorded.</p>
  )

const verdictClass = { GOOD: 'bg-fa-primary text-white', FAIR: 'border-2 border-fa-primary text-fa-primary', POOR: 'border-2 border-fa-danger text-fa-danger' }

export function ScoreSummary({ r, print }: { r: ValidationReport; print?: boolean }) {
  const verdict = scoreVerdict(r.total)
  return (
    <div className={print ? 'border border-gray-300 rounded-lg p-5 mb-5' : `${ui.card} p-6 md:p-8 border-fa-primary`}>
      <div className={`mb-5 rounded-lg px-4 py-3 ${print ? 'border-2 border-black' : verdictClass[verdict.label]}`}>
        <p className="text-2xl md:text-3xl font-black">{verdict.label === 'GOOD' ? 'Good idea' : verdict.label === 'FAIR' ? 'Fair idea' : 'Poor idea'}</p>
        <p className={`text-sm font-medium ${print || verdict.label === 'GOOD' ? '' : 'text-fa-body'}`}>{verdict.meaning}</p>
      </div>
      <div className="flex flex-wrap items-end gap-6 mb-4">
        <div>
          <div className={print ? 'text-[11px] tracking-[0.18em] text-gray-500' : 'text-xs tracking-[0.18em] text-fa-muted'}>BUSINESS IDEA SCORE</div>
          <div className={print ? 'text-5xl font-black' : 'text-6xl font-black text-fa-ink'}>{r.total}<span className={print ? 'text-xl text-gray-500' : 'text-2xl text-fa-faint'}>/100</span></div>
        </div>
        <span className={`inline-block rounded px-4 py-2 text-lg font-black ${print ? 'border-2 border-black' : recClass(r.recommendation)}`}>{r.recommendation}</span>
      </div>
      <p className={print ? 'text-sm text-gray-900 mb-3' : 'text-fa-body mb-3'}>{r.recommendationReason}</p>
      <p className={print ? 'text-[10px] text-gray-500' : 'text-xs text-fa-faint'}>Score guide: 70–100 good · 50–69 fair · below 50 poor. {DISCLAIMER}</p>
    </div>
  )
}

export function Scorecard({ r, print, columns }: { r: ValidationReport; print?: boolean; columns?: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className={print ? 'mb-5 break-inside-avoid' : `${ui.card} p-5 md:p-6`}>
      <div className={print ? 'text-[11px] tracking-[0.18em] text-[#9a7410] font-bold mb-3' : `${ui.eyebrowSm} mb-4`}>100-POINT SCORECARD</div>
      <div className={columns ? 'grid gap-x-8 gap-y-4 md:grid-cols-2' : 'space-y-3'}>
        {r.scorecard.map((d) => (
          <div key={d.key}>
            <button className="w-full text-left" onClick={() => !print && setOpen(open === d.key ? null : d.key)} aria-expanded={open === d.key}>
              <div className="flex justify-between text-sm mb-1">
                <span className={print ? 'text-gray-900' : 'text-fa-body'}>{d.label}</span>
                <span className={print ? 'text-gray-900 font-bold' : 'text-fa-ink font-bold'}>{d.score}/{d.weight}</span>
              </div>
              <div className={`h-1.5 rounded ${print ? 'bg-gray-200' : 'bg-fa-tint2'}`}><div className={`h-1.5 rounded ${print ? 'bg-[#D4A017]' : 'bg-fa-primary'}`} style={{ width: `${(d.score / d.weight) * 100}%` }} /></div>
            </button>
            {(print || open === d.key) && (
              <div className={`mt-2 grid gap-2 md:grid-cols-2 text-xs ${print ? 'text-gray-700' : 'text-fa-body'}`}>
                <p><strong>Why:</strong> {d.reason}</p>
                <p><strong>Evidence:</strong> {d.evidence || '—'}</p>
                <p><strong>Missing:</strong> {d.missing || '—'}</p>
                <p><strong>Improve:</strong> {d.improvement || '—'}</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export function ReportSections({ r, print }: { r: ValidationReport; print?: boolean }) {
  const S = (p: { title: string; children: React.ReactNode; open?: boolean }) => <Section {...p} print={print} />
  return (
    <div className={print ? '' : 'space-y-3'}>
      <S title="Idea summary & problem" open>
        <p>{r.summary}</p>
        <p><strong>Problem:</strong> {r.problem}</p>
        <p><strong>Ideal customer:</strong> {r.idealCustomer}</p>
        <p><strong>Value proposition:</strong> {r.valueProposition}</p>
      </S>
      <S title="Market demand & size">
        <p>{r.demand}</p>
        <p><strong>TAM:</strong> {r.marketSize.tam}<br /><strong>SAM:</strong> {r.marketSize.sam}<br /><strong>SOM:</strong> {r.marketSize.som}</p>
        <p className="text-xs opacity-80"><strong>Assumptions:</strong> {r.marketSize.assumptions}</p>
        <p><strong>Market gaps:</strong></p>
        <List items={r.marketGaps} />
      </S>
      <S title={`Competitor landscape (${r.competitors.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="text-xs opacity-70"><th className="py-1 pr-3">Name</th><th className="py-1 pr-3">Type</th><th className="py-1 pr-3">Notes</th><th className="py-1">Status</th></tr></thead>
            <tbody>
              {r.competitors.map((c, i) => (
                <tr key={i} className="border-t border-fa-tint2 align-top">
                  <td className="py-2 pr-3 font-bold">{c.name}</td><td className="py-2 pr-3">{c.type}</td><td className="py-2 pr-3">{c.notes}</td>
                  <td className="py-2 text-xs">{c.verified ? 'Found in research' : 'Unverified'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </S>
      <S title="Business model, revenue & costs">
        <p><strong>Recommended model:</strong> {r.businessModel}</p>
        <p><strong>Revenue:</strong> {r.revenue}</p>
        <p><strong>Costs & feasibility:</strong> {r.costs}</p>
      </S>
      <S title={`Why this business could fail (${r.failureRisks.length})`}>
        {r.failureRisks.map((f, i) => (
          <div key={i} className={`border-l-2 pl-3 ${print ? 'border-[#D4A017]' : 'border-fa-primary'}`}>
            <p className="font-bold">{f.risk} <span className="text-xs font-normal opacity-70">· {f.severity} severity</span></p>
            <p><strong>Why:</strong> {f.why}</p>
            <p><strong>Evidence:</strong> {f.evidence}</p>
            <p><strong>Reduce or test it:</strong> {f.mitigation}</p>
          </div>
        ))}
      </S>
      <S title="How this business could succeed">
        <List items={r.successStrategies} />
        <p className="pt-2"><strong>If the idea is weak — pivots to consider:</strong></p>
        <List items={r.pivots} />
      </S>
      <S title="Verified facts vs assumptions">
        <p><strong>Verified facts (from sources)</strong></p>
        <List items={r.verifiedFacts} />
        <p className="pt-2"><strong>Assumptions to test</strong></p>
        <List items={r.assumptions} />
        <p className="pt-2"><strong>Missing information</strong></p>
        <List items={r.missingInfo} />
      </S>
      {!!r.requirements?.length && (
        <S title="What you need to start" open>
          <List items={r.requirements} />
        </S>
      )}
      <S title="MVP & action plans">
        <p><strong>Recommended MVP:</strong> {r.mvp}</p>
        <p className="pt-2"><strong>7-day validation plan</strong></p>
        <List items={r.sevenDayPlan} />
        <p className="pt-2"><strong>30-day action plan</strong></p>
        <List items={r.thirtyDayPlan} />
        <p className="pt-2"><strong>Recommended next steps</strong></p>
        <List items={r.nextSteps} ordered />
      </S>
      <S title="Customer interview questions">
        <List items={r.interviewQuestions} ordered />
      </S>
      <S title={`Sources (${r.sources.length})`}>
        {r.sources.length ? (
          <ul className="space-y-1">
            {r.sources.map((s) => (
              <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer" className={print ? 'underline' : ui.link}>{s.title || s.url}</a>{print && <span className="text-[10px] text-gray-500"> — {s.url}</span>}</li>
            ))}
          </ul>
        ) : (
          <p className="opacity-80">No live sources were used for this version, so all market statements are unverified.</p>
        )}
        <p className="text-xs opacity-70">Researched {new Date(r.researchedAt).toLocaleString()}.</p>
      </S>
    </div>
  )
}

// ---------------------------------------------------------------- tabbed view (on screen)
// The same report split into tabs, each a flat page with no accordions, so nothing needs opening.

export type ReportTab = 'overview' | 'scorecard' | 'market' | 'money' | 'risks' | 'action'

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={`${ui.card} p-5 md:p-6`}>
      <h3 className={`${ui.eyebrowSm} mb-3`}>{title.toUpperCase()}</h3>
      <div className="text-sm text-fa-body space-y-3 leading-relaxed">{children}</div>
    </div>
  )
}

/** The three lowest scores, as a share of their maximum: what to fix first. */
export function FixFirst({ r }: { r: ValidationReport }) {
  const weakest = [...r.scorecard].sort((a, b) => a.score / a.weight - b.score / b.weight).slice(0, 3)
  return (
    <Block title="Fix these first">
      <ul className="grid gap-3 md:grid-cols-3">
        {weakest.map((d) => (
          <li key={d.key} className="rounded-lg border border-fa-tint2 bg-fa-tint p-4">
            <div className="flex items-baseline justify-between gap-2 mb-1">
              <span className="font-bold text-fa-ink">{d.label}</span>
              <span className="text-sm font-bold text-fa-danger">{d.score}/{d.weight}</span>
            </div>
            <p className="text-xs text-fa-muted">{d.improvement || d.missing || d.reason}</p>
          </li>
        ))}
      </ul>
    </Block>
  )
}

export function ReportPanel({ r, tab }: { r: ValidationReport; tab: Exclude<ReportTab, 'overview' | 'scorecard' | 'action'> | 'summary' | 'action' }) {
  if (tab === 'summary')
    return (
      <Block title="Idea summary & problem">
        <p>{r.summary}</p>
        <p><strong>Problem:</strong> {r.problem}</p>
        <p><strong>Ideal customer:</strong> {r.idealCustomer}</p>
        <p><strong>Value proposition:</strong> {r.valueProposition}</p>
      </Block>
    )
  if (tab === 'market')
    return (
      <div className="space-y-4">
        <Block title="Market demand & size">
          <p>{r.demand}</p>
          <div className="grid gap-3 md:grid-cols-3">
            {(['tam', 'sam', 'som'] as const).map((k) => (
              <div key={k} className="rounded-lg border border-fa-tint2 bg-fa-tint p-3">
                <p className="text-xs font-bold tracking-wider text-fa-primary">{k.toUpperCase()}</p>
                <p className="text-sm">{r.marketSize[k]}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-fa-muted"><strong>Assumptions:</strong> {r.marketSize.assumptions}</p>
          <p><strong>Market gaps:</strong></p>
          <List items={r.marketGaps} />
        </Block>
        <Block title={`Competitors (${r.competitors.length})`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="text-xs text-fa-faint"><th className="py-1 pr-3">Name</th><th className="py-1 pr-3">Type</th><th className="py-1 pr-3">Notes</th><th className="py-1">Status</th></tr></thead>
              <tbody>
                {r.competitors.map((c, i) => (
                  <tr key={i} className="border-t border-fa-tint2 align-top">
                    <td className="py-2 pr-3 font-bold">{c.name}</td><td className="py-2 pr-3">{c.type}</td><td className="py-2 pr-3">{c.notes}</td>
                    <td className="py-2 text-xs">{c.verified ? 'Found in research' : 'Unverified'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Block>
        <Block title={`Sources (${r.sources.length})`}>
          {r.sources.length ? (
            <ul className="space-y-1">{r.sources.map((x) => <li key={x.url}><a href={x.url} target="_blank" rel="noopener noreferrer" className={ui.link}>{x.title || x.url}</a></li>)}</ul>
          ) : (
            <p className="text-fa-muted">No live sources were used for this version, so all market statements are unverified.</p>
          )}
          <p className="text-xs text-fa-faint">Researched {new Date(r.researchedAt).toLocaleString()}.</p>
        </Block>
      </div>
    )
  if (tab === 'money')
    return (
      <div className="grid gap-4 md:grid-cols-3">
        <Block title="Business model"><p>{r.businessModel}</p></Block>
        <Block title="Revenue"><p>{r.revenue}</p></Block>
        <Block title="Costs & feasibility"><p>{r.costs}</p></Block>
      </div>
    )
  if (tab === 'risks')
    return (
      <div className="space-y-4">
        <Block title={`Why this business could fail (${r.failureRisks.length})`}>
          <div className="grid gap-3 md:grid-cols-2">
            {r.failureRisks.map((f, i) => (
              <div key={i} className="rounded-lg border border-fa-tint2 bg-fa-tint p-4">
                <p className="font-bold text-fa-ink">{f.risk} <span className="text-xs font-normal text-fa-faint">· {f.severity}</span></p>
                <p className="text-xs text-fa-body mt-1"><strong>Why:</strong> {f.why}</p>
                <p className="text-xs text-fa-body"><strong>Evidence:</strong> {f.evidence}</p>
                <p className="text-xs text-fa-body"><strong>Reduce or test it:</strong> {f.mitigation}</p>
              </div>
            ))}
          </div>
        </Block>
        <div className="grid gap-4 md:grid-cols-2">
          <Block title="How it could succeed"><List items={r.successStrategies} /></Block>
          <Block title="Pivots if the idea is weak"><List items={r.pivots} /></Block>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Block title="Verified facts"><List items={r.verifiedFacts} /></Block>
          <Block title="Assumptions to test"><List items={r.assumptions} /></Block>
          <Block title="Missing information"><List items={r.missingInfo} /></Block>
        </div>
      </div>
    )
  return (
    <div className="space-y-4">
      {!!r.requirements?.length && <Block title="What you need to start"><List items={r.requirements} /></Block>}
      <Block title="Recommended MVP"><p>{r.mvp}</p></Block>
      <div className="grid gap-4 md:grid-cols-2">
        <Block title="7-day validation plan"><List items={r.sevenDayPlan} /></Block>
        <Block title="30-day action plan"><List items={r.thirtyDayPlan} /></Block>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Block title="Next steps"><List items={r.nextSteps} ordered /></Block>
        <Block title="Customer interview questions"><List items={r.interviewQuestions} ordered /></Block>
      </div>
    </div>
  )
}
