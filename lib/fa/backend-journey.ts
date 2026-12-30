// Server-only: runs every Future Accelerator AI step on the Human First Backend
// and maps its results onto the FASession the screens already render.
import { AIError } from './http'
import { aiAllowance } from './auth'
import { backendConfigured, backendFetch, userAssertion } from './backend'
import { safestFirst } from './quick'
import type { BusinessPlan, FASession, FiveU, Idea, Job, MarketGap, PlanOption, Portfolio, Risk, Validation, ValidationReport } from './types'

/** Every AI step runs on the Human First Backend; the website keeps no AI of its own. */
export function requireBackend() {
  if (!backendConfigured()) throw new BackendError('The AI service is not set up on this server yet (BACKEND_URL is missing).', 503, 'BACKEND_NOT_CONFIGURED')
}

type Loc = { city: string; state: string; country: string }
type BackendJob = {
  id: string; verified: boolean; label: string; sourceName: string | null; sourceUrl: string | null; title: string; company: string | null
  description: string | null; whyFit: string | null; risk: Risk | null; keywords: string[]; firstStep: string | null
  employerTypes?: string[]; emerging?: boolean
}
type BackendIdea = {
  id: string; title: string; problem: string; solution: string; audience: string; risk: Risk; whyFit: string | null
  assumptions: string[]; evidence: { claim: string; url: string; title: string }[]
  keywords?: string[]; firstStep?: string | null
}

/** A claim that shows money changing hands (a price, fee, spending or paid service): only these explain "why they'd pay". */
const PAY_SIGNAL = /[$₹€£]\s?\d|\b\d[\d,.]*\s?(dollars|rupees|usd|inr)\b|\b(price[sd]?|pricing|fees?|charges?|charging|cost[s]?|pays?|paid|paying|spend[s]?|spent|spending|rates?|per (hour|month|session|class)|subscriptions?|retainers?|tuition|revenue|sales|sold|earn(s|ed)?|income)\b/i

/** An AIError, so the existing route error handling shows the message with the backend's status. */
export class BackendError extends AIError {
  constructor(message: string, status: number, readonly code?: string) {
    super(message, status)
  }
}

/**
 * The backend user for this journey: the session, so the results stay reachable when the visitor
 * signs in half-way (the portfolio and validator need an account). The AI allowance is separate: it
 * belongs to the person (see aiAllowance), so starting a new journey does not reset it.
 */
function subject(s: Pick<FASession, 'id'>) {
  return { id: `fa_${s.id}` }
}

async function call<T>(s: Pick<FASession, 'id'>, path: string, body: unknown, clientIp?: string, method: 'POST' | 'PUT' = 'POST'): Promise<T> {
  const allowance = await aiAllowance(s.id)
  let res: Response
  try {
    res = await backendFetch(path, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${userAssertion(subject(s), clientIp, allowance)}` },
      body: JSON.stringify(body),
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

/** "U SURVIVED: You know…" → the U that helps them see this problem, and why. */
const U_ICON: Record<string, string> = { LOVE: '❤️', HELP: '🤝', LEARNED: '🧠', SURVIVED: '👁️', WALKED: '👟' }
function splitU(whyFit: string | null) {
  const m = whyFit?.match(/^U (LOVE|HELP|LEARNED|SURVIVED|WALKED)\s*:\s*([\s\S]+)$/)
  return m ? { u: `${U_ICON[m[1]]} U ${m[1]}`, why: m[2] } : { u: undefined, why: whyFit ?? undefined }
}

function toIdea(o: BackendIdea): Idea {
  const firstAssumption = o.assumptions[0]
  // Older backend rows have no first step: then the cheapest move is to test the biggest untested assumption.
  const firstStep = o.firstStep || (firstAssumption ? `Talk to 5 people this week to check: ${firstAssumption}` : 'Talk to five people who have this problem this week.')
  return {
    id: shortId('bi_', o.id),
    backendId: o.id,
    idea: o.title,
    description: o.problem,
    problem: o.problem,
    solution: o.solution,
    audience: o.audience,
    risk: o.risk,
    keywords: o.keywords ?? [],
    firstStep,
    humanEdge: { trust: 0, presence: 0, judgment: 0, local: 0, relationships: 0 }, // not rated by the backend; risk comes from the backend
    whyYou: splitU(o.whyFit).why,
    origin: 'generated',
    evidence: o.evidence,
    assumptions: o.assumptions,
  }
}

const discover = (s: FASession, loc: Loc, ip?: string, more?: { notes: string; painPoints: string[]; count: number }) =>
  withPrereq(
    () => call<{ opportunities: BackendIdea[] }>(s, 'business/discover', { location: toLocation(loc), ...(more ? { constraints: { notes: more.notes }, painPoints: more.painPoints, count: more.count } : {}) }, ip),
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
  const gaps = ideas.map((i, n) => ({
    id: i.id,
    problem: i.problem,
    who: i.audience,
    why: i.whyYou ?? '',
    uLinks: [splitU(r.opportunities[n].whyFit).u].filter((u): u is string => !!u),
    advantage: '',
    willingnessToPay: payProof(i.evidence),
  }))
  return { gaps, ideas }
}

/** "Why they'd pay": the first source-backed claim that shows people paying; nothing when no source shows it. */
function payProof(evidence: Idea['evidence']): string {
  const e = evidence?.find((x) => PAY_SIGNAL.test(x.claim))
  return e ? `${e.claim} (source: ${e.title || e.url})` : ''
}

function toJob(j: BackendJob, roleRisk: Map<string, Risk>): Job {
  // A live listing is not rated itself; it carries the rating of the suggested role it was found for.
  const matched = j.whyFit?.match(/suggested role "(.+)"/)?.[1]
  return {
    id: shortId('bj_', j.id),
    backendId: j.id,
    title: j.title,
    emerging: !!j.emerging,
    description: j.verified ? `${j.label}${j.description ? `: ${j.description}` : ''}` : j.whyFit ?? '',
    solution: j.whyFit ?? '',
    // A live listing names its company; an AI-suggested role has kinds of employers only, never invented names.
    targetCompanies: j.company ? [j.company] : j.employerTypes ?? [],
    risk: j.risk ?? (matched ? roleRisk.get(matched) : undefined) ?? 'Neutral',
    keywords: j.keywords ?? [],
    portfolioStep: j.firstStep ?? '',
    humanEdge: { trust: 0, presence: 0, judgment: 0, local: 0, relationships: 0 },
    verified: j.verified,
    sourceUrl: j.sourceUrl ?? undefined,
    sourceName: j.sourceName ?? undefined,
  }
}

/**
 * Step 4: 10 business ideas and 10 job titles, every one for a problem the person picked: AI-suggested roles, plus live listings when a jobs source is connected.
 */
export async function opportunities(s: FASession, loc: Loc, ip?: string): Promise<{ ideas: Idea[]; jobs: Job[]; notice?: string }> {
  const kept = s.backendIdeas ?? []
  const picked = s.selectedGaps.map((id) => kept.find((i) => i.id === id)).filter(Boolean) as Idea[]
  // The ideas behind the picked problems, plus new ones for those problems (their own included) to make 10.
  const chosen = s.gaps.filter((g) => s.selectedGaps.includes(g.id))
  const short = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t)
  const notes = `Give NEW ideas only. Do not repeat these existing ideas: ${short(kept.map((i) => i.idea).join('; '), 250)}`
  const painPoints = chosen.map((g) => `${short(g.problem, 300)}${g.who ? ` (who has it: ${short(g.who, 150)})` : ''}`)
  // Ideas and job titles do not depend on each other, so they are found at the same time.
  const [found, jobsRes] = await Promise.all([
    chosen.length ? discover(s, loc, ip, { notes: short(notes, 1000), painPoints, count: Math.max(5, 10 - picked.length) }) : null,
    withPrereq(
      () => call<{ verified: BackendJob[]; aiSuggested: BackendJob[]; notice: string | null }>(s, 'jobs/discover', { location: toLocation(loc), painPoints }, ip),
      () => advantage(s, ip),
    ),
  ])
  const extra = (found?.opportunities ?? []).map(toIdea)
  const rest = kept.filter((i) => !picked.includes(i))
  // Keep the first of each title. Ideas for problems they did not pick are only used if there are fewer than 10.
  const seen = new Set<string>()
  const ideas = [...picked, ...extra, ...rest].filter((i) => {
    const key = i.idea.trim().toLowerCase()
    return !seen.has(key) && !!seen.add(key)
  }).slice(0, 10)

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

// ---------------------------------------------------------------- Improve and the interview business plan

/** Runs a coaching call; if the backend has no unfair advantage for this visitor yet, rebuilds it once first. */
const coach = <T>(s: FASession, path: string, body: unknown, ip?: string) => withPrereq(() => call<T>(s, path, body, ip), () => advantage(s, ip))

const ideaIn = (i: Idea) => ({ title: i.idea, solution: i.solution || undefined, audience: i.audience || undefined, problem: i.problem || undefined })
const jobIn = (j: Job) => ({ title: j.title, solution: j.solution || undefined, companies: j.targetCompanies.slice(0, 6) })
const painPoints = (s: FASession) => s.gaps.filter((g) => s.selectedGaps.includes(g.id)).map((g) => `${g.problem} (who has it: ${g.who})`.slice(0, 400))

type BackendNewIdea = { title: string; oneLiner: string; problem: string; solution: string; audience: string; keywords: string[]; firstStep: string; risk: Risk }

/** Step 5 Improve: Combine two ideas, a $0 version of one, or a Skeptic review of an idea or job. */
export async function improve(s: FASession, action: 'combine' | 'zero-budget' | 'skeptic', ideaIds: string[], jobId?: string, ip?: string): Promise<{ idea?: Idea; criticisms?: { challenge: string; response: string }[] }> {
  const ideas = ideaIds.map((id) => s.ideas.find((i) => i.id === id)).filter(Boolean) as Idea[]
  const job = jobId ? s.jobs.find((j) => j.id === jobId) : undefined
  const body =
    action === 'skeptic'
      ? { action, ideas: job ? [] : ideas.slice(0, 1).map(ideaIn), ...(job ? { job: jobIn(job) } : {}), painPoints: painPoints(s) }
      : { action, ideas: ideas.slice(0, action === 'combine' ? 2 : 1).map(ideaIn), painPoints: painPoints(s) }
  const r = await coach<{ idea?: BackendNewIdea; criticisms?: { challenge: string; response: string }[] }>(s, 'ideas/improve', body, ip)
  if (r.criticisms) return { criticisms: r.criticisms }
  const n = r.idea!
  return {
    idea: {
      id: `im_${Math.random().toString(36).slice(2, 12)}`,
      idea: n.title, description: n.oneLiner, problem: n.problem, solution: n.solution, audience: n.audience,
      risk: n.risk, keywords: n.keywords.slice(0, 5), firstStep: n.firstStep,
      humanEdge: { trust: 0, presence: 0, judgment: 0, local: 0, relationships: 0 }, // risk comes from the backend
      origin: action === 'combine' ? 'combine' : 'zero-budget',
    },
  }
}

/** Three answers to "The problem I'd pitch to solve in my interview" for this job. */
export async function planOptions(s: FASession, job: Job, ip?: string): Promise<PlanOption[]> {
  const r = await coach<{ options: PlanOption[] }>(s, 'plan/options', { job: jobIn(job) }, ip)
  return r.options.slice(0, 3)
}

/** The one-page day-one business plan for the interview. */
export async function businessPlan(s: FASession, job: Job, company: string, chosen: PlanOption, ip?: string): Promise<BusinessPlan['plan']> {
  return coach<BusinessPlan['plan']>(s, 'plan/generate', { job: jobIn(job), company, problem: chosen.problem, solution: chosen.solution }, ip)
}
