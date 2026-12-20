// Server-only: system prompts, output schemas and the AI tasks.
import { z } from 'zod/v4'
import { AIError, chat, demoMode, generate, research, type Turn } from './ai'
import * as mock from './mock'
import { locationLabel, riskFromEdge, safestFirst } from './quick'
import type { BusinessPlan, FASession, Idea, Job, MarketGap, PlanOption, Portfolio, QuickProfile, ResumeData, Validation, ValidationReport } from './types'

const uid = () => Math.random().toString(36).slice(2, 10)

// ---------------------------------------------------------------- the Future Accelerator (playbook Station 3 prompt, Steps 1–6)

export function quickText(q?: QuickProfile) {
  if (!q) return ''
  const f = q.fiveU
  const lines = f
    ? [
        `❤️ U1 LOVE (what makes them happy): ${f.love}`,
        `🤝 U2 HELP (what people always come to them for): ${f.help}`,
        `🧠 U3 LEARNED (skills they earned): ${f.learned}`,
        `👁️ U4 SURVIVED (pain and battles they survived): ${f.survived || 'not shared'}`,
        `👟 U5 WALKED (their journey): ${f.walked || 'not shared'}`,
      ]
    : [
        // sessions saved before the 5 U's became text boxes
        `U1 Love: ${(q.interests ?? []).join(', ')}`,
        `U2 Help: ${(q.helps ?? []).join(', ')}`,
        `U3 Learned: ${(q.skills ?? []).join(', ')}`,
        q.lived?.length ? `U4 Survived: ${q.lived.join(', ')}` : '',
        q.walked?.length ? `U5 Walked: ${q.walked.join(', ')}` : '',
        q.extra ? `In their own words: ${q.extra}` : '',
      ]
  const where = locationLabel(q.location)
  return [...lines, where ? `City and state: ${where}` : ''].filter(Boolean).join('\n')
}

/** Everything learned so far in the conversation, in playbook order. */
export function journeyText(s: FASession) {
  const parts = [quickText(s.quick)]
  const qa = s.uaQuestions.map((qq, i) => (s.uaAnswers[i] ? `Q: ${qq}\nA: ${s.uaAnswers[i]}` : '')).filter(Boolean)
  if (qa.length) parts.push(`VALUE UNLOCK (deeper answers about U4 Survived and U5 Walked):\n${qa.join('\n')}`)
  if (s.unfairAdvantage) parts.push(s.unfairAdvantage.statement)
  const gaps = s.gaps.filter((g) => s.selectedGaps.includes(g.id))
  if (gaps.length) parts.push(`TOP 3 PAIN POINTS:\n${gaps.map((g, i) => `${i + 1}. ${g.problem} (who has it: ${g.who})`).join('\n')}`)
  return parts.join('\n\n')
}

const COUNSELOR = `You are HumanFirst: a personal career strategist, business opportunity researcher, unfair advantage evaluator and market validation advisor (HumanFirst Future Accelerator playbook).
Many visitors are students. Use simple, natural words. No hype, no jargon, no motivational filler.
- Their unfair advantage is their story: the overlap of their 5 U's (❤️ Love, 🤝 Help, 🧠 Learned, 👁️ Survived, 👟 Walked). Do not weigh all five equally: 👁️ U Survived and 👟 U Walked reveal problems they understand better than most people, so lean on them.
- Every output must be built from THIS person's own words. Never assume they share other people's experiences. Never reuse generic or template wording.
- Never invent personal experiences, skills, achievements, companies, vacancies, statistics, market sizes or customer evidence. A hypothesis is never proven demand: say "Not yet validated" when there is no evidence.
- Never mention a disability, health condition or trauma unless the visitor wrote it.
- Final check before you answer: "Could this exact output be given to someone with completely different 5 U's?" If yes, rewrite it until it clearly shows the link between their experiences, their unfair advantage and the opportunity.`

// STEP 2 · VALUE UNLOCK: 5 short questions about 👁️ Eyes and 👟 Feet
const UnlockSchema = z.object({ questions: z.array(z.string()).describe('exactly 5 short questions, one sentence each, simple words') })
export async function unlockQuestions(q: QuickProfile): Promise<string[]> {
  if (demoMode()) return mock.unlockQuestions(q)
  const out = await generate({
    system: COUNSELOR,
    schema: UnlockSchema,
    effort: 'low',
    fast: true,
    prompt: `${quickText(q)}\n\nSTEP 2 · VALUE UNLOCK. Do NOT give answers yet. Write 5 short, meaningful questions that dig deeper, mostly into their 👁️ U Survived and 👟 U Walked. Cover, in this order: (1) a real challenge they went through, (2) what they learned from it, (3) what they understand better than others because they lived it, (4) what people regularly ask them for help with, (5) what they can do differently from someone without their experience. Each question must quote or build on something they actually wrote. Let them skip anything personal.`,
  })
  return out.questions.slice(0, 5)
}

const AdvantageSchema = z.object({
  statement: z.string().describe('one simple first-person sentence that starts with "My unfair advantage is", 20-45 words: links a real skill they named to a real experience from U Survived or U Walked, then "because" and why their journey is different; nothing they did not write'),
  explanation: z.string().describe('WHY THIS IS YOUR ADVANTAGE: 2-3 short sentences, addressed as "you", showing how their 5 U\'s reveal this hidden advantage with specific evidence from their actual answers; no jobs, careers or business ideas'),
  strengths: z.array(z.string()).describe('3 short strengths, 1-3 words each'),
})
export async function unfairAdvantage(s: FASession): Promise<z.infer<typeof AdvantageSchema>> {
  if (demoMode()) return mock.advantage(s.quick!)
  const out = await generate({
    system: COUNSELOR,
    schema: AdvantageSchema,
    effort: 'low',
    fast: true,
    prompt: `${journeyText(s)}

Act as an honest career counselor helping a high school or college student see the real value already in their own life. Your ONLY job in this step is to name their genuine unfair advantage: no business ideas, job titles, career advice, action plans or motivational quotes.
STRICT HONESTY RULES:
1. Do not invent skills, experiences, achievements or activities they have not mentioned.
2. Do not assume they have built websites or apps, organized college events, managed teams, worked with clients, freelanced or run a business unless their own words say so.
3. Do not name any technology, tool or programming language (for example Next.js) unless it appears in their answers.
4. Do not upgrade what they did ("helped a friend" stays helping a friend). If they wrote little, say less.
Focus especially on U Survived and U Walked (and their 5 answers, which are about those two): they show their real-life experience and strengths. Connect a real skill from U Learned or U Love to that experience and show what makes their journey different from other students with the same skill.
Write ONE simple sentence (20-45 words) that starts with "My unfair advantage is...", which a high school student understands on first read: what they can actually do, linked to what they lived through, then "because" and why their journey makes them different. Realistic and supported by their answers; no generic motivational wording.
BAD (generic): "My unfair advantage is that I am passionate, hardworking, and good at solving problems."
BAD (invented): "My unfair advantage is building Next.js websites for clients and organizing college events" (when they never said any of that).
Then explain briefly (2-3 sentences, as "you") why this is their unfair advantage, pointing to the answers it came from.
Before answering, check: is every word supported by what they wrote? Did you add any tool or activity they never mentioned? Does it use U Survived or U Walked? Could it describe almost any student? If any check fails, rewrite. Only answer once it passes.`,
  })
  const statement = /^my unfair advantage is/i.test(out.statement.trim()) ? out.statement.trim() : `My unfair advantage is ${out.statement.trim()}`
  return { statement, explanation: out.explanation, strengths: out.strengths.slice(0, 3) }
}

// STEP 3 · WHAT THE WORLD NEEDS: 5 real problems people would pay to fix
const GapsSchema = z.object({
  problems: z.array(z.object({
    problem: z.string().describe('the problem in one line'),
    who: z.string().describe('who has it'),
    u: z.string().describe('which of their 5 U\'s makes them understand it better than most people, e.g. "👁️ U4 Survived"'),
    why: z.string().describe('personal advantage: why YOU understand this problem better than most people, one sentence addressed as "you", citing what they wrote'),
    pay: z.string().describe('willingness to pay: why this audience might pay to solve it, one short sentence; a reason to test, never claimed as proven'),
  })).describe('exactly 5, focus most on 👁️ U Survived and 👟 U Walked'),
})
export async function marketGaps(s: FASession): Promise<MarketGap[]> {
  if (demoMode()) return mock.marketGaps(s)
  const out = await generate({
    system: COUNSELOR,
    schema: GapsSchema,
    effort: 'low',
    fast: true,
    prompt: `${journeyText(s)}\n\nSTEP 3 · WHAT THE WORLD NEEDS. List 5 real, everyday problems faced right now by local people, local businesses in their city, people with a life like theirs, or specific audiences linked to their 5 U's. Each problem must connect to their own U's (mostly U Survived and U Walked). Prefer real customer problems over trendy business ideas. Do not claim demand or willingness to pay is proven.`,
  })
  return out.problems.slice(0, 5).map((p) => ({ id: uid(), problem: p.problem, who: p.who, why: p.why, uLinks: [p.u], advantage: p.why, willingnessToPay: p.pay }))
}

// STEP 4 · DUAL-PATH GENERATOR: 10 business ideas + 10 job titles, safest first
const HumanEdge = z.object({
  trust: z.number().describe('0-2'), presence: z.number().describe('0-2'), judgment: z.number().describe('0-2'),
  local: z.number().describe('0-2'), relationships: z.number().describe('0-2'),
})
const IdeaSchema = z.object({
  idea: z.string().describe('"Idea": the business idea, max 7 words'),
  oneLiner: z.string().describe('one sentence: what it is'),
  problem: z.string().describe('which of their 3 pain points it solves, one sentence'),
  solution: z.string().describe('"Solution only I can build": first person, starts with "I", max 28 words: the specific product or service THIS idea delivers to THIS audience for THIS pain point, and the one detail from their story that lets them build it. Different for every idea. Never copy the unfair advantage sentence.'),
  audience: z.string().describe('"Target audience": who would pay, in their city'),
  keywords: z.array(z.string()).describe('3-5 business keywords'),
  firstStep: z.string().describe('"First step with $0 this week": one concrete action'),
  humanEdge: HumanEdge,
})
const JobSchema = z.object({
  title: z.string().describe('"Job title": a real title they can search on LinkedIn or Indeed'),
  emerging: z.boolean().describe('true for new, emerging titles'),
  description: z.string().describe('one sentence: what the job is'),
  solution: z.string().describe('"Solution only I can build": first person, starts with "I", max 28 words: the specific problem THIS job role has that they would fix, and the one detail from their story that makes them better at it. Different for every job. Never copy the unfair advantage sentence.'),
  targetCompanies: z.array(z.string()).describe('"Target companies near my city": 2-4 employers or kinds of employers near their city; suggestions, not vacancies'),
  keywords: z.array(z.string()).describe('3-5 resume keywords'),
  portfolioStep: z.string().describe('"First step to build my portfolio this week": one concrete action'),
  humanEdge: HumanEdge,
})
const OppsSchema = z.object({
  ideas: z.array(IdeaSchema).describe('TABLE 1 · FOUNDER PATH: exactly 10 business ideas'),
  jobs: z.array(JobSchema).describe('TABLE 2 · HIRED PATH: exactly 10 job titles'),
})

const clamp = (h: z.infer<typeof HumanEdge>) =>
  Object.fromEntries(Object.entries(h).map(([k, v]) => [k, Math.max(0, Math.min(2, Math.round(Number(v) || 0)))])) as z.infer<typeof HumanEdge>
const toIdea = (i: z.infer<typeof IdeaSchema>, origin: Idea['origin'] = 'generated'): Idea => {
  const humanEdge = clamp(i.humanEdge)
  return {
    id: uid(), idea: i.idea, description: i.oneLiner, problem: i.problem, solution: i.solution, audience: i.audience,
    risk: riskFromEdge(humanEdge), keywords: i.keywords.slice(0, 5), firstStep: i.firstStep, humanEdge, origin,
  }
}
const toJob = (j: z.infer<typeof JobSchema>): Job => {
  const humanEdge = clamp(j.humanEdge)
  return {
    id: uid(), title: j.title, emerging: j.emerging, description: j.description, solution: j.solution,
    targetCompanies: j.targetCompanies.slice(0, 4), risk: riskFromEdge(humanEdge), keywords: j.keywords.slice(0, 5), portfolioStep: j.portfolioStep, humanEdge,
  }
}

const HUMAN_EDGE_RULE = `Check every idea and job with the Human Edge test: does it need human Trust, Physical presence, Judgment, Local knowledge, or long-term Relationships? Score each factor 0-2 (the more it needs, the lower the AI risk).`

/** True when the "Solution only I can build" column is a template: rows repeat each other or the advantage sentence. */
function templated(rows: { solution: string }[], advantage = '') {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()
  const adv = norm(advantage.replace(/^my unfair advantage is (that )?/i, ''))
  const seen = new Set<string>()
  let dup = 0
  for (const r of rows) {
    const k = norm(r.solution)
    if (seen.has(k) || (adv && (k.includes(adv.slice(0, 60)) || adv.includes(k)))) dup++
    seen.add(k)
  }
  return dup >= 2
}

export async function opportunities(s: FASession): Promise<{ ideas: Idea[]; jobs: Job[] }> {
  if (demoMode()) return mock.opportunities(s)
  const ask = (extra = '') => generate({
    system: `${COUNSELOR}
- ${HUMAN_EDGE_RULE}
- Every idea and job must use their approved unfair advantage and solve one of their 3 selected pain points.
- Ideas must be realistic for their experience; skip unrelated startup trends. Jobs must fit their actual skills; never suggest a job only because it is popular or trending.
- Target companies are suggestions of employers or kinds of employers near them, never claimed vacancies.
- FINAL RELEVANCE FILTER: before answering, drop any idea or job that does not use the unfair advantage, does not address a selected pain point, needs skills they do not have and cannot reasonably build, or is unrelated to their 5 U's, and replace it with a more relevant one.
- Short fields: one sentence each, plain everyday English.`,
    schema: OppsSchema,
    effort: 'low',
    fast: true,
    prompt: `${journeyText(s)}\n\nSTEP 4 · DUAL-PATH GENERATOR. Using their 5 U's, unfair advantage, city and state, and top 3 pain points, write TABLE 1 · FOUNDER PATH (10 business ideas) and TABLE 2 · HIRED PATH (10 job titles; real titles; mark new ones as Emerging). Every row's "Solution only I can build" must be specific to that row.${extra}`,
  })
  let out = await ask()
  if (templated(out.ideas, s.unfairAdvantage?.statement) || templated(out.jobs, s.unfairAdvantage?.statement)) {
    console.warn('[fa] opportunities: repeated solutions, regenerating once')
    out = await ask('\nIMPORTANT: your previous answer repeated the same "Solution only I can build" sentence (or the unfair advantage sentence) in many rows. Write a different, row-specific solution for every idea and every job.')
  }
  return { ideas: safestFirst(out.ideas.slice(0, 10).map((i) => toIdea(i))), jobs: safestFirst(out.jobs.slice(0, 10).map(toJob)) }
}

// STEP 5 · IMPROVE: Combine, Zero budget, Skeptic
const SkepticSchema = z.object({
  criticisms: z.array(z.object({ challenge: z.string().describe('one harsh but fair criticism'), response: z.string().describe('how to answer or fix it, one sentence') })).describe('exactly 3'),
})
export async function improve(s: FASession, action: 'combine' | 'zero-budget' | 'skeptic', ideaIds: string[], jobId?: string): Promise<{ idea?: Idea; criticisms?: { challenge: string; response: string }[] }> {
  const ideas = ideaIds.map((id) => s.ideas.find((i) => i.id === id)).filter(Boolean) as Idea[]
  const job = jobId ? s.jobs.find((j) => j.id === jobId) : undefined
  if (demoMode()) return mock.improve(action, ideas, job)
  if (action === 'skeptic') {
    const target = job ? `JOB: ${job.title}. ${job.solution}` : `IDEA: ${ideas[0].idea}. ${ideas[0].solution} Audience: ${ideas[0].audience}.`
    const out = await generate({
      system: COUNSELOR,
      schema: SkepticSchema,
      effort: 'low',
      fast: true,
      prompt: `${journeyText(s)}\n\n${target}\n\nSKEPTIC: act as a tough investor and a tough hiring manager and give 3 harsh criticisms of this ${job ? 'job choice' : 'idea'}, each with how to answer it.`,
    })
    return { criticisms: out.criticisms.slice(0, 3) }
  }
  const task =
    action === 'combine'
      ? `COMBINE: mix the idea "${ideas[0].idea}" (${ideas[0].solution}) with the customers of "${ideas[1].idea}" (${ideas[1].audience}) into one new business idea.`
      : `ZERO BUDGET: rewrite the idea "${ideas[0].idea}" (${ideas[0].solution}) so they can test it this weekend with $0.`
  const out = await generate({
    system: `${COUNSELOR}\n- ${HUMAN_EDGE_RULE}`,
    schema: IdeaSchema,
    effort: 'low',
    fast: true,
    prompt: `${journeyText(s)}\n\n${task}`,
  })
  return { idea: toIdea(out, action === 'combine' ? 'combine' : 'zero-budget') }
}

// ---------------------------------------------------------------- Hired path: portfolio for one job title

const PortfolioSchema = z.object({
  headline: z.string().describe('a LinkedIn-style headline for this person aiming at this job, max 15 words'),
  summary: z.string().describe('ATS professional summary that fits on 2 printed lines: EXACTLY 2 short sentences, max 30 words and 200 characters in total, no "I", no emojis; names the target role, 2-3 keywords from the job and the unfair advantage; only facts they gave'),
  skills: z.array(z.string()).describe('ATS SKILLS section: 8-12 standard keywords for this job (hard skills first, then tools, then soft skills) that this person can back up from their 5 U\'s or resume; never a skill they do not have'),
  advantagePoints: z.array(z.string()).describe('3-4 points that list out their unfair advantage for this job, each linking a U to the job'),
  moreJobs: z.array(z.object({ title: z.string().describe('a real job title'), why: z.string().describe('why it fits them, one sentence') })).describe('5 more related job titles to search for'),
  projects: z.array(z.object({
    title: z.string(),
    problem: z.string().describe('the real problem it shows they can solve'),
    build: z.string().describe('what they make or do, one or two sentences'),
    steps: z.array(z.string()).describe('3-4 steps to complete it with free tools'),
    shows: z.string().describe('which skills it proves to an employer'),
    description: z.string().describe('ATS project description that fits on 2 printed lines: max 26 words and 180 characters, starts with an action verb (e.g. Building, Designing), uses 2 keywords from the job, says what it will deliver; planned work, never claims results'),
  })).describe('3 portfolio projects they can finish in 1-4 weeks with $0'),
  skillsToBuild: z.array(z.string()).describe('4-6 skills or certificates to add, free where possible'),
  thirtyDayPlan: z.array(z.string()).describe('4 entries: Week 1 … Week 4'),
})

const listOrNone = (xs: string[]) => (xs.length ? xs.join('; ') : 'none listed')
function resumeText(r: ResumeData) {
  return [
    `Name: ${r.name || 'not listed'}${r.location ? ` | Location: ${r.location}` : ''}`,
    `Experience:\n${r.experience.map((e) => `- ${[e.title, e.organization, e.dates].filter(Boolean).join(', ')}: ${e.bullets.join(' / ')}`).join('\n') || 'none listed'}`,
    `Education:\n${r.education.map((e) => `- ${[e.degree, e.school, e.dates, e.details].filter(Boolean).join(', ')}`).join('\n') || 'none listed'}`,
    `Projects:\n${r.projects.map((x) => `- ${x.title}: ${x.description}`).join('\n') || 'none listed'}`,
    `Skills: ${listOrNone(r.skills)}`,
    `Certifications: ${listOrNone(r.certifications)}`,
    `Achievements: ${listOrNone(r.achievements)}`,
  ].join('\n')
}

export async function portfolio(s: FASession, job: Job, resume?: ResumeData): Promise<Omit<Portfolio, 'id' | 'sessionId' | 'userId' | 'jobId' | 'jobTitle' | 'createdAt' | 'aiMode'>> {
  if (demoMode()) return mock.portfolio(s, job)
  const out = await generate({
    system: `${COUNSELOR}\n- You build a starter career portfolio for this exact job title only; a different job title must get a different portfolio.\n- Projects are SUGGESTED projects to do next: realistic for them, free to do, and never described as already done. Never claim results that have not happened. Mention their existing experience only as they wrote it.
- Make it ATS-friendly: standard job-title words, the job's keywords, plain sentences, no emojis or symbols, no tables.`,
    schema: PortfolioSchema,
    effort: 'medium',
    fast: true,
    prompt: `${journeyText(s)}\n\nJOB TITLE: ${job.title}${job.emerging ? ' (Emerging)' : ''}\nSolution only I can build: ${job.solution}\nTarget companies near my city: ${job.targetCompanies.join(', ')}\nResume keywords: ${job.keywords.join(', ')}${resume ? `\n\nTHEIR RESUME (read from the PDF they uploaded; these are real facts, use them):\n${resumeText(resume)}` : ''}\n\nCreate their ATS-friendly portfolio for this job: a 2-sentence summary, skills, their unfair advantage, 5 more jobs to look at, and 3 portfolio projects with 2-line descriptions.${resume ? ' Use the resume for their real experience, skills and education. Never add facts that are not in the resume or their answers.' : ''}`,
  })
  return {
    ...out,
    advantagePoints: out.advantagePoints.slice(0, 4),
    moreJobs: out.moreJobs.slice(0, 5),
    projects: out.projects.slice(0, 3),
    skills: out.skills.slice(0, 12),
    skillsToBuild: out.skillsToBuild.slice(0, 6),
    thirtyDayPlan: out.thirtyDayPlan.slice(0, 4),
  }
}

// ---------------------------------------------------------------- Hired path: read an uploaded resume PDF

const ResumeSchema = z.object({
  name: z.string().describe('full name as written, or ""'),
  email: z.string().describe('email as written, or ""'),
  phone: z.string().describe('phone as written, or ""'),
  location: z.string().describe('city/state/country as written, or ""'),
  links: z.array(z.string()).describe('LinkedIn, GitHub, portfolio or website URLs as written'),
  experience: z.array(z.object({
    title: z.string(), organization: z.string(), location: z.string(), dates: z.string(),
    bullets: z.array(z.string()).describe('the responsibilities and results exactly as written; may trim to max 4, never add'),
  })).describe('jobs, internships, volunteering and freelance work, newest first'),
  education: z.array(z.object({ degree: z.string(), school: z.string(), dates: z.string(), details: z.string().describe('grade, major or coursework as written, or ""') })),
  projects: z.array(z.object({ title: z.string(), description: z.string().describe('one or two lines, as written') })),
  skills: z.array(z.string()).describe('skills and tools as listed'),
  certifications: z.array(z.string()),
  achievements: z.array(z.string()).describe('awards, honours and achievements as written'),
  languages: z.array(z.string()),
})

/** "Upload resume": read the PDF and copy its details. Nothing is guessed or improved. */
export async function readResume(pdfBase64: string): Promise<ResumeData> {
  if (demoMode()) throw new AIError('Reading a resume needs the AI to be set up on this server.', 503)
  const out = await generate({
    system: 'You read resumes for an application form. Copy facts exactly as they appear in the PDF. Never add, guess, improve or translate facts. Use "" or an empty list when something is not in the resume.',
    schema: ResumeSchema,
    effort: 'low',
    fast: true,
    files: [{ mimeType: 'application/pdf', data: pdfBase64 }],
    prompt: 'Read this resume PDF and fill in every field from it.',
  })
  const cap = (xs: string[], n: number) => xs.map((x) => x.trim()).filter(Boolean).slice(0, n)
  return {
    ...out,
    links: cap(out.links, 5),
    experience: out.experience.slice(0, 8).map((e) => ({ ...e, bullets: cap(e.bullets, 4) })),
    education: out.education.slice(0, 5),
    projects: out.projects.slice(0, 5),
    skills: cap(out.skills, 25),
    certifications: cap(out.certifications, 10),
    achievements: cap(out.achievements, 8),
    languages: cap(out.languages, 6),
  }
}

// ---------------------------------------------------------------- Hired path: the business plan for an interview

const PlanOptionsSchema = z.object({
  options: z.array(z.object({
    problem: z.string().describe('a real problem companies hiring for this job commonly have, one sentence, no invented statistics'),
    solution: z.string().describe('how this person would solve it starting on day one, first person, one sentence, using their unfair advantage'),
  })).describe('exactly 3, each a different kind of problem'),
})

/** Three answers to "The problem I'd pitch to solve in my interview", based on the visitor's unfair advantage. */
export async function planOptions(q: QuickProfile | undefined, advantage: string, job: Job): Promise<PlanOption[]> {
  if (demoMode()) return mock.planOptions(job, advantage)
  const out = await generate({
    system: `${COUNSELOR}
- The playbook's interview pitch: "If I apply as a ___ at ___, this is the problem I'll solve starting on day one."
- Suggest problems an employer would recognise and pay someone in this job to fix.`,
    schema: PlanOptionsSchema,
    effort: 'low',
    fast: true,
    prompt: `${quickText(q)}\n${advantage}\n\nJob title: ${job.title}\nWhat they bring: ${job.solution}\nTarget companies: ${job.targetCompanies.join(', ')}\n\nSuggest 3 problems they could pitch to solve in their interview for this job.`,
  })
  return out.options.slice(0, 3)
}

const PlanSchema = z.object({
  headline: z.string().describe('a title for the plan, max 12 words'),
  problem: z.string().describe('the problem, 2 sentences, written for a hiring manager'),
  solution: z.string().describe('the solution, 2-3 sentences, first person'),
  whyMe: z.string().describe('why this person is the one to do it, 2 sentences, from their unfair advantage, first person'),
  days30: z.string().describe('first 30 days: what they do, one or two sentences'),
  days60: z.string().describe('days 31-60, one or two sentences'),
  days90: z.string().describe('days 61-90, one or two sentences'),
  measures: z.array(z.string()).describe('3 ways to measure success, without invented numbers or company facts'),
  resumeTitle: z.string().describe('a one-line project title for the Projects section of a resume'),
  resumeBullets: z.array(z.string()).describe('3 resume bullet points that start with a strong verb; describe the plan, never claim results that have not happened'),
})

export async function businessPlan(q: QuickProfile | undefined, advantage: string, job: Job, company: string, chosen: PlanOption): Promise<BusinessPlan['plan']> {
  if (demoMode()) return mock.businessPlan(job, company, chosen, advantage)
  const out = await generate({
    system: `${COUNSELOR}
- You write a one-page day-one business plan the visitor can add to their resume and bring to an interview.
- Be specific to the job and company type. Never invent facts about the company, numbers or results.`,
    schema: PlanSchema,
    effort: 'medium',
    fast: true,
    prompt: `${quickText(q)}\n${advantage}\n\nJob title: ${job.title}\nCompany: ${company}\nThe problem I'd pitch to solve in my interview: ${chosen.problem}\nMy solution: ${chosen.solution}\n\nWrite the business plan.`,
  })
  return {
    ...out,
    interviewPitch: `If I apply as a ${job.title} at ${company}, this is the problem I'll solve starting on day one: ${chosen.problem.replace(/\.$/, '')}.`,
    measures: out.measures.slice(0, 3),
    resumeBullets: out.resumeBullets.slice(0, 3),
  }
}

// ---------------------------------------------------------------- validator
const VALIDATOR_SYSTEM = `You are the HumanFirst Business Advisor inside the HumanFirst AI Business Idea Validator.
You are a critical business mentor, not a cheerleader. Your goal is to help the founder make a better decision before investing money, time or effort.
- Be honest and specific. Explain your reasoning.
- Ask ONE or TWO focused follow-up questions at a time when important information is missing (problem, who pays, current alternatives, differentiation, launch location, local vs national, founder skills/resources).
- Challenge assumptions; name the reasons the idea could fail and what would improve it.
- Never invent competitors, market sizes, customer evidence, statistics or sources. If you don't know, say so and say how to find out.
- Distinguish verified facts, estimates and assumptions.
- AI analysis cannot prove demand. Always point toward real-world tests (customer interviews, landing page, pre-orders, pilots).
- Keep replies under 180 words, plain text, short paragraphs or "-" bullets. No markdown headings.`

export function validationContext(v: Validation, s?: FASession | null) {
  const parts = [`BUSINESS IDEA: ${v.title}\n${v.description}${v.url ? `\nExisting website/product: ${v.url}` : ''}`]
  if (s) {
    if (s.unfairAdvantage) parts.push(`FOUNDER'S UNFAIR ADVANTAGE: ${s.unfairAdvantage.statement}`)
    if (s.location && locationLabel(s.location)) parts.push(`FOUNDER LOCATION: ${locationLabel(s.location)}`)
    if (s.quick) parts.push(`FOUNDER PROFILE:\n${quickText(s.quick)}`)
    const idea = s.ideas.find((i) => i.id === v.ideaId)
    if (idea) parts.push(`ORIGINAL GENERATED IDEA DETAILS: ${JSON.stringify(idea)}`)
  }
  return parts.join('\n\n')
}

export async function advisorReply(v: Validation, s: FASession | null): Promise<string> {
  if (demoMode()) return mock.advisorReply(v)
  const history: Turn[] = v.messages.map((m) => ({ role: m.role, content: m.content }))
  history[0] = { role: 'user', content: `${validationContext(v, s)}\n\n---\n${history[0]?.content ?? 'Please start the validation.'}` }
  return chat(VALIDATOR_SYSTEM, history)
}

const ScoreItemSchema = z.object({
  key: z.string(), label: z.string(), weight: z.number(), score: z.number(),
  reason: z.string(), evidence: z.string(), missing: z.string(), improvement: z.string(),
})
const ReportSchema = z.object({
  summary: z.string(),
  problem: z.string(),
  idealCustomer: z.string(),
  demand: z.string(),
  marketSize: z.object({ tam: z.string(), sam: z.string(), som: z.string(), assumptions: z.string() }),
  competitors: z.array(z.object({ name: z.string(), type: z.enum(['Direct', 'Indirect', 'Alternative']), notes: z.string(), verified: z.boolean() })),
  marketGaps: z.array(z.string()),
  valueProposition: z.string(),
  businessModel: z.string(),
  revenue: z.string(),
  costs: z.string(),
  failureRisks: z.array(z.object({ risk: z.string(), why: z.string(), severity: z.enum(['Low', 'Medium', 'High']), evidence: z.string(), mitigation: z.string() })),
  successStrategies: z.array(z.string()),
  pivots: z.array(z.string()),
  scorecard: z.array(ScoreItemSchema),
  recommendationReason: z.string(),
  verifiedFacts: z.array(z.string()),
  assumptions: z.array(z.string()),
  missingInfo: z.array(z.string()),
  mvp: z.string(),
  requirements: z.array(z.string()).describe('what the founder needs to start: skills, tools, money, licences or permits, people; 5-8 short items'),
  sevenDayPlan: z.array(z.string()),
  thirtyDayPlan: z.array(z.string()),
  interviewQuestions: z.array(z.string()),
  experiments: z.array(z.object({ experiment: z.string(), hypothesis: z.string(), audience: z.string(), action: z.string(), expectedEvidence: z.string() })),
  nextSteps: z.array(z.string()),
})

export const SCORE_DIMENSIONS = [
  { key: 'fit', label: 'Problem–Solution Fit', weight: 10 },
  { key: 'pain', label: 'Customer Pain Point', weight: 10 },
  { key: 'demand', label: 'Market Demand', weight: 10 },
  { key: 'customer', label: 'Target Customer Clarity', weight: 10 },
  { key: 'competition', label: 'Competition and Differentiation', weight: 10 },
  { key: 'revenue', label: 'Revenue Model', weight: 10 },
  { key: 'feasibility', label: 'Technical and Operational Feasibility', weight: 10 },
  { key: 'acquisition', label: 'Customer Acquisition', weight: 10 },
  { key: 'risk', label: 'Business and AI Risks', weight: 10 },
  { key: 'readiness', label: 'Founder Readiness and Execution', weight: 10 },
]

export function recommend(total: number): ValidationReport['recommendation'] {
  if (total >= 70) return 'GO'
  if (total >= 50) return 'CONDITIONAL GO'
  return 'NO-GO'
}

function normaliseScorecard(items: z.infer<typeof ScoreItemSchema>[]) {
  return SCORE_DIMENSIONS.map((d) => {
    const found = items.find((i) => i.key === d.key) ?? items.find((i) => i.label.toLowerCase().startsWith(d.label.toLowerCase().slice(0, 8)))
    const score = Math.max(0, Math.min(d.weight, Math.round(found?.score ?? 0)))
    return {
      ...d,
      score,
      reason: found?.reason ?? 'Not assessed.',
      evidence: found?.evidence ?? '',
      missing: found?.missing ?? '',
      improvement: found?.improvement ?? '',
    }
  })
}

export async function validationReport(v: Validation, s: FASession | null): Promise<ValidationReport> {
  if (demoMode()) return mock.validationReport(v, s)
  const ctx = validationContext(v, s)
  const convo = v.messages.map((m) => `${m.role === 'user' ? 'FOUNDER' : 'ADVISOR'}: ${m.content}`).join('\n')
  const prior = v.versions.at(-1)?.report
  const experimentResults = prior?.experiments.filter((e) => e.actualResult)
  const loc = locationLabel(s?.location) || 'the founder\'s market'

  const found = await research(
    'You are a market research analyst. Use web search to find current, reliable information. Report only what sources say, with the source for each fact. If you cannot find something, say "not found". Never estimate in place of a source.',
    `Research this business idea for ${loc}:\n${v.title}\n${v.description}\n\nFind: (1) direct and indirect competitors or alternatives with their pricing/positioning, (2) evidence of demand (search trends, forums, reports), (3) any credible market-size figures with source and year, (4) regulatory or licensing issues. Keep notes concise with the URL after each fact.`,
  )

  const out = await generate({
    system: VALIDATOR_SYSTEM.replace('Keep replies under 180 words, plain text, short paragraphs or "-" bullets. No markdown headings.', 'Return the full structured report.'),
    schema: ReportSchema,
    effort: 'high',
    prompt: `${ctx}

ADVISOR CONVERSATION SO FAR:
${convo || '(none)'}

WEB RESEARCH NOTES (${found.sources.length} sources, researched ${new Date().toISOString().slice(0, 10)}):
${found.notes || 'Research could not be completed. Treat ALL market facts as unverified and say so.'}
${experimentResults?.length ? `\nREAL-WORLD EXPERIMENT RESULTS FROM THE FOUNDER (weigh these above AI assumptions):\n${experimentResults.map((e) => `- ${e.experiment}: ${e.actualResult}`).join('\n')}` : ''}

Write the Business Idea Validation Report.
- verifiedFacts: ONLY facts that appear in the research notes, each ending with its source URL in brackets.
- competitors: verified=true only if the competitor appears in the research notes.
- marketSize: TAM/SAM/SOM only if supported by a sourced figure; otherwise write "Not enough reliable data" and explain how to estimate it.
- Every evidence field: cite the research note or founder answer it comes from; if there is none, write "Not yet validated".
- Scorecard: one item per dimension using these keys and weights, score 0..weight: ${SCORE_DIMENSIONS.map((d) => `${d.key}=${d.label} (${d.weight})`).join('; ')}. Be strict: missing evidence lowers the score. Customer Pain Point = how painful, frequent and urgent the problem is for the customer, shown by what they already spend, lose or do to cope.
- failureRisks: the 4-6 most serious reasons this could fail.
- pivots: how to improve or redirect the idea if weak.
- experiments: 4-6 practical real-world validation experiments (interviews, landing page, waitlist, manual pilot, willingness-to-pay test, pre-orders).
- interviewQuestions: 6-8 non-leading customer interview questions.
- requirements: what they need to start (skills, tools, money, licences or permits, people), simple words.
- sevenDayPlan: 7 entries (Day 1 … Day 7). thirtyDayPlan: 4 entries (Week 1 … Week 4).
- recommendationReason: explain the overall verdict; it is an AI-assisted preliminary assessment, not proof of demand.`,
  })

  const scorecard = normaliseScorecard(out.scorecard)
  const total = scorecard.reduce((a, b) => a + b.score, 0)
  return {
    ...out,
    scorecard,
    total,
    recommendation: recommend(total),
    experiments: out.experiments.map((e) => ({ ...e, id: uid() })),
    sources: found.sources,
    researchedAt: new Date().toISOString(),
  }
}
