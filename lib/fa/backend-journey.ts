// Server-only: runs the Future Accelerator journey steps on the Human First Backend
// (when FA_AI_BACKEND=1) and maps its results onto the FASession the screens already render.
import { AIError } from './ai'
import { backendConfigured, userAssertion } from './backend'
import { safestFirst } from './quick'
import type { FASession, FiveU, Idea, Job, MarketGap, Portfolio, Risk, Validation, ValidationReport } from './types'

export const journeyOnBackend = () => process.env.FA_AI_BACKEND === '1' && backendConfigured()

type Loc = { city: string; state: string; country: string }
type BackendJob = {
  id: string; verified: boolean; label: string; sourceName: string | null; sourceUrl: string | null; title: string; company: string | null
  description: string | null; whyFit: string | null; risk: Risk | null; keywords: string[]; firstStep: string | null
}
type BackendIdea = {
  id: string; title: string; problem: string; solution: string; audience: string; risk: Risk; whyFit: string | null
  assumptions: string[]; evidence: { claim: string; url: string; title: string }[]
}

/** An AIError, so the existing route error handling shows the message with the backend's status. */
export class BackendError extends AIError {
  constructor(message: string, status: number, readonly code?: string) {
    super(message, status)
  }
}

/**
 * The backend user for this journey: the session, so the results stay reachable when the visitor
 * signs in half-way (the portfolio and validator need an account). Per-user quotas therefore count
 * per session; the backend's per-IP limits and global AI budget still apply.
 */
function subject(s: Pick<FASession, 'id'>) {
  return { id: `fa_${s.id}` }
}

async function call<T>(s: Pick<FASession, 'id'>, path: string, body: unknown, clientIp?: string, method: 'POST' | 'PUT' = 'POST'): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${process.env.BACKEND_URL!.replace(/\/$/, '')}/api/v1/${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${userAssertion(subject(s), clientIp)}` },
      body: JSON.stringify(body),
      cache: 'no-store',
      // a validation report is web research plus a long write-up; the page allows 300 s
      signal: AbortSignal.timeout(path.endsWith('/report') ? 280_000 : 170_000),
    })
  } catch {
    throw new BackendError('The AI service is not reachable right now. Please try again in a minute.', 502, 'BACKEND_UNAVAILABLE')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new BackendError(data.error?.message || `AI request failed (${res.status})`, res.status, data.error?.code)
  return data.data as T
}

/** Ids on screen stay short (the session routes cap them at 20 chars); the backend id is kept alongside. */
const shortId = (prefix: string, uuid: string) => `${prefix}${uuid.replace(/-/g, '').slice(0, 16)}`

const toLocation = (l: Loc) => ({ city: l.city, region: l.state, country: l.country || 'United States' })

/** Runs `step`; if the backend says an earlier stage is missing (e.g. the visitor signed in mid-way), redoes it once. */
async function withPrereq<T>(step: () => Promise<T>, prereq: () => Promise<unknown>): Promise<T> {
  try {
    return await step()
  } catch (e) {
    if (!(e instanceof BackendError) || e.code !== 'PRECONDITION_FAILED') throw e
    await prereq()
    return step()
  }
}

const analyze = (s: FASession, ip?: string) =>
  call<{ analysis: { followUpQuestions: string[] } }>(s, 'five-us/analyze', s.quick!.fiveU as FiveU, ip)

const advantage = (s: FASession, ip?: string) =>
  withPrereq(
    () => call<{ statement: string; explanation: string }>(s, 'advantage/generate', { followUpAnswers: s.uaAnswers.map((a) => a ?? '') }, ip),
    () => analyze(s, ip),
  )

/** Step 2: the five value-unlock questions come from the backend's Five U's analysis. */
export async function unlockQuestions(s: FASession, ip?: string) {
  const r = await analyze(s, ip)
  return r.analysis.followUpQuestions
}

/** The unfair advantage, grounded in the visitor's own words. */
export async function unfairAdvantage(s: FASession, ip?: string) {
  const r = await advantage(s, ip)
  return { statement: r.statement, explanation: r.explanation }
}

function toIdea(o: BackendIdea): Idea {
  const firstAssumption = o.assumptions[0]
  return {
    id: shortId('bi_', o.id),
    backendId: o.id,
    idea: o.title,
    description: o.problem,
    problem: o.problem,
    solution: o.solution,
    audience: o.audience,
    risk: o.risk,
    keywords: [],
    // The cheapest first move is to test the idea's biggest untested assumption.
    firstStep: firstAssumption ? `Check this first: ${firstAssumption}` : 'Talk to five people who have this problem this week.',
    humanEdge: { trust: 0, presence: 0, judgment: 0, local: 0, relationships: 0 }, // not rated by the backend; risk comes from the backend
    whyYou: o.whyFit ?? undefined,
    origin: 'generated',
    evidence: o.evidence,
    assumptions: o.assumptions,
  }
}

const discover = (s: FASession, loc: Loc, ip?: string, notes?: string) =>
  withPrereq(
    () => call<{ opportunities: BackendIdea[] }>(s, 'business/discover', { location: toLocation(loc), ...(notes ? { constraints: { notes } } : {}) }, ip),
    () => advantage(s, ip),
  )

/**
 * Step 3: market gaps. The backend researches the visitor's area and returns business ideas, each
 * built on one local problem; the problems become the gaps to pick from and the ideas are kept for Step 4.
 * "Why they'd pay" is shown only when a web source backs it.
 */
export async function marketGaps(s: FASession, loc: Loc, ip?: string): Promise<{ gaps: MarketGap[]; ideas: Idea[] }> {
  const r = await discover(s, loc, ip)
  const ideas = r.opportunities.map(toIdea)
  const gaps = ideas.map((i) => ({
    id: i.id,
    problem: i.problem,
    who: i.audience,
    why: i.whyYou ?? '',
    uLinks: [],
    advantage: '',
    willingnessToPay: i.evidence?.[0] ? `${i.evidence[0].claim} (source: ${i.evidence[0].title || i.evidence[0].url})` : '',
  }))
  return { gaps, ideas }
}

function toJob(j: BackendJob, roleRisk: Map<string, Risk>): Job {
  // A live listing is not rated itself; it carries the rating of the suggested role it was found for.
  const matched = j.whyFit?.match(/suggested role "(.+)"/)?.[1]
  return {
    id: shortId('bj_', j.id),
    backendId: j.id,
    title: j.title,
    emerging: false,
    description: j.verified ? `${j.label}${j.description ? `: ${j.description}` : ''}` : j.whyFit ?? '',
    solution: j.whyFit ?? '',
    targetCompanies: j.company ? [j.company] : [],
    risk: j.risk ?? (matched && roleRisk.get(matched)) ?? 'Neutral',
    keywords: j.keywords ?? [],
    portfolioStep: j.firstStep ?? '',
    humanEdge: { trust: 0, presence: 0, judgment: 0, local: 0, relationships: 0 },
    verified: j.verified,
    sourceUrl: j.sourceUrl ?? undefined,
    sourceName: j.sourceName ?? undefined,
  }
}

/**
 * Step 4: business ideas (the picked problems first, plus ideas for any problems the visitor wrote
 * themselves) and job titles: AI-suggested roles, plus live listings when a jobs source is connected.
 */
export async function opportunities(s: FASession, loc: Loc, ip?: string): Promise<{ ideas: Idea[]; jobs: Job[]; notice?: string }> {
  const kept = s.backendIdeas ?? []
  const picked = s.selectedGaps.map((id) => kept.find((i) => i.id === id)).filter(Boolean) as Idea[]
  const own = s.gaps.filter((g) => g.id.startsWith('own_') && s.selectedGaps.includes(g.id))
  const extra = own.length
    ? (await discover(s, loc, ip, `Focus on these problems the person picked themselves: ${own.map((g) => `${g.problem}${g.who ? ` (who: ${g.who})` : ''}`).join('; ')}`)).opportunities.map(toIdea)
    : []
  const rest = kept.filter((i) => !picked.includes(i))
  // The extra research can come back with an idea already on the list: keep the first of each title.
  const seen = new Set<string>()
  const ideas = [...picked, ...extra, ...rest].filter((i) => {
    const key = i.idea.trim().toLowerCase()
    return !seen.has(key) && !!seen.add(key)
  })

  const jobsRes = await withPrereq(
    () => call<{ verified: BackendJob[]; aiSuggested: BackendJob[]; notice: string | null }>(s, 'jobs/discover', { location: toLocation(loc) }, ip),
    () => advantage(s, ip),
  )
  const roleRisk = new Map(jobsRes.aiSuggested.filter((j) => j.risk).map((j) => [j.title, j.risk as Risk]))
  const jobs = [...jobsRes.verified, ...jobsRes.aiSuggested].map((j) => toJob(j, roleRisk))
  return { ideas: safestFirst(ideas), jobs: safestFirst(jobs), notice: jobsRes.notice ?? undefined }
}

type JobPortfolioContent = {
  headline: string; summary: string; advantagePoints: string[]
  projects: { title: string; problem: string; build: string; steps: string[]; shows: string }[]
  atsKeywords: string[]; skillsToBuild: string[]; thirtyDayPlan: string[]
}

/**
 * Hired path "Generate portfolio" on the backend: selects the job there, then generates its portfolio.
 * "More jobs to look at" are the visitor's other job titles from this session, not new suggestions.
 */
export async function jobPortfolio(s: FASession, job: Job, ip?: string): Promise<Omit<Portfolio, 'id' | 'sessionId' | 'userId' | 'jobId' | 'jobTitle' | 'createdAt' | 'aiMode'>> {
  const sel = await call<{ id: string }>(s, 'opportunities/select', { kind: 'job', opportunityId: job.backendId }, ip)
  const p = await call<{ content: JobPortfolioContent }>(s, 'portfolio/generate', { selectionId: sel.id }, ip)
  const c = p.content
  return {
    headline: c.headline,
    summary: c.summary,
    advantagePoints: c.advantagePoints,
    moreJobs: s.jobs.filter((j) => j.id !== job.id).slice(0, 4).map((j) => ({ title: j.title, why: j.solution || j.description })),
    projects: c.projects,
    skillsToBuild: c.skillsToBuild,
    thirtyDayPlan: c.thirtyDayPlan,
    skills: c.atsKeywords,
  }
}

// ---------------------------------------------------------------- Business Idea Validator

type BackendValidation = {
  id: string
  messages: { role: 'user' | 'assistant'; content: string }[]
  reports: { version: number; aiAssessment: Record<string, unknown> & { experiments: ValidationReport['experiments'] } }[]
  realWorldResults: { experimentId: string; actualResult: string; meaning: string | null; nextAction: string | null }[]
}

/** The validator runs as the session that created it, so ideas from the journey can be linked. */
const owner = (v: Validation) => ({ id: v.sessionId })

/** Starts the backend validation and returns its id and the conversation with the advisor's first reply. */
export async function startValidation(v: Validation, s: FASession | null, ip?: string) {
  const idea = s?.ideas.find((i) => i.id === v.ideaId)
  const where = [s?.location?.city, s?.location?.state, s?.location?.country].filter(Boolean).join(', ')
  const r = await call<BackendValidation>(owner(v), 'validator/ideas', {
    title: v.title,
    description: v.description,
    ...(v.url ? { url: v.url } : {}),
    ...(idea?.backendId ? { opportunityId: idea.backendId } : {}),
    ...(where ? { location: where } : {}),
  }, ip)
  return { backendId: r.id, messages: r.messages }
}

/** One advisor turn: a new message, a regenerated reply, or a fresh start. Returns the whole conversation. */
export async function advisorTurn(v: Validation, action: 'message' | 'regenerate' | 'restart', content?: string, ip?: string) {
  const path = action === 'message' ? 'messages' : action
  const r = await call<BackendValidation>(owner(v), `validator/ideas/${v.backendId}/${path}`, action === 'message' ? { content } : {}, ip)
  return r.messages
}

/**
 * A new report version. The AI assessment comes from the backend; the founder's recorded results
 * (stored there separately) are attached to their experiments for the page and the PDF.
 */
export async function validationReport(v: Validation, ip?: string): Promise<ValidationReport> {
  const r = await call<BackendValidation>(owner(v), `validator/ideas/${v.backendId}/report`, { title: v.title, description: v.description }, ip)
  const latest = r.reports.at(-1)
  if (!latest) throw new BackendError('The report could not be created. Please try again.', 502)
  const { type: _type, disclaimer: _disclaimer, maxTotal: _max, ...a } = latest.aiAssessment
  const results = new Map(r.realWorldResults.map((x) => [x.experimentId, x]))
  return {
    ...(a as unknown as ValidationReport),
    experiments: latest.aiAssessment.experiments.map((e) => {
      const res = results.get(e.id)
      return res ? { ...e, actualResult: res.actualResult, meaning: res.meaning ?? undefined, nextAction: res.nextAction ?? undefined } : e
    }),
  }
}

/** The founder's real result for one experiment, saved on the backend apart from the AI report. */
export async function recordExperiment(v: Validation, experimentId: string, result: { actualResult: string; meaning?: string; nextAction?: string }, ip?: string) {
  await call(owner(v), `validator/ideas/${v.backendId}/experiments/${encodeURIComponent(experimentId)}`, result, ip, 'PUT')
}
