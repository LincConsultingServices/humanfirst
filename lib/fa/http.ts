import { NextResponse } from 'next/server'
import { ZodError } from 'zod'

/** An error with a status and a message that is safe to show the visitor. */
export class AIError extends Error {
  status: number
  constructor(message: string, status = 502) {
    super(message)
    this.status = status
  }
}

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status })
export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

export function handle(e: unknown) {
  if (e instanceof AIError) return fail(e.message, e.status)
  if (e instanceof ZodError) return fail(e.issues[0]?.message ?? 'Invalid input', 400)
  console.error('[fa] route error', e)
  return fail('Something went wrong. Please try again.', 500)
}

/** The AI always runs live on the Human First Backend (the website has no demo AI of its own). */
export const aiMode = () => 'live' as 'live' | 'demo'

// Very small in-memory limiter (per key, per hour unless told otherwise), for this instance only.
// Routes use overLimit() from ./store, which shares the count between instances on Cloud Run.
const hits = new Map<string, number[]>()
export function rateLimited(key: string, max = 60, windowMs = 3_600_000) {
  const now = Date.now()
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  arr.push(now)
  hits.set(key, arr)
  if (hits.size > 20_000) for (const [k, v] of hits) if (now - (v.at(-1) ?? 0) > 86_400_000 || hits.size > 40_000) hits.delete(k)
  return arr.length > max
}
