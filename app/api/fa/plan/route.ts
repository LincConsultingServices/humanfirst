import { NextRequest } from 'next/server'
import { z } from 'zod'
import { currentSession, currentUser, newId } from '@/lib/fa/auth'
import { emailConfigured, planEmailHtml, sendMail } from '@/lib/fa/email'
import { aiMode, fail, handle, json, rateLimited } from '@/lib/fa/http'
import { planPdfBytes } from '@/lib/fa/pdf'
import * as backend from '@/lib/fa/backend-journey'
import { get, list, put, track } from '@/lib/fa/store'
import type { BusinessPlan } from '@/lib/fa/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const Body = z.discriminatedUnion('action', [
  // Three suggestions for "The problem I'd pitch to solve in my interview"
  z.object({ action: z.literal('options'), jobId: z.string().max(20) }),
  z.object({
    action: z.literal('create'),
    jobId: z.string().max(20),
    company: z.string().trim().min(2, 'Which company would you apply to?').max(120),
    problem: z.string().trim().min(10, 'Describe the problem in a sentence').max(500),
    solution: z.string().trim().max(500).default(''),
  }),
  z.object({ action: z.literal('email'), id: z.string().max(40) }),
])

/** The signed-in user's plans (dashboard), or one plan by id. */
export async function GET(req: NextRequest) {
  try {
    const user = await currentUser()
    if (!user) return fail('Please sign in to see your business plans.', 401)
    const id = req.nextUrl.searchParams.get('id')
    if (id) {
      const p = await get('plans', id)
      if (!p || p.userId !== user.id) return fail('Business plan not found.', 404)
      return json({ plan: p })
    }
    const plans = (await list('plans', (p) => p.userId === user.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return json({ plans })
  } catch (e) {
    return handle(e)
  }
}

async function emailPlan(p: BusinessPlan, to: string, name: string) {
  if (!emailConfigured()) return { emailed: false, emailNote: 'Email is not set up on this server yet, so download the PDF instead.' }
  try {
    const pdf = await planPdfBytes(p, name)
    const r = await sendMail(to, `Your business plan: ${p.jobTitle} at ${p.company}`, planEmailHtml(p, name), [
      { filename: pdf.filename, content: Buffer.from(pdf.bytes), contentType: 'application/pdf' },
    ])
    if (!r.sent) return { emailed: false, emailNote: r.reason }
    p.emailedAt = new Date().toISOString()
    await put('plans', p.id, p)
    return { emailed: true }
  } catch (e) {
    console.error('[fa] plan email failed', e)
    return { emailed: false, emailNote: 'We could not send the email right now. Use "Email me the plan" to try again.' }
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = Body.parse(await req.json())
    const user = await currentUser()
    if (!user) return fail('Please sign in to create your business plan.', 401)
    if (rateLimited(`plan:${user.id}`, 40)) return fail('Too many requests. Please wait a few minutes.', 429)

    if (body.action === 'email') {
      const p = await get('plans', body.id)
      if (!p || p.userId !== user.id) return fail('Business plan not found.', 404)
      const r = await emailPlan(p, user.email, user.profile.fullName)
      if (!r.emailed) return fail(r.emailNote ?? 'Email could not be sent.', 503)
      return json({ ok: true, to: user.email })
    }

    const s = await currentSession(false)
    const job = s?.jobs.find((j) => j.id === body.jobId)
    if (!s || !job) return fail('That job title was not found. Please go back to your Opportunity Map.', 404)
    if (s.userId && s.userId !== user.id) return fail('That job title was not found. Please go back to your Opportunity Map.', 404)
    backend.requireBackend()
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()

    if (body.action === 'options') {
      s.planOptions ??= {}
      if (!s.planOptions[job.id]?.length) {
        s.planOptions[job.id] = await backend.planOptions(s, job, ip)
        await put('sessions', s.id, s)
      }
      return json({ job, options: s.planOptions[job.id], aiMode: aiMode() })
    }

    const chosen = { problem: body.problem, solution: body.solution }
    const plan = await backend.businessPlan(s, job, body.company, chosen, ip)
    const p: BusinessPlan = {
      id: newId('bp_'), sessionId: s.id, userId: user.id, jobId: job.id, jobTitle: job.title, company: body.company,
      problem: body.problem, solution: body.solution, plan, createdAt: new Date().toISOString(), aiMode: aiMode(),
    }
    await put('plans', p.id, p)
    await track('business_plan_created', { sessionId: s.id, userId: user.id, job: job.title })
    const email = await emailPlan(p, user.email, user.profile.fullName)
    return json({ plan: p, to: user.email, ...email })
  } catch (e) {
    return handle(e)
  }
}
