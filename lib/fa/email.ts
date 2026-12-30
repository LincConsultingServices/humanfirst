// Server-only email delivery. Reuses the site's existing nodemailer + EMAIL_* configuration.
import nodemailer from 'nodemailer'
import { BOOKING_URL, scoreVerdict, warRoomUrl } from './quick'
import type { BusinessPlan, FASession, Validation } from './types'
import { overLimit } from './store'

// Two ways to send (see docs/EMAIL_SETUP.md):
//  A. Gmail API via Google Cloud OAuth: GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, EMAIL_USER
//  B. SMTP / Gmail App Password: EMAIL_HOST, EMAIL_USER, EMAIL_PASSWORD
const gmailOAuth = () =>
  !!(process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET && process.env.GMAIL_REFRESH_TOKEN && process.env.EMAIL_USER)
const smtp = () => !!(process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASSWORD)
export const emailConfigured = () => gmailOAuth() || smtp()

function transport() {
  if (gmailOAuth()) {
    return nodemailer.createTransport({
      service: 'gmail',
      auth: {
        type: 'OAuth2',
        user: process.env.EMAIL_USER,
        clientId: process.env.GMAIL_CLIENT_ID,
        clientSecret: process.env.GMAIL_CLIENT_SECRET,
        refreshToken: process.env.GMAIL_REFRESH_TOKEN,
      },
    })
  }
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: parseInt(process.env.EMAIL_PORT || '587'),
    secure: process.env.EMAIL_SECURE === 'true',
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASSWORD },
  })
}
export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://humanfirstbykk.com').replace(/\/$/, '')

const esc = (t: unknown) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const btn = (href: string, label: string, solid = true) =>
  `<a href="${href}" style="display:inline-block;${solid ? 'background:#D4A017;color:#000;' : 'background:#000;color:#D4A017;border:2px solid #D4A017;'}padding:12px 20px;border-radius:4px;text-decoration:none;font-size:14px;font-weight:bold">${esc(label)}</a>`

// Shared bottom of every HumanFirst email: the War Room and a meeting with KK.
function nextStepsHtml(warRoomHref: string, ideaTitle?: string) {
  return `
<div style="margin-top:28px;padding:20px;background:#000;border-radius:8px">
  <div style="color:#D4A017;font-size:12px;letter-spacing:2px;font-weight:bold">NEXT STEP · THE WAR ROOM</div>
  <div style="color:#fff;font-size:20px;font-weight:900;margin:8px 0 10px">Pitch ${ideaTitle ? `"${esc(ideaTitle)}"` : 'your idea'} in the War Room</div>
  <p style="color:#d1d5db;font-size:14px;line-height:1.6;margin:0 0 6px">The War Room is KK's live business simulation. You pitch your idea, face Shark Tank-style questions, test your decisions and leave with a 30-day plan toward your first customer.</p>
  <p style="color:#d1d5db;font-size:14px;line-height:1.6;margin:0 0 16px">Your pitch is ready and comes with you.</p>
  ${btn(warRoomHref, 'PITCH MY IDEA IN WAR ROOM')}
</div>
<div style="margin-top:16px;padding:20px;border:1px solid #e5e5e5;border-radius:8px">
  <div style="color:#9a7410;font-size:12px;letter-spacing:2px;font-weight:bold">TALK IT THROUGH WITH KK</div>
  <p style="color:#111;font-size:14px;line-height:1.6;margin:8px 0 16px">Want a second opinion on your idea or a plan for your next 30 days? Book a free 30-minute call with KK.</p>
  ${btn(BOOKING_URL, 'BOOK A MEETING WITH KK', false)}
  <p style="color:#888;font-size:12px;margin:12px 0 0">Or open: ${esc(BOOKING_URL)}</p>
</div>`
}

const label = (t: string) => `<p style="margin:0 0 4px;color:#9a7410;font-size:12px;letter-spacing:2px;font-weight:bold">${esc(t)}</p>`
const th = (t: string) => `<th align="left" style="padding:6px 8px;border-bottom:2px solid #D4A017;font-size:11px;color:#555">${esc(t)}</th>`
const td = (t: unknown, bold = false) => `<td valign="top" style="padding:6px 8px;border-bottom:1px solid #eee;font-size:12px;${bold ? 'font-weight:bold;' : ''}">${esc(t)}</td>`

export function mapEmailHtml(s: FASession, p: { fullName?: string }) {
  const first = (p.fullName || '').trim().split(/\s+/)[0] || 'there'
  const ideas = s.topIdeas.map((id) => s.ideas.find((i) => i.id === id)).filter(Boolean) as FASession['ideas']
  const jobs = s.topJobs.map((id) => s.jobs.find((j) => j.id === id)).filter(Boolean) as FASession['jobs']
  return `<!doctype html><html><body style="margin:0;background:#f4f4f4;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:720px;margin:0 auto;background:#fff">
<div style="background:#000;padding:24px 28px"><div style="color:#D4A017;font-size:12px;letter-spacing:3px">HUMANFIRST FUTURE ACCELERATOR</div><div style="color:#fff;font-size:26px;font-weight:900;margin-top:6px">Your Opportunity Map</div></div>
<div style="padding:24px 28px 28px;color:#111;font-size:14px;line-height:1.6">
<p style="font-size:16px;margin:0 0 12px">Hi ${esc(first)},</p>
<p style="margin:0 0 16px">Here is your <b>Opportunity Map</b>, built from your 5 U's. The full map is attached as a PDF.</p>
${s.unfairAdvantage ? `<div style="border-left:3px solid #D4A017;padding:4px 0 4px 14px;margin:0 0 20px">${label('MY UNFAIR ADVANTAGE')}<p style="margin:0;font-size:16px;font-weight:bold">${esc(s.unfairAdvantage.statement)}</p></div>` : ''}
${ideas.length ? `${label(ideas.length > 1 ? 'FOUNDER PATH · BUSINESS IDEAS' : 'FOUNDER PATH · MY BUSINESS IDEA')}
<table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:0 0 20px"><tr>${th('#')}${th('Idea')}${th('Target audience')}${th('AI disruption risk')}${th('First step with $0 this week')}</tr>
${ideas.map((i, n) => `<tr>${td(n + 1)}${td(i.idea, true)}${td(i.audience)}${td(i.risk)}${td(i.firstStep)}</tr>`).join('')}</table>` : ''}
${jobs.length ? `${label(jobs.length > 1 ? 'HIRED PATH · JOB TITLES' : 'HIRED PATH · MY JOB TITLE')}
<table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:0 0 8px"><tr>${th('#')}${th('Job title')}${th('Target companies')}${th('AI disruption risk')}${th('First step to build my portfolio this week')}</tr>
${jobs.map((j, n) => `<tr>${td(n + 1)}${td(`${j.title}${j.emerging ? ' (Emerging)' : ''}`, true)}${td(j.targetCompanies.join(', '))}${td(j.risk)}${td(j.portfolioStep)}</tr>`).join('')}</table>` : ''}
<p style="margin:16px 0 0">Your next step: open your map, pick the business idea you want to <b>validate</b>, or the job title you want to turn into a <b>business plan</b> for your interview.</p>
<p style="margin:16px 0 0">${btn(`${siteUrl()}/future-accelerator`, 'OPEN MY OPPORTUNITY MAP')}</p>
${nextStepsHtml(warRoomUrl(s.pitchRef, '', 'email'))}
<p style="font-size:11px;color:#999;margin-top:24px">You received this because you asked HumanFirst for your Opportunity Map. Target companies are suggestions, not verified vacancies. AI-generated ideas are a starting point to test, not professional advice.</p>
</div></div></body></html>`
}

export function planEmailHtml(p: BusinessPlan, name: string) {
  const first = (name || '').trim().split(/\s+/)[0] || 'there'
  const x = p.plan
  return `<!doctype html><html><body style="margin:0;background:#f4f4f4;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:640px;margin:0 auto;background:#fff">
<div style="background:#000;padding:24px 28px"><div style="color:#D4A017;font-size:12px;letter-spacing:3px">HUMANFIRST FUTURE ACCELERATOR · HIRED PATH</div><div style="color:#fff;font-size:24px;font-weight:900;margin-top:6px">${esc(x.headline)}</div></div>
<div style="padding:24px 28px 28px;color:#111;font-size:14px;line-height:1.6">
<p style="font-size:16px;margin:0 0 12px">Hi ${esc(first)},</p>
<p style="margin:0 0 16px">Your business plan for <b>${esc(p.jobTitle)}</b> at <b>${esc(p.company)}</b> is attached as a PDF. Add it to your resume and bring it to your interview.</p>
<div style="border-left:3px solid #D4A017;padding:4px 0 4px 14px;margin:0 0 16px">${label('MY INTERVIEW PITCH')}<p style="margin:0;font-weight:bold">"${esc(x.interviewPitch)}"</p></div>
${label('THE PROBLEM I WILL SOLVE')}<p style="margin:0 0 12px">${esc(x.problem)}</p>
${label('MY SOLUTION')}<p style="margin:0 0 12px">${esc(x.solution)}</p>
${label('FOR MY RESUME')}<p style="margin:0 0 4px;font-weight:bold">${esc(x.resumeTitle)}</p>
<ul style="margin:0 0 16px;padding-left:20px">${x.resumeBullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
<p style="margin:16px 0 0">${btn(`${siteUrl()}/future-accelerator/plan?id=${encodeURIComponent(p.id)}`, 'OPEN MY BUSINESS PLAN')}</p>
<div style="margin-top:28px;padding:20px;border:1px solid #e5e5e5;border-radius:8px">
  <div style="color:#9a7410;font-size:12px;letter-spacing:2px;font-weight:bold">PRACTICE YOUR INTERVIEW WITH KK</div>
  <p style="color:#111;font-size:14px;line-height:1.6;margin:8px 0 16px">Want feedback on your plan before the interview? Book a free 30-minute call with KK.</p>
  ${btn(BOOKING_URL, 'BOOK A MEETING WITH KK', false)}
  <p style="color:#888;font-size:12px;margin:12px 0 0">Or open: ${esc(BOOKING_URL)}</p>
</div>
<p style="font-size:11px;color:#999;margin-top:24px">You received this because you created a business plan on HumanFirst. The plan is a starting point written with AI: check the company's real situation before your interview.</p>
</div></div></body></html>`
}

export type Attachment = { filename: string; content: Buffer; contentType?: string }

export function validationEmailHtml(v: Validation, name: string) {
  const last = v.versions.at(-1)
  const r = last?.report
  if (!last || !r) return ''
  return `<!doctype html><html><body style="margin:0;background:#f4f4f4;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:640px;margin:0 auto;background:#fff">
<div style="background:#000;padding:24px 28px"><div style="color:#D4A017;font-size:12px;letter-spacing:3px">HUMANFIRST AI BUSINESS IDEA VALIDATOR</div><div style="color:#fff;font-size:24px;font-weight:900;margin-top:6px">${esc(last.title)}</div></div>
<div style="padding:20px 28px 28px;color:#111;font-size:14px">
<p>Hi ${esc(name.split(' ')[0] || 'there')},</p>
<p>Your Business Idea Validation Report is attached as a PDF.</p>
<p style="font-size:30px;font-weight:900;margin:16px 0 4px">${r.total}/100 <span style="font-size:16px;color:#9a7410">${scoreVerdict(r.total).label} IDEA · ${esc(r.recommendation)}</span></p>
<p style="margin:0 0 8px;font-weight:bold">${esc(scoreVerdict(r.total).meaning)}</p>
<p style="color:#444">${esc(r.recommendationReason)}</p>
<p style="margin-top:24px"><a href="${siteUrl()}/future-accelerator/validator?id=${encodeURIComponent(v.id)}" style="background:#D4A017;color:#000;padding:12px 20px;border-radius:4px;text-decoration:none;font-size:14px">OPEN MY VALIDATION</a></p>
${nextStepsHtml(warRoomUrl(v.id, last.title, 'email'), last.title)}
<p style="font-size:11px;color:#999;margin-top:28px">This score is an AI-assisted preliminary assessment, not proof of market demand or a guarantee of commercial success.</p>
</div></div></body></html>`
}

/** One address gets at most this many emails a day, so nobody can use the site to flood someone's inbox. */
const PER_ADDRESS_A_DAY = 8

export async function sendMail(to: string, subject: string, html: string, attachments: Attachment[] = [], opts: { internal?: boolean } = {}) {
  if (!opts.internal && emailConfigured() && await overLimit(`mail:to:${to.trim().toLowerCase()}`, PER_ADDRESS_A_DAY, 86_400_000)) {
    return { sent: false as const, reason: 'This address has already received several emails today. Please try again tomorrow.' }
  }
  if (!emailConfigured()) return { sent: false, reason: 'Email is not configured on this server yet.' }
  await transport().sendMail({ from: process.env.EMAIL_FROM || process.env.EMAIL_USER, to, subject, html, attachments })
  return { sent: true as const }
}
