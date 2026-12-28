'use client'

import { usePathname } from 'next/navigation'
import { HFLoader, contextFromPath, type LoaderContext } from '@/components/hf-loader'
import { riskLegend } from '@/lib/fa/quick'
import { riskClass } from '@/lib/fa/ui'
import type { Risk } from '@/lib/fa/types'

export function RiskBadge({ risk }: { risk: Risk }) {
  return (
    <span title={riskLegend[risk]} className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-bold tracking-wider ${riskClass(risk)}`}>
      {risk.toUpperCase()} RISK
    </span>
  )
}

export function DemoBadge({ mode }: { mode?: 'live' | 'demo' }) {
  if (mode !== 'demo') return null
  return (
    <span className="inline-block rounded border border-fa-line px-2 py-0.5 text-[11px] tracking-wider text-fa-body" title="No AI key is configured on the server, so results are demo content built from your answers.">
      DEMO MODE
    </span>
  )
}

/** Loading state for Future Accelerator pages: the HumanFirst U loader, with phrases picked from the page. */
export function Spinner({ label, context, compact = false }: { label?: string; context?: LoaderContext; compact?: boolean }) {
  const path = usePathname() ?? ''
  const ctx = context ?? contextFromPath(path)
  const generic = !label || /^Loading…?$/.test(label)
  return <HFLoader context={ctx} label={generic ? undefined : label} size={compact ? 'sm' : 'md'} note={compact ? null : undefined} />
}

export function ErrorNote({ error, onRetry }: { error: string | null; onRetry?: () => void }) {
  if (!error) return null
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded border border-fa-danger px-4 py-3 text-sm text-fa-danger">
      <span>{error}</span>
      {onRetry && (
        <button onClick={onRetry} className="underline underline-offset-2 hover:opacity-80">
          Try again
        </button>
      )}
    </div>
  )
}



export function TypingDots({ label }: { label?: string }) {
  return (
    <div className="flex gap-3" role="status" aria-live="polite">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-fa-primary text-[11px] font-black text-white" aria-hidden>HF</div>
      <div className="rounded-lg border border-fa-tint2 bg-fa-surface px-4 py-3">
        <span className="flex items-center gap-1.5" aria-hidden>
          <span className="h-2 w-2 animate-bounce rounded-full bg-fa-primary [animation-delay:-0.3s]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-fa-primary [animation-delay:-0.15s]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-fa-primary" />
        </span>
        {label && <span className="mt-2 block text-xs text-fa-muted">{label}…</span>}
        <span className="sr-only">{label ?? 'HumanFirst AI is typing'}</span>
      </div>
    </div>
  )
}
