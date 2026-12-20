import { NextRequest } from 'next/server'
import { z } from 'zod'
import { currentSession, currentUser, newId } from '@/lib/fa/auth'
import { aiMode, fail, handle, json, rateLimited } from '@/lib/fa/http'
import * as backend from '@/lib/fa/backend-journey'
import { portfolio, readResume } from '@/lib/fa/prompts'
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
    if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) return await uploadResume(req)
    const { jobId } = z.object({ jobId: z.string().max(20) }).parse(await req.json())
    const user = await currentUser()
    if (!user) return fail('Please sign in to generate your portfolio.', 401)
    if (rateLimited(`portfolio:${user.id}`, 30)) return fail('Too many requests. Please wait a few minutes.', 429)
    const s = await currentSession(false)
    const job = s?.jobs.find((j) => j.id === jobId)
    if (!s || !job || (s.userId && s.userId !== user.id)) return fail('That job title was not found. Please go back to your Opportunity Map.', 404)
    // FA_AI_BACKEND=1: jobs that came from the backend get their portfolio there too.
    const onBackend = backend.journeyOnBackend() && !!job.backendId
    const out = onBackend ? await backend.jobPortfolio(s, job, req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()) : await portfolio(s, job)
    const p: Portfolio = { id: newId('pf_'), sessionId: s.id, userId: user.id, jobId: job.id, jobTitle: job.title, ...out, createdAt: new Date().toISOString(), aiMode: onBackend ? 'live' : aiMode() }
    await put('portfolios', p.id, p)
    await track('portfolio_generated', { sessionId: s.id, userId: user.id, job: job.title })
    return json({ portfolio: p })
  } catch (e) {
    return handle(e)
  }
}

const MAX_RESUME_BYTES = 5 * 1024 * 1024

/** "Upload resume (PDF)": the AI reads the resume and this portfolio is rebuilt with the real details.
 *  The PDF is only read for this request; it is not stored. */
async function uploadResume(req: NextRequest) {
  const user = await currentUser()
  if (!user) return fail('Please sign in to upload your resume.', 401)
  if (rateLimited(`resume:${user.id}`, 20)) return fail('Too many uploads. Please wait a few minutes.', 429)
  const form = await req.formData().catch(() => null)
  const file = form?.get('resume')
  const id = String(form?.get('id') ?? '')
  if (!(file instanceof File) || !file.size) return fail('Please choose your resume PDF.')
  if (file.size > MAX_RESUME_BYTES) return fail('Your resume PDF must be 5 MB or smaller.')
  const bytes = Buffer.from(await file.arrayBuffer())
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return fail('Please upload your resume as a PDF file.')
  const p = await get('portfolios', id)
  if (!p || p.userId !== user.id) return fail('Portfolio not found.', 404)
  const s = await get('sessions', p.sessionId)
  const job = s?.jobs.find((j) => j.id === p.jobId)
  if (!s || !job) return fail('The job for this portfolio was not found. Please generate it again from your Opportunity Map.', 404)
  const resume = await readResume(bytes.toString('base64'))
  if (!resume.name && !resume.experience.length && !resume.education.length && !resume.skills.length) {
    return fail('We could not find resume details in that PDF. Please check it is your resume and try again.', 422)
  }
  const out = await portfolio(s, job, resume)
  const next: Portfolio = { ...p, ...out, resume, resumeFile: { name: file.name.slice(0, 120), uploadedAt: new Date().toISOString() }, aiMode: aiMode() }
  await put('portfolios', next.id, next)
  await track('resume_uploaded', { sessionId: s.id, userId: user.id, job: job.title })
  return json({ portfolio: next })
}
