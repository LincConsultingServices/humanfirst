'use client'

import { useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { scrollPhaseTop } from './phase-page'

export interface Topic { label: string; body: React.ReactNode }

const button = 'inline-flex items-center gap-2 rounded px-4 py-2.5 text-sm font-bold transition-colors'

/** Shows one topic at a time. After the last one, NEXT goes on to `then` (the next tab), if there is one. */
export function Topics({ topics, then }: { topics: Topic[]; then?: { label: string; go: () => void } }) {
  const [at, setAt] = useState(0)
  const i = Math.min(at, topics.length - 1)
  const show = (n: number) => { setAt(n); scrollPhaseTop() }
  const next = i + 1 < topics.length ? { label: topics[i + 1].label, go: () => show(i + 1) } : then
  return (
    <div>
      {topics.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Topics">
          {topics.map((t, n) => (
            <button
              key={t.label}
              type="button"
              aria-current={n === i ? 'step' : undefined}
              onClick={() => show(n)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${n === i ? 'border-fa-ink bg-fa-ink text-white' : 'border-fa-line bg-fa-surface/70 text-fa-muted hover:border-fa-primary hover:text-fa-primary'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div key={i} className="fa-enter-forward space-y-4">{topics[i].body}</div>
      <nav className="mt-6 flex items-center justify-between gap-3 pr-20" aria-label="Move between topics">
        {i > 0 ? (
          <button type="button" onClick={() => show(i - 1)} className={`${button} border border-fa-line bg-fa-surface/70 text-fa-ink hover:border-fa-primary hover:text-fa-primary`}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> <span>BACK<span className="hidden font-normal text-fa-muted sm:inline"> · {topics[i - 1].label}</span></span>
          </button>
        ) : <span />}
        {next && (
          <button type="button" onClick={next.go} className={`${button} bg-fa-ink text-white hover:bg-fa-primary`}>
            <span>NEXT<span className="hidden font-normal sm:inline"> · {next.label}</span></span> <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        )}
      </nav>
    </div>
  )
}
