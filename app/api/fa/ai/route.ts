import { NextRequest } from 'next/server'
import { z } from 'zod'
import { currentSession, newId } from '@/lib/fa/auth'
import { aiMode, fail, handle, json } from '@/lib/fa/http'
import * as backend from '@/lib/fa/backend-journey'
import { clientIp } from '@/lib/fa/client-ip'
import { safestFirst } from '@/lib/fa/quick'
import { put, track, overLimit } from '@/lib/fa/store'
import type { CareerMap, FASession, Idea, Job, PitchDoc } from '@/lib/fa/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// The playbook's Station 3 prompt, one request per step:
//   unlock (Step 2 questions) → advantage → gaps (Step 3) → opportunities (Step 4)
//   → improve (Step 5, repeatable) → winners (Step 6) → Career Accelerator Map
const answer = (label: string) => z.string().trim().min(2, `Please answer ${label}`).max(600)
const FiveU = z.object({
  love: answer('U1 – Love'), help: answer('U2 – Help'), learned: answer('U3 – Learned'),
  survived: answer('U4 – Survived'), walked: answer('U5 – Walked'),
})
const Location = z.object({ city: z.string().trim().max(80), state: z.string().trim().max(80), country: z.string().trim().max(80) })
const id = z.string().max(20)

const Body = z.discriminatedUnion('task', [
  z.object({ task: z.literal('unlock'), fiveU: FiveU }),
  z.object({ task: z.literal('advantage'), answers: z.array(z.string().trim().max(600)).length(5) }),
  z.object({ task: z.literal('gaps'), location: Location.refine((l) => !!(l.city || l.state), 'Please enter your city and state') }),
  z.object({
    task: z.literal('opportunities'),
    selected: z.array(id).max(3),
    own: z.array(z.object({ problem: z.string().trim().min(5).max(300), who: z.string().trim().max(200) })).max(3),
  }),
  z.object({ task: z.literal('improve'), action: z.enum(['combine', 'zero-budget', 'skeptic']), ideaIds: z.array(id).max(2), jobId: id.optional() }),
  z.object({ task: z.literal('winners'), ideaIds: z.array(id).min(1).max(5), jobIds: z.array(id).min(1).max(5) }),
])

/** Of the 3 problems they picked, the one this job is about: the most words in common (first 4 letters, so "shopkeepers" meets "shops"). */
function problemFor(job: Job, picked: FASession['gaps']) {
  const stems = (t: string) => new Set(t.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3).map((w) => w.slice(0, 4)))
  const about = stems(`${job.title} ${job.solution} ${job.portfolioStep}`)
  const score = (g: FASession['gaps'][number]) => [...stems(`${g.problem} ${g.who}`)].filter((w) => about.has(w)).length
  return picked.reduce<FASession['gaps'][number] | undefined>((best, g) => (!best || score(g) > score(best) ? g : best), undefined)
}

/** MY CAREER ACCELERATOR MAP: the playbook's page, filled from the visitor's own picks (no AI needed). */
function buildMap(s: FASession, idea: Idea, job: Job): CareerMap {
  const pain = problemFor(job, s.selectedGaps.map((id) => s.gaps.find((g) => g.id === id)).filter((g) => !!g))
  // "My unfair advantage is that I have learned to…" goes in the first line of the pitch. Older saved ones end in ", because Y": Y becomes "I can build it because…"
  const [advantage, ...why] = (s.unfairAdvantage?.statement ?? '').replace(/^my unfair advantage is /i, '').replace(/\.$/, '').split(/,? because /i)
  const company = job.targetCompanies[0] ?? 'a company near me'
  return {
    generatedAt: new Date().toISOString(),
    nextActions: {
      thisWeek: idea.firstStep,
      in14Days: job.portfolioStep,
      in30Days: `Validate "${idea.idea}" with real customers and pitch it in the War Room.`,
    },
    pitch: {
      advantage,
      problem: idea.problem.replace(/\.$/, ''),
      solution: idea.solution.replace(/\.$/, ''),
      onlyBecause: why.join(' because ') || undefined,
      founderLine: `If I launch this, my first step this week with $0 is to ${idea.firstStep.replace(/\.$/, '').replace(/^\w/, (c) => c.toLowerCase())}.`,
      ceoLine: `If I apply as a ${job.title} at ${company}, this is the problem I'll solve starting on day one: ${(pain?.problem ?? job.solution).replace(/\.$/, '')}.`,
    },
  }
}

/** The War Room reads the pitch for this conversation through the handoff route. */
async function savePitch(s: FASession, idea: Idea) {
  if (!s.map) return
  s.pitchRef ??= newId('p_')
  const doc: PitchDoc = {
    id: s.pitchRef,
    sessionId: s.id,
    idea: { title: idea.idea, description: idea.description, audience: idea.audience },
    pitch: { advantage: s.map.pitch.advantage, problem: s.map.pitch.problem, solution: s.map.pitch.solution },
    updatedAt: new Date().toISOString(),
  }
  await put('pitches', doc.id, doc)
}

function resetFrom(s: FASession, step: 'unlock' | 'advantage' | 'gaps' | 'opportunities') {
  if (step === 'unlock') {
    s.uaQuestions = []
    s.uaAnswers = []
  }
  if (step === 'unlock' || step === 'advantage') s.unfairAdvantage = undefined
  if (step !== 'opportunities') {
    s.gaps = []
    s.selectedGaps = []
  }
  s.ideas = []
  s.jobs = []
  s.refinements = []
  s.topIdeas = []
  s.topJobs = []
  s.map = undefined
  s.mapIdeaId = undefined
  s.mapJobId = undefined
  s.planOptions = {}
}

export async function POST(req: NextRequest) {
  try {
    const body = Body.parse(await req.json())
    const s = await currentSession(true)
    if (!s) return fail('Could not start your session. Please reload the page.', 500)
    if (await overLimit(s.id, 60)) return fail('Too many requests. Please wait a few minutes.', 429)
    const now = new Date().toISOString()
    // Every AI step runs on the Human First Backend; the session and screens stay on the website.
    backend.requireBackend()
    const ip = clientIp(req)
    s.aiMode = aiMode()

    if (body.task === 'unlock') {
      const firstTime = !s.quick
      s.quick = { path: 'unsure', fiveU: body.fiveU, location: s.location ?? { city: '', state: '', country: '' } }
      s.path = 'unsure'
      resetFrom(s, 'unlock')
      s.uaQuestions = await backend.unlockQuestions(s, ip)
      s.uaAnswers = s.uaQuestions.map(() => null)
      s.stage = 'ua'
      if (firstTime) await track('five_us_completed', { sessionId: s.id })
    } else if (body.task === 'advantage') {
      if (!s.quick?.fiveU || s.uaQuestions.length < 5) return fail("Please answer your 5 U's first.")
      s.uaAnswers = body.answers.map((a) => a || null)
      resetFrom(s, 'advantage')
      const ua = await backend.unfairAdvantage(s, ip)
      s.unfairAdvantage = { statement: ua.statement, explanation: ua.explanation, confirmed: true }
      s.stage = 'uaConfirm'
      await track('unfair_advantage_generated', { sessionId: s.id })
    } else if (body.task === 'gaps') {
      if (!s.quick || !s.unfairAdvantage) return fail('Please finish your unfair advantage first.')
      s.location = body.location
      s.quick.location = body.location
      resetFrom(s, 'gaps')
      s.limitations = undefined
      const r = await backend.marketGaps(s, body.location, ip)
      s.gaps = r.gaps
      s.backendIdeas = r.ideas
      s.stage = 'gaps'
    } else if (body.task === 'opportunities') {
      if (!s.gaps.length) return fail('Please find your market gaps first.')
      // own problems the visitor wrote ("Not feeling it? You can write on your own too")
      s.gaps = s.gaps.filter((g) => !g.id.startsWith('own_'))
      const own = body.own.map((o, i) => ({ id: `own_${i}_${Date.now().toString(36)}`.slice(0, 20), problem: o.problem, who: o.who, why: '', uLinks: [], advantage: '', willingnessToPay: '' }))
      s.gaps.push(...own)
      const picked = [...body.selected.filter((g) => s.gaps.some((x) => x.id === g)), ...own.map((o) => o.id)].slice(0, 3)
      if (picked.length !== 3) return fail('Please pick (or write) exactly 3 pain points.')
      s.selectedGaps = picked
      resetFrom(s, 'opportunities')
      const r = await backend.opportunities(s, s.location ?? s.quick!.location, ip)
      s.limitations = 'notice' in r && r.notice ? [r.notice] : undefined
      if (!r.ideas.length || !r.jobs.length) return fail('No ideas came back. Please try again.', 502)
      s.ideas = r.ideas
      s.jobs = r.jobs
      s.stage = 'opportunities'
      await track('gaps_selected', { sessionId: s.id })
      await track('opportunities_generated', { sessionId: s.id })
    } else if (body.task === 'improve') {
      if (!s.ideas.length) return fail('Please generate your ideas first.')
      const need = body.action === 'combine' ? 2 : body.action === 'skeptic' && body.jobId ? 0 : 1
      if (body.ideaIds.length < need) return fail(body.action === 'combine' ? 'Pick two ideas to combine.' : 'Pick an idea first.')
      const r = await backend.improve(s, body.action, body.ideaIds, body.jobId, ip)
      if (r.idea) s.ideas = safestFirst([...s.ideas, r.idea])
      s.refinements.push({
        id: newId('r_').slice(0, 20), action: body.action, targetIds: body.jobId ? [body.jobId] : body.ideaIds, targetKind: body.jobId ? 'job' : 'idea',
        summary: r.idea ? `${body.action === 'combine' ? 'Combined' : '$0 version'}: ${r.idea.idea}` : 'Skeptic review', challenges: r.criticisms, newIdeaId: r.idea?.id, at: now,
      })
    } else {
      const ideas = body.ideaIds.map((x) => s.ideas.find((i) => i.id === x)).filter(Boolean) as FASession['ideas']
      const jobs = body.jobIds.map((x) => s.jobs.find((j) => j.id === x)).filter(Boolean) as FASession['jobs']
      if (!ideas.length || !jobs.length) return fail('Please pick your top ideas and job titles.')
      // FINAL TABLE: their picks with Low risk at the top. The map's #1 is their own first pick
      // ("Pick your top preference"), which is not always the lowest risk.
      s.topIdeas = safestFirst(ideas).map((i) => i.id)
      s.topJobs = safestFirst(jobs).map((j) => j.id)
      s.map = buildMap(s, ideas[0], jobs[0])
      s.mapIdeaId = ideas[0].id
      s.mapJobId = jobs[0].id
      s.stage = 'map'
      await savePitch(s, ideas[0])
      await track('top5_selected', { sessionId: s.id })
    }

    s.updatedAt = now
    await put('sessions', s.id, s)
    return json({ session: s, aiMode: s.aiMode })
  } catch (e) {
    return handle(e)
  }
}
