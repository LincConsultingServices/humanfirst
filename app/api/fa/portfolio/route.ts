import { NextRequest } from 'next/server'
import { z } from 'zod'
import { currentSession, currentUser, newId } from '@/lib/fa/auth'
import { aiMode, fail, handle, json, rateLimited } from '@/lib/fa/http'
import * as backend from '@/lib/fa/backend-journey'
import { get, list, put, track } from '@/lib/fa/store'
import type { Portfolio } from '@/lib/fa/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/** One portfolio by id, or the signed-in user's portfolios (dashboard). */
export async function GET(req: NextRequest) {
  try {
    const user = await currentUser()
    if (!user) return fail('Please sign in to see your portfolios.', 401)
    const id = req.nextUrl.searchParams.get('id')
    if (id) {
      const p = await get('portfolios', id)
      if (!p || p.userId !== user.id) return fail('Portfolio not found.', 404)
      return json({ portfolio: p })
    }
    const items = (await list('portfolios', (p) => p.userId === user.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return json({ portfolios: items })
  } catch (e) {
    return handle(e)
  }
}

/** Hired path "Generate portfolio": the visitor's unfair advantage, more jobs and 3 portfolio projects for one job title. */
export async function POST(req: NextRequest) {
  try {
    const { jobId } = z.object({ jobId: z.string().max(20) }).parse(await req.json())
    const user = await currentUser()
    if (!user) return fail('Please sign in to generate your portfolio.', 401)
    if (rateLimited(`portfolio:${user.id}`, 30)) return fail('Too many requests. Please wait a few minutes.', 429)
    const s = await currentSession(false)
    const job = s?.jobs.find((j) => j.id === jobId)
    if (!s || !job || (s.userId && s.userId !== user.id)) return fail('That job title was not found. Please go back to your Opportunity Map.', 404)
    backend.requireBackend()
    // Portfolios are written by the Human First Backend, for job titles it suggested.
    if (!job.backendId) return fail('This job title is from an older version of your map. Please generate your ideas and job titles again, then try once more.', 409)
    const out = await backend.jobPortfolio(s, job, req.headers.get('x-forwarded-for')?.split(',')[0]?.trim())
    const p: Portfolio = { id: newId('pf_'), sessionId: s.id, userId: user.id, jobId: job.id, jobTitle: job.title, ...out, createdAt: new Date().toISOString(), aiMode: aiMode() }
    await put('portfolios', p.id, p)
    await track('portfolio_generated', { sessionId: s.id, userId: user.id, job: job.title })
    return json({ portfolio: p })
  } catch (e) {
    return handle(e)
  }
}
