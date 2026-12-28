import { NextRequest } from 'next/server'
import { z } from 'zod'
import { currentUser } from '@/lib/fa/auth'
import { emailConfigured, sendMail, siteUrl } from '@/lib/fa/email'
import { fail, handle, json } from '@/lib/fa/http'
import { get, put, track, overLimit } from '@/lib/fa/store'
import type { User, WaitlistEntry } from '@/lib/fa/types'

export const dynamic = 'force-dynamic'

const WAITLIST_RECIPIENT = process.env.WAITLIST_EMAIL_TO || 'kk.humanfirst@gmail.com'
const SUBJECT = 'New Waitlist Registration – HumanFirst'

/** Features people can join the waitlist for (slug → name shown to KK). */
const FEATURES: Record<string, string> = { 'ceo-city': 'CEO City' }

const Body = z.object({
  feature: z.string().refine((f) => f in FEATURES, 'Unknown feature'),
  pageUrl: z.string().max(500).optional(),
})

const entryId = (userId: string, feature: string) => `wl_${userId}_${feature}`.slice(0, 80)

// Stops a double click from registering (and emailing KK) twice at the same moment.
const inFlight = new Set<string>()

const esc = (t: unknown) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Only keep page URLs on this site; anything else is replaced by the site address. */
function cleanPageUrl(raw: string | undefined, req: NextRequest) {
  try {
    const u = new URL(raw || req.headers.get('referer') || '')
    if (u.host === req.nextUrl.host || u.origin === siteUrl()) return `${u.origin}${u.pathname}`
  } catch {
    /* fall through */
  }
  return siteUrl()
}

function kkEmail(user: User, e: WaitlistEntry) {
  const p = user.profile
  const joined = new Date(e.createdAt)
  const joinedText = `${joined.toUTCString()} (${joined.toISOString()})`
  const more: [string, string | undefined][] = [
    ['Status', p.status],
    ['Institution', [p.institution, p.institutionType && `(${p.institutionType})`].filter(Boolean).join(' ')],
    ['Location', [p.city, p.state, p.country].filter(Boolean).join(', ')],
    ['Website', p.website],
    ['Account created', user.createdAt && new Date(user.createdAt).toUTCString()],
    ['Joined from page', e.pageUrl],
  ]
  const li = (k: string, v: unknown) => `<li><strong>${esc(k)}:</strong> ${esc(v)}</li>`
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:600px;line-height:1.6">
<p>Hi KK,</p>
<p>A new user has joined the HumanFirst waitlist.</p>
<p><strong>User Details:</strong></p>
<ul>
${li('Name', p.fullName)}
${li('Email', user.email)}
${li('User ID', user.id)}
${li('Interested Feature', e.featureName)}
${li('Joined On', joinedText)}
</ul>
<p><strong>More from their profile:</strong></p>
<ul>
${more.filter(([, v]) => v).map(([k, v]) => li(k, v)).join('\n')}
</ul>
<p>This user has successfully registered their interest in the upcoming feature.</p>
<p>Please follow up when the feature becomes available.</p>
<p>Best regards,<br>HumanFirst System</p>
</div>`
}

/** Email KK about this registration. Never throws: failures are logged and kept on the entry. */
async function notifyKK(user: User, e: WaitlistEntry) {
  if (!emailConfigured()) {
    e.notifyError = 'Email is not configured on this server.'
    console.error('[waitlist] Email is not configured; KK was not notified for', e.id)
    return
  }
  try {
    const r = await sendMail(WAITLIST_RECIPIENT, SUBJECT, kkEmail(user, e), [], { internal: true })
    if (r.sent) {
      e.notifiedAt = new Date().toISOString()
      e.notifyError = undefined
    }
  } catch (err) {
    e.notifyError = (err as Error).message?.slice(0, 300) || 'Send failed'
    console.error('[waitlist] Failed to email KK for', e.id, err)
  }
}

/** Is the logged-in user already on the waitlist for ?feature= */
export async function GET(req: NextRequest) {
  const user = await currentUser()
  const feature = req.nextUrl.searchParams.get('feature') ?? ''
  if (!user || !(feature in FEATURES)) return json({ loggedIn: !!user, joined: false })
  return json({ loggedIn: true, joined: !!(await get('waitlist', entryId(user.id, feature))) })
}

export async function POST(req: NextRequest) {
  try {
    const user = await currentUser()
    if (!user) return fail('Please log in to join the waitlist.', 401)
    if (await overLimit(`waitlist:${user.id}`, 20)) return fail('Too many attempts. Please wait a few minutes and try again.', 429)

    const body = Body.parse(await req.json())
    const id = entryId(user.id, body.feature)
    if (inFlight.has(id)) return fail('We’re already adding you. One moment.', 409)
    inFlight.add(id)
    try {
      const existing = await get('waitlist', id)
      if (existing) {
        // Already registered. If KK was never told (the email failed before), try once more.
        if (!existing.notifiedAt) {
          await notifyKK(user, existing)
          await put('waitlist', id, existing)
        }
        return json({ joined: true, already: true, message: 'You’re already on the waitlist. We’ll notify you when it’s available.' })
      }

      const entry: WaitlistEntry = {
        id,
        userId: user.id,
        feature: body.feature,
        featureName: FEATURES[body.feature],
        pageUrl: cleanPageUrl(body.pageUrl, req),
        createdAt: new Date().toISOString(),
      }
      // Save first: the visitor only sees success once this has worked.
      await put('waitlist', id, entry)
      await notifyKK(user, entry)
      await put('waitlist', id, entry)
      track('waitlist_joined', { feature: body.feature, notified: !!entry.notifiedAt }).catch(() => {})

      return json({ joined: true, already: false, message: 'You’re on the waitlist! We’ll notify you when it’s available.' })
    } finally {
      inFlight.delete(id)
    }
  } catch (e) {
    return handle(e)
  }
}
