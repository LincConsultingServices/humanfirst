// PDF export used in two places: the browser (Download PDF saves the file to the device)
// and the server (the same PDF is attached to report emails). Real, selectable-text PDFs.
// Uses HumanFirst colours: black header band, gold #D4A017 accents, Helvetica (built in to PDF).
import type { jsPDF as JsPDF } from 'jspdf'
import { scoreVerdict } from './quick'
import { shortSources } from './cite'
import type { BusinessPlan, FASession, Portfolio, Validation, ValidationReport } from './types'

type Profile = { fullName?: string; institution?: string; status?: string } | null | undefined

const GOLD: [number, number, number] = [212, 160, 23]
const GOLD_DARK: [number, number, number] = [154, 116, 16]
const INK: [number, number, number] = [17, 17, 17]
const MUTED: [number, number, number] = [110, 110, 110]
const RULE: [number, number, number] = [220, 220, 220]

// Built-in PDF fonts only cover Western European characters. Map common symbols and drop the rest
// (emoji etc.) instead of printing garbled glyphs.
function clean(t: unknown): string {
  return String(t ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/–/g, '-')
    .replace(/—/g, ' - ')
    .replace(/…/g, '...')
    .replace(/[•·]/g, '-')
    .replace(/→/g, '->')
    .replace(/[✓✅]/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

const slug = (t: string) => clean(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'report'

class Writer {
  doc: JsPDF
  y = 0
  readonly m = 48
  readonly w: number
  readonly h: number
  constructor(doc: JsPDF, private footer: string) {
    this.doc = doc
    this.w = doc.internal.pageSize.getWidth()
    this.h = doc.internal.pageSize.getHeight()
  }
  get width() {
    return this.w - this.m * 2
  }
  ensure(space: number) {
    if (this.y + space > this.h - 56) {
      this.doc.addPage()
      this.y = this.m
    }
  }
  band(eyebrow: string, title: string, sub?: string) {
    const d = this.doc
    d.setFillColor(0, 0, 0)
    d.rect(0, 0, this.w, 118, 'F')
    d.setFont('helvetica', 'bold')
    d.setFontSize(9)
    d.setTextColor(...GOLD)
    d.text(clean(eyebrow).toUpperCase(), this.m, 40, { charSpace: 1.5 })
    d.setFontSize(24)
    d.setTextColor(255, 255, 255)
    const lines = d.splitTextToSize(clean(title), this.width).slice(0, 2)
    d.text(lines, this.m, 70)
    this.y = 138
    if (sub) this.para(sub, { size: 10, color: MUTED })
  }
  heading(t: string, color?: [number, number, number]) {
    this.ensure(40)
    this.y += 10
    const d = this.doc
    d.setFont('helvetica', 'bold')
    d.setFontSize(10)
    d.setTextColor(...(color ?? GOLD_DARK))
    d.text(clean(t).toUpperCase(), this.m, this.y, { charSpace: 1 })
    this.y += 6
    d.setDrawColor(...(color ?? GOLD))
    d.setLineWidth(1.2)
    d.line(this.m, this.y, this.m + 36, this.y)
    this.y += 14
  }
  para(t: unknown, o: { size?: number; bold?: boolean; color?: [number, number, number]; indent?: number; gap?: number } = {}) {
    const text = clean(t)
    if (!text) return
    const d = this.doc
    const size = o.size ?? 10.5
    const lh = size * 1.4
    d.setFont('helvetica', o.bold ? 'bold' : 'normal')
    d.setFontSize(size)
    d.setTextColor(...(o.color ?? INK))
    const x = this.m + (o.indent ?? 0)
    for (const line of d.splitTextToSize(text, this.width - (o.indent ?? 0)) as string[]) {
      this.ensure(lh)
      d.text(line, x, this.y)
      this.y += lh
    }
    this.y += o.gap ?? 4
  }
  kv(k: string, v: unknown) {
    const val = Array.isArray(v) ? v.map(clean).filter(Boolean).join(', ') : clean(v)
    if (!val) return
    this.para(k.toUpperCase(), { size: 7.5, bold: true, color: MUTED, gap: 0 })
    this.para(val, { gap: 6 })
  }
  bullets(items: unknown[], ordered = false) {
    const list = items.map(clean).filter(Boolean)
    if (!list.length) return this.para('None recorded.', { color: MUTED })
    list.forEach((it, i) => {
      const d = this.doc
      this.ensure(15)
      d.setFont('helvetica', 'bold')
      d.setFontSize(10.5)
      d.setTextColor(...GOLD_DARK)
      d.text(ordered ? `${i + 1}.` : '-', this.m + 2, this.y)
      this.para(it, { indent: 16, gap: 2 })
    })
    this.y += 4
  }
  bar(label: string, score: number, max: number) {
    const d = this.doc
    this.ensure(26)
    d.setFont('helvetica', 'normal')
    d.setFontSize(10)
    d.setTextColor(...INK)
    d.text(clean(label), this.m, this.y)
    d.setFont('helvetica', 'bold')
    d.text(`${score}/${max}`, this.m + this.width, this.y, { align: 'right' })
    this.y += 6
    d.setFillColor(235, 235, 235)
    d.rect(this.m, this.y, this.width, 4, 'F')
    d.setFillColor(...GOLD)
    d.rect(this.m, this.y, this.width * Math.max(0, Math.min(1, score / max)), 4, 'F')
    this.y += 14
  }
  rule() {
    this.ensure(12)
    this.doc.setDrawColor(...RULE)
    this.doc.setLineWidth(0.5)
    this.doc.line(this.m, this.y, this.m + this.width, this.y)
    this.y += 12
  }
  link(text: string, url: string) {
    const d = this.doc
    this.ensure(14)
    d.setFont('helvetica', 'normal')
    d.setFontSize(9)
    d.setTextColor(...GOLD_DARK)
    const t = (d.splitTextToSize(clean(text) || url, this.width) as string[])[0]
    d.textWithLink(t, this.m, this.y, { url })
    this.y += 11
    d.setTextColor(...MUTED)
    d.setFontSize(7.5)
    d.text((d.splitTextToSize(url, this.width) as string[])[0], this.m, this.y)
    this.y += 13
  }
  finish(): JsPDF {
    const d = this.doc
    const n = d.getNumberOfPages()
    for (let i = 1; i <= n; i++) {
      d.setPage(i)
      d.setDrawColor(...GOLD)
      d.setLineWidth(0.8)
      d.line(this.m, this.h - 40, this.w - this.m, this.h - 40)
      d.setFont('helvetica', 'normal')
      d.setFontSize(8)
      d.setTextColor(...MUTED)
      d.text(clean(this.footer), this.m, this.h - 26)
      d.text(`Page ${i} of ${n}`, this.w - this.m, this.h - 26, { align: 'right' })
    }
    return d
  }
}

async function newWriter(footer: string, title: string) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  doc.setProperties({ title: clean(title), author: 'HumanFirst by KK', creator: 'humanfirstbykk.com' })
  return new Writer(doc, footer)
}

const DISCLAIMER =
  'This score is an AI-assisted preliminary assessment, not proof of market demand or a guarantee of commercial success. Verified facts come from the listed sources; everything else is an estimate or assumption to test with real customers.'

async function renderValidationPdf(v: Validation, versionNumber?: number | null) {
  const version = versionNumber ? v.versions.find((x) => x.version === versionNumber) : v.versions.at(-1)
  if (!version) throw new Error('This idea has no validation report yet.')
  const r: ValidationReport = shortSources(version.report)
  const w = await newWriter('humanfirstbykk.com  -  Business Idea Validation Report', `Validation Report - ${version.title}`)

  w.band('HumanFirst - Business Idea Validation Report', version.title)
  w.para(version.description, { color: MUTED })
  w.para(`Version ${version.version} - ${new Date(version.at).toLocaleDateString()}${v.aiMode === 'demo' ? ' - Demo mode' : ''}`, { size: 8.5, color: MUTED, gap: 10 })

  // Score box
  w.ensure(110)
  const d = w.doc
  const top = w.y
  d.setDrawColor(...GOLD)
  d.setLineWidth(1.2)
  d.roundedRect(w.m, top, w.width, 74, 6, 6, 'S')
  d.setFont('helvetica', 'bold')
  d.setFontSize(8)
  d.setTextColor(...MUTED)
  d.text('BUSINESS IDEA SCORE', w.m + 16, top + 20, { charSpace: 1 })
  d.setFontSize(34)
  d.setTextColor(...INK)
  d.text(String(r.total), w.m + 16, top + 56)
  const sw = d.getTextWidth(String(r.total))
  d.setFontSize(14)
  d.setTextColor(...MUTED)
  d.text('/100', w.m + 20 + sw, top + 56)
  const rec = r.recommendation
  d.setFontSize(13)
  const rw = d.getTextWidth(rec) + 28
  const rx = w.m + w.width - rw - 16
  if (rec === 'GO') {
    d.setFillColor(...GOLD)
    d.roundedRect(rx, top + 26, rw, 28, 3, 3, 'F')
    d.setTextColor(0, 0, 0)
  } else {
    d.setDrawColor(...(rec === 'NO-GO' ? ([255, 107, 53] as [number, number, number]) : GOLD))
    d.setLineWidth(1.5)
    d.roundedRect(rx, top + 26, rw, 28, 3, 3, 'S')
    d.setTextColor(...(rec === 'NO-GO' ? ([200, 70, 20] as [number, number, number]) : GOLD_DARK))
  }
  d.text(rec, rx + 14, top + 45)
  w.y = top + 92
  const verdict = scoreVerdict(r.total)
  w.para(`${verdict.label} IDEA - ${verdict.meaning}`, { bold: true })
  w.para(r.recommendationReason)
  w.para(DISCLAIMER, { size: 8, color: MUTED, gap: 8 })

  w.heading('100-point scorecard')
  for (const s of r.scorecard) {
    w.bar(s.label, s.score, s.weight)
    w.para(`Why: ${s.reason}`, { size: 8.5, color: MUTED, gap: 0 })
    if (s.improvement) w.para(`Improve: ${s.improvement}`, { size: 8.5, color: MUTED, gap: 8 })
  }

  w.heading('Idea summary & problem')
  w.para(r.summary)
  w.kv('Problem being solved', r.problem)
  w.kv('Ideal customer', r.idealCustomer)
  w.kv('Unique value proposition', r.valueProposition)

  w.heading('Market demand & size')
  w.para(r.demand)
  w.kv('TAM', r.marketSize.tam)
  w.kv('SAM', r.marketSize.sam)
  w.kv('SOM', r.marketSize.som)
  w.kv('Assumptions', r.marketSize.assumptions)
  w.para('Market gaps', { bold: true, gap: 2 })
  w.bullets(r.marketGaps)

  w.heading(`Competitor landscape (${r.competitors.length})`)
  for (const c of r.competitors) {
    w.para(`${c.name}  (${c.type}${c.verified ? ', found in research' : ', unverified'})`, { bold: true, gap: 0 })
    w.para(c.notes, { gap: 6 })
  }

  w.heading('Business model, revenue & costs')
  w.kv('Recommended model', r.businessModel)
  w.kv('Revenue', r.revenue)
  w.kv('Costs & feasibility', r.costs)

  w.heading('Why this business could fail')
  for (const f of r.failureRisks) {
    w.para(`${f.risk}  -  ${f.severity} severity`, { bold: true, gap: 0 })
    w.para(`Why: ${f.why}`, { size: 9.5, gap: 0 })
    w.para(`Evidence: ${f.evidence}`, { size: 9.5, gap: 0 })
    w.para(`Reduce or test it: ${f.mitigation}`, { size: 9.5, gap: 8 })
  }

  w.heading('How this business could succeed')
  w.bullets(r.successStrategies)
  w.para('Pivots to consider', { bold: true, gap: 2 })
  w.bullets(r.pivots)

  w.heading('Verified facts vs assumptions')
  w.para('Verified facts (from sources)', { bold: true, gap: 2 })
  w.bullets(r.verifiedFacts)
  w.para('Assumptions to test', { bold: true, gap: 2 })
  w.bullets(r.assumptions)
  w.para('Missing information', { bold: true, gap: 2 })
  w.bullets(r.missingInfo)

  if (r.requirements?.length) {
    w.heading('What you need to start')
    w.bullets(r.requirements)
  }

  w.heading('MVP & action plans')
  w.kv('Recommended MVP', r.mvp)
  w.para('7-day validation plan', { bold: true, gap: 2 })
  w.bullets(r.sevenDayPlan)
  w.para('30-day action plan', { bold: true, gap: 2 })
  w.bullets(r.thirtyDayPlan)
  w.para('Recommended next steps', { bold: true, gap: 2 })
  w.bullets(r.nextSteps, true)

  w.heading('Customer interview questions')
  w.bullets(r.interviewQuestions, true)

  w.heading('Real-world validation experiments')
  for (const e of r.experiments) {
    w.para(e.experiment, { bold: true, gap: 0 })
    w.para(`Hypothesis: ${e.hypothesis}`, { size: 9.5, gap: 0 })
    w.para(`Action: ${e.action}  |  Expected evidence: ${e.expectedEvidence}`, { size: 9.5, gap: 0 })
    if (e.actualResult) w.para(`Result: ${e.actualResult}${e.meaning ? `  |  Meaning: ${e.meaning}` : ''}${e.nextAction ? `  |  Next: ${e.nextAction}` : ''}`, { size: 9.5, color: GOLD_DARK, gap: 0 })
    w.y += 6
  }

  w.heading(`Sources (${r.sources.length})`)
  if (r.sources.length) for (const [i, s] of r.sources.entries()) w.link(`[${i + 1}] ${s.title || s.url}`, s.url)
  else w.para('No live sources were used for this version, so all market statements are unverified.', { color: MUTED })
  w.para(`Researched ${new Date(r.researchedAt).toLocaleString()}.`, { size: 8, color: MUTED })

  w.rule()
  w.para('Next step: pressure-test your idea in the War Room - enterthewarroom.humanfirstbykk.com', { bold: true })

  return { doc: w.finish(), filename: `humanfirst-validation-${slug(version.title)}-v${version.version}.pdf` }
}

// Playbook colours: Station 3 dark green, Founder path lime, Hired path slate green.
const PB_DARK: [number, number, number] = [19, 90, 19]
const PB_FOUNDER: [number, number, number] = [92, 170, 30]
const PB_HIRED: [number, number, number] = [46, 75, 64]

async function renderMapPdf(s: FASession, profile: Profile) {
  if (!s.ideas.length) throw new Error('Generate your Opportunity Map first.')
  const top = (ids: string[], all: { id: string }[]) => ids.map((id) => all.find((x) => x.id === id)).filter(Boolean)
  const ideas = (s.topIdeas.length ? top(s.topIdeas, s.ideas) : s.ideas) as FASession['ideas']
  const jobs = (s.topJobs.length ? top(s.topJobs, s.jobs) : s.jobs) as FASession['jobs']
  const gaps = s.gaps.filter((g) => s.selectedGaps.includes(g.id))
  const idea1 = s.ideas.find((i) => i.id === (s.mapIdeaId ?? s.topIdeas[0]))
  const job1 = s.jobs.find((j) => j.id === (s.mapJobId ?? s.topJobs[0]))
  const m = s.map
  const w = await newWriter('humanfirstbykk.com  -  Phase 1 - Future Accelerator 2.0', 'My Career Accelerator Map')

  w.band('Start with U - HumanFirst Future Accelerator', 'My Career Accelerator Map')
  w.para(`Generated ${new Date(m?.generatedAt ?? s.updatedAt).toLocaleDateString()}${s.aiMode === 'demo' ? ' - Demo mode' : ''}`, { size: 8.5, color: MUTED, gap: 8 })

  w.heading('My profile', PB_DARK)
  w.kv('My name', profile?.fullName)
  w.kv('School / College', profile?.institution)
  w.kv('City, state', s.location ? [s.location.city, s.location.state].filter(Boolean).join(', ') : '')

  const f = s.quick?.fiveU
  if (f) {
    w.heading("My 5 U's", PB_DARK)
    w.kv('U1 - Love (Heart)', f.love)
    w.kv('U2 - Help (Hands)', f.help)
    w.kv('U3 - Learned (Head)', f.learned)
    w.kv('U4 - Survived (Eyes)', f.survived)
    w.kv('U5 - Walked (Feet)', f.walked)
  }

  w.heading('My unfair advantage is...', PB_DARK)
  w.para(s.unfairAdvantage?.statement, { size: 12, bold: true })

  if (gaps.length) {
    w.heading('Station 3: Market gap that you can solve', PB_DARK)
    gaps.forEach((g, i) => {
      w.para(`${i + 1}. ${g.problem}`, { bold: true, gap: 0 })
      w.para(`Who has the problem: ${g.who}`, { size: 9.5, color: MUTED, gap: 6 })
    })
  }

  // One pick per path is already written out in full on the map below; the lists are for older journeys with more picks.
  if (!(m && idea1 && job1 && ideas.length === 1 && jobs.length === 1)) {
    w.heading(ideas.length > 1 ? `Founder path - my top ${ideas.length} business ideas` : 'Founder path - my business idea', PB_FOUNDER)
    ideas.forEach((i, n) => {
      w.para(`${n + 1}. ${i.idea}`, { size: 12, bold: true, gap: 4 })
      w.kv('Solution only I can build', i.solution)
      w.kv('Target audience', i.audience)
      w.kv('AI disruption risk', i.risk)
      w.kv('Business keywords', i.keywords)
      w.kv('First step with $0 this week', i.firstStep)
      w.y += 4
    })

    w.heading(jobs.length > 1 ? `Hired path - my top ${jobs.length} job titles` : 'Hired path - my job title', PB_HIRED)
    jobs.forEach((j, n) => {
      w.para(`${n + 1}. ${j.title}${j.emerging ? ' (Emerging)' : ''}`, { size: 12, bold: true, gap: 4 })
      w.kv('Solution only I can build', j.solution)
      w.kv('Target companies', j.targetCompanies)
      w.kv('AI disruption risk', j.risk)
      w.kv('Resume keywords', j.keywords)
      w.kv('First step to build my portfolio this week', j.portfolioStep)
      w.y += 4
    })
  }

  if (m && idea1 && job1) {
    w.heading('My Career Accelerator Map', PB_DARK)
    w.kv('The pain only I can see', gaps[0]?.problem ?? idea1.problem)
    w.para('FOUNDER PATH', { bold: true, color: PB_FOUNDER, gap: 2 })
    w.kv('My #1 idea', idea1.idea)
    w.kv('Solution only I can build', idea1.solution)
    w.kv('Target audience', idea1.audience)
    w.kv('AI disruption risk', idea1.risk)
    w.kv('Business keywords', idea1.keywords)
    w.kv('First step with $0 this week', idea1.firstStep)
    w.para('HIRED PATH', { bold: true, color: PB_HIRED, gap: 2 })
    w.kv('My #1 job title', `${job1.title}${job1.emerging ? ' (Emerging)' : ''}`)
    w.kv('Solution only I can build', job1.solution)
    w.kv('Target companies', job1.targetCompanies)
    w.kv('AI disruption risk', job1.risk)
    w.kv('Resume keywords', job1.keywords)
    w.kv('First step to build my portfolio this week', job1.portfolioStep)

    w.heading('My next 3 actions', PB_DARK)
    w.kv('This week', m.nextActions.thisWeek)
    w.kv('In 14 days', m.nextActions.in14Days)
    w.kv('In 30 days', m.nextActions.in30Days)

    w.heading('My pitch', PB_DARK)
    w.para(`"My unfair advantage is ${m.pitch.advantage}."`)
    w.para(`"I see a problem most people miss: ${m.pitch.problem}."`)
    w.para(`"My solution: ${m.pitch.solution}.${m.pitch.onlyBecause ? ` I can build it because ${m.pitch.onlyBecause.replace(/\.$/, '')}.` : ''}"`)
    if (m.pitch.founderLine) w.para(`As an aspiring Founder, "${m.pitch.founderLine}"`)
    if (m.pitch.ceoLine) w.para(`As an aspiring CEO, "${m.pitch.ceoLine}"`)
  }

  w.heading("What's next?", PB_DARK)
  w.para('Two ways to keep going with HumanFirst Leadership Institute, America.', { color: MUTED })
  w.para('Phase II - Founder Next - WAR ROOM', { bold: true, color: PB_FOUNDER, gap: 2 })
  w.bullets(['Pressure-test your idea', 'Live a year of entrepreneurship in one hour', 'Leave with a 30-day plan to your first customer'])
  w.para('Phase III - CEO Next - BOARD ROOM', { bold: true, color: PB_HIRED, gap: 2 })
  w.bullets(['Solve real business case studies', 'Use Six Sigma process tools', 'Get a skills scorecard and a 1-on-1 CEO interview'])

  w.rule()
  w.para('AI-assisted results. Target companies are suggestions, not verified vacancies. Market problems and willingness to pay are hypotheses to test. No job or business is completely AI-proof.', { size: 8, color: MUTED })
  w.para('humanfirstbykk.com  -  kk@humanfirstbykk.com', { size: 8, color: MUTED })

  return { doc: w.finish(), filename: `humanfirst-career-accelerator-map${profile?.fullName ? `-${slug(profile.fullName)}` : ''}.pdf` }
}

async function renderPortfolioPdf(p: Portfolio, name?: string) {
  const w = await newWriter('humanfirstbykk.com  -  My career portfolio', `Portfolio - ${p.jobTitle}`)
  w.band('HumanFirst Future Accelerator - Hired path', `My portfolio: ${p.jobTitle}`)
  w.para(`${name ? `${name} - ` : ''}${new Date(p.createdAt).toLocaleDateString()}${p.aiMode === 'demo' ? ' - Demo mode' : ''}`, { size: 8.5, color: MUTED, gap: 10 })
  w.heading('My headline', PB_HIRED)
  w.para(p.headline, { size: 12, bold: true })
  w.heading('About me', PB_HIRED)
  w.para(p.summary)
  w.heading('My unfair advantage for this job', PB_HIRED)
  w.bullets(p.advantagePoints)
  w.heading('Portfolio projects', PB_HIRED)
  p.projects.forEach((x, i) => {
    w.para(`${i + 1}. ${x.title}`, { size: 11.5, bold: true, gap: 2 })
    w.kv('Problem it shows I can solve', x.problem)
    w.kv('What I build', x.build)
    w.para('Steps', { size: 7.5, bold: true, color: MUTED, gap: 0 })
    w.bullets(x.steps, true)
    w.kv('What it proves', x.shows)
  })
  w.heading('More jobs to look at', PB_HIRED)
  w.bullets(p.moreJobs.map((j) => `${j.title} - ${j.why}`))
  w.heading('Skills and certificates to add', PB_HIRED)
  w.bullets(p.skillsToBuild)
  w.heading('My 30-day portfolio plan', PB_HIRED)
  w.bullets(p.thirtyDayPlan)
  w.rule()
  w.para('Written with AI as a starting point. Only list projects on your resume once you have done them.', { size: 8, color: MUTED })
  return { doc: w.finish(), filename: `humanfirst-portfolio-${slug(p.jobTitle)}.pdf` }
}

async function renderPlanPdf(p: BusinessPlan, name?: string) {
  const x = p.plan
  const w = await newWriter('humanfirstbykk.com  -  Business plan for my resume', x.headline)
  w.band('HumanFirst Future Accelerator - Hired path', x.headline)
  w.para(`${name ? `${name} - ` : ''}${p.jobTitle} at ${p.company} - ${new Date(p.createdAt).toLocaleDateString()}${p.aiMode === 'demo' ? ' - Demo mode' : ''}`, { size: 8.5, color: MUTED, gap: 10 })

  w.heading('My interview pitch')
  w.para(`"${x.interviewPitch}"`, { size: 12, bold: true })
  w.heading('The problem I will solve')
  w.para(x.problem)
  w.heading('My solution')
  w.para(x.solution)
  w.heading('Why me')
  w.para(x.whyMe)
  w.heading('My 30-60-90 day plan')
  w.kv('First 30 days', x.days30)
  w.kv('Days 31-60', x.days60)
  w.kv('Days 61-90', x.days90)
  w.heading('How I will measure success')
  w.bullets(x.measures)
  w.heading('For my resume (Projects section)')
  w.para(x.resumeTitle, { bold: true, gap: 2 })
  w.bullets(x.resumeBullets)

  w.rule()
  w.para('Written with AI as a starting point. Check the company\'s real situation before your interview.', { size: 8, color: MUTED })
  return { doc: w.finish(), filename: `humanfirst-business-plan-${slug(`${p.jobTitle}-${p.company}`)}.pdf` }
}

// ---- browser: save the file to the device
export async function downloadValidationPdf(v: Validation, versionNumber?: number | null) {
  const { doc, filename } = await renderValidationPdf(v, versionNumber)
  doc.save(filename)
}

export async function downloadMapPdf(s: FASession, profile: Profile) {
  const { doc, filename } = await renderMapPdf(s, profile)
  doc.save(filename)
}

// ---- ATS portfolio: plain, single-column, text-only, standard headings: what applicant tracking systems parse best.
export type AtsContact = { name: string; email?: string; phone?: string; location?: string; links?: string[] }

async function renderAtsPdf(p: Portfolio, c: AtsContact) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  const name = clean(c.name) || 'Your Name'
  doc.setProperties({ title: clean(`${name} - ${p.jobTitle}`), author: name, subject: clean(p.jobTitle), keywords: (p.skills ?? []).map(clean).join(', ') })
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const m = 54
  const width = W - m * 2
  let y = m
  const ensure = (h: number) => {
    if (y + h > H - m) {
      doc.addPage()
      y = m
    }
  }
  const text = (t: unknown, size = 10.5, bold = false, indent = 0, gap = 2) => {
    const s = clean(t)
    if (!s) return
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    doc.setTextColor(0, 0, 0)
    for (const line of doc.splitTextToSize(s, width - indent) as string[]) {
      ensure(size * 1.35)
      doc.text(line, m + indent, y)
      y += size * 1.35
    }
    y += gap
  }
  const heading = (t: string) => {
    ensure(36)
    y += 8
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11.5)
    doc.setTextColor(0, 0, 0)
    doc.text(t.toUpperCase(), m, y)
    y += 4
    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(0.6)
    doc.line(m, y, m + width, y)
    y += 14
  }
  const bullet = (t: unknown) => {
    if (!clean(t)) return
    ensure(14)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10.5)
    doc.setTextColor(0, 0, 0)
    doc.text('-', m + 4, y)
    text(t, 10.5, false, 16, 1)
  }
  const r = p.resume
  text(name, 18, true, 0, 2)
  text(p.jobTitle, 11.5, true, 0, 2)
  text([c.email, c.phone, c.location, ...(c.links ?? [])].map(clean).filter(Boolean).join(' | '), 9.5, false, 0, 4)
  heading('Summary')
  text(p.summary)
  if (p.skills?.length) {
    heading('Skills')
    text(p.skills.join(', '))
  }
  if (r?.experience.length) {
    heading('Experience')
    for (const e of r.experience) {
      text([e.title, e.organization].filter(Boolean).join(', '), 10.5, true, 0, 0)
      text([e.location, e.dates].filter(Boolean).join(' | '), 9.5, false, 0, 1)
      e.bullets.forEach(bullet)
      y += 4
    }
  }
  if (r?.projects.length) {
    heading('Projects')
    for (const x of r.projects) {
      text(x.title, 10.5, true, 0, 0)
      text(x.description, 10.5, false, 0, 4)
    }
  }
  heading('Portfolio Projects')
  for (const x of p.projects) {
    text(x.title, 10.5, true, 0, 0)
    text(x.description || x.build, 10.5, false, 0, 4)
  }
  if (r?.education.length) {
    heading('Education')
    for (const e of r.education) {
      text([e.degree, e.school].filter(Boolean).join(', '), 10.5, true, 0, 0)
      text([e.dates, e.details].filter(Boolean).join(' | '), 10, false, 0, 4)
    }
  }
  if (r?.certifications.length) {
    heading('Certifications')
    r.certifications.forEach(bullet)
  }
  if (r?.achievements.length) {
    heading('Achievements')
    r.achievements.forEach(bullet)
  }
  if (r?.languages.length) {
    heading('Languages')
    text(r.languages.join(', '))
  }
  const n = doc.getNumberOfPages()
  if (n > 1) {
    for (let i = 1; i <= n; i++) {
      doc.setPage(i)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.setTextColor(0, 0, 0)
      doc.text(`Page ${i} of ${n}`, W - m, H - 28, { align: 'right' })
    }
  }
  return { doc, filename: `${slug(name)}-${slug(p.jobTitle)}-resume.pdf` }
}

export async function downloadAtsPdf(p: Portfolio, c: AtsContact) {
  const { doc, filename } = await renderAtsPdf(p, c)
  doc.save(filename)
}

export async function downloadPortfolioPdf(p: Portfolio, name?: string) {
  const { doc, filename } = await renderPortfolioPdf(p, name)
  doc.save(filename)
}

export async function downloadPlanPdf(p: BusinessPlan, name?: string) {
  const { doc, filename } = await renderPlanPdf(p, name)
  doc.save(filename)
}

// ---- server: bytes for email attachments
export async function validationPdfBytes(v: Validation, versionNumber?: number | null) {
  const { doc, filename } = await renderValidationPdf(v, versionNumber)
  return { bytes: new Uint8Array(doc.output('arraybuffer')), filename }
}

export async function mapPdfBytes(s: FASession, profile: Profile) {
  const { doc, filename } = await renderMapPdf(s, profile)
  return { bytes: new Uint8Array(doc.output('arraybuffer')), filename }
}

export async function planPdfBytes(p: BusinessPlan, name?: string) {
  const { doc, filename } = await renderPlanPdf(p, name)
  return { bytes: new Uint8Array(doc.output('arraybuffer')), filename }
}
