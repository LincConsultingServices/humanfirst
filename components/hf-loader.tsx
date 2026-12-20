'use client'

import { useEffect, useState } from 'react'

/**
 * HumanFirst loading mark: the photo-mosaic U inside a spinning mustard ring, a glowing dot
 * running round it and twinkling sparkles, with phrases written from the visitor's side.
 * Shown while a page or an AI answer is on its way; the caller removes it when the content arrives.
 */

export type LoaderContext = 'page' | 'fiveU' | 'plan' | 'portfolio' | 'validator' | 'report' | 'map' | 'dashboard'

const PHRASES: Record<LoaderContext, { words: string[]; note: string }> = {
  page: { words: ['Opening HumanFirst for you…', 'Getting your page ready…', 'Almost there…'], note: 'Just a moment.' },
  fiveU: {
    words: ["Reading your 5 U's…", 'Finding what only you can solve…', 'Spotting your unfair advantage…', 'Mapping your founder and hired paths…'],
    note: 'Usually under a minute. Your answers are saved.',
  },
  plan: { words: ['Building your business plan…', 'Finding problems you could solve…', 'Shaping your interview pitch…'], note: 'This can take up to a minute.' },
  portfolio: { words: ['Building your portfolio…', 'Matching your skills to the role…', 'Writing your projects…', 'Polishing your layout…'], note: 'This can take up to a minute.' },
  validator: { words: ['Checking your idea…', 'Sizing up your market…', 'Weighing your risks…', 'Scoring your idea…'], note: 'Your idea stays private.' },
  report: { words: ['Opening your report…', 'Gathering your scores…', 'Laying out your next steps…'], note: 'Just a moment.' },
  map: { words: ['Opening your map…', 'Lining up your ideas and jobs…', 'Getting your pitch ready…'], note: 'Just a moment.' },
  dashboard: { words: ['Opening your dashboard…', 'Gathering your saved work…'], note: 'Just a moment.' },
}

const SPARKLES = [
  { top: '-4%', left: '12%', size: 14, delay: '0s' },
  { top: '6%', right: '0%', size: 10, delay: '0.6s' },
  { bottom: '4%', left: '-1%', size: 11, delay: '1.1s' },
  { bottom: '-4%', right: '15%', size: 14, delay: '0.3s' },
  { top: '45%', right: '-8%', size: 9, delay: '1.4s' },
  { top: '41%', left: '-8%', size: 9, delay: '0.9s' },
]

/** Picks the phrase set from the page the visitor is on. */
export function contextFromPath(path: string): LoaderContext {
  if (path.includes('/validator/report')) return 'report'
  if (path.includes('/validator')) return 'validator'
  if (path.includes('/portfolio')) return 'portfolio'
  if (path.includes('/plan')) return 'plan'
  if (path.includes('/map')) return 'map'
  if (path.includes('/dashboard')) return 'dashboard'
  return 'page'
}

export function HFLoader({
  context = 'page',
  label,
  note,
  fullscreen = false,
  size = 'md',
}: {
  context?: LoaderContext
  /** Shown first, before the context phrases, e.g. the step that is running. */
  label?: string
  note?: string | null
  fullscreen?: boolean
  size?: 'sm' | 'md' | 'lg'
}) {
  const set = PHRASES[context]
  const first = label ? (label.endsWith('…') ? label : `${label}…`) : null
  const words = first ? [first, ...set.words.filter((w) => w !== first)] : set.words
  const [i, setI] = useState(0)

  useEffect(() => {
    setI(0)
    if (words.length < 2) return
    const t = setInterval(() => setI((n) => (n + 1) % words.length), 2200)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context, first])

  const px = size === 'sm' ? 96 : size === 'lg' ? 170 : 136
  const body = (
    <div className="hf-loader flex flex-col items-center gap-5 py-10 text-center" role="status" aria-live="polite">
      <div className="relative" style={{ width: px, height: px }} aria-hidden>
        {SPARKLES.map((s, n) => (
          <span key={n} className="hf-sparkle" style={{ ...s, fontSize: Math.round((s.size * px) / 170), animationDelay: s.delay }}>✦</span>
        ))}
        <div className="hf-ring absolute rounded-full" style={{ inset: '6%' }} />
        <div className="hf-orbit absolute" style={{ inset: '6%' }}>
          <span className="hf-dot" />
        </div>
        <div className="absolute flex items-center justify-center overflow-hidden rounded-full bg-white" style={{ inset: '14%' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/u-loader.png" alt="" className="hf-u h-[78%] w-[78%] object-contain" />
        </div>
      </div>
      <p key={i} className="hf-word min-h-[1.75rem] text-base font-medium tracking-wide text-[#D4A017] md:text-lg">{words[i]}</p>
      {note !== null && <p className="text-sm text-gray-400">{note ?? set.note}</p>}
      <span className="sr-only">{words[0]}</span>
    </div>
  )

  if (!fullscreen) return body
  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black">{body}</div>
}
