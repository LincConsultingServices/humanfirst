import { NextRequest } from 'next/server'
import { z } from 'zod'
import { currentSession } from '@/lib/fa/auth'
import { clientIp } from '@/lib/fa/client-ip'
import { emailConfigured, mapEmailHtml, sendMail } from '@/lib/fa/email'
import { fail, handle, json } from '@/lib/fa/http'
import { mapPdfBytes } from '@/lib/fa/pdf'
import { put, track, overLimit } from '@/lib/fa/store'

export const dynamic = 'force-dynamic'

const Body = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  name: z.string().trim().max(100).optional(),
})

/** "Download my Opportunity Map": keep the visitor's email, and email them a copy of the PDF too. */
export async function POST(req: NextRequest) {
  try {
    const body = Body.parse(await req.json())
    const s = await currentSession(false)
    if (!s || !s.ideas.length) return fail('Generate your Opportunity Map first.', 404)
    if (await overLimit(`lead:${s.id}`, 10)) return fail('Too many requests. Please wait a few minutes.', 429)
    const first = !s.leadEmail
    s.leadEmail = body.email
    s.updatedAt = new Date().toISOString()
    await put('sessions', s.id, s)
    if (first) await track('map_email_captured', { sessionId: s.id })

    if (!emailConfigured()) return json({ ok: true, emailed: false })
    // This form takes any address without signing in, so its emails are limited per network and in total.
    // The download itself still works. (An event or a school can share one network.)
    if (await overLimit(`lead:ip:${clientIp(req) ?? 'local'}`, 100) || await overLimit('lead:all', 300)) return json({ ok: true, emailed: false })
    try {
      const profile = { fullName: body.name ?? '', email: body.email }
      const pdf = await mapPdfBytes(s, profile)
      const r = await sendMail(body.email, 'Your HumanFirst Opportunity Map', mapEmailHtml(s, profile), [
        { filename: pdf.filename, content: Buffer.from(pdf.bytes), contentType: 'application/pdf' },
      ])
      if (r.sent) {
        s.emailedAt = new Date().toISOString()
        await put('sessions', s.id, s)
      }
      return json({ ok: true, emailed: r.sent })
    } catch (e) {
      console.error('[fa] map email failed', e)
      return json({ ok: true, emailed: false })
    }
  } catch (e) {
    return handle(e)
  }
}
