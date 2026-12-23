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

// Very small in-memory limiter for AI calls (per key, per hour). Enough to stop
// accidental loops; use a shared store if running multiple instances.
const hits = new Map<string, number[]>()
export function rateLimited(key: string, max = 60) {
  const now = Date.now()
  const arr = (hits.get(key) ?? []).filter((t) => now - t < 3_600_000)
  arr.push(now)
  hits.set(key, arr)
  return arr.length > max
}
