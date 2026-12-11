// Same-origin proxy to the Human First Backend. The browser keeps using the existing
// HumanFirst login cookie; this route checks it server-side and forwards the request
// with a short-lived signed user assertion. Streams (text/event-stream) pass through.
import { NextRequest } from 'next/server'
import { currentUser } from '@/lib/fa/auth'
import { backendConfigured, userAssertion } from '@/lib/fa/backend'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const ALLOWED = new RegExp(
  `^(five-us/(analyze|latest)|advantage/(generate|latest)|jobs/discover|business/discover|opportunities/(match|select|selected(/${UUID})?)` +
    `|portfolio/(generate|${UUID})|validation/(run|${UUID}(/evidence)?)|reports(/generate|/${UUID})?|usage/summary)$`,
)

const error = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status })

async function forward(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  if (!backendConfigured()) return error(503, 'BACKEND_NOT_CONFIGURED', 'This feature is not available yet.')
  const path = (await params).path.join('/')
  if (!ALLOWED.test(path)) return error(404, 'NOT_FOUND', 'Not found.')

  // CSRF defence for this cookie-authenticated route: cross-site writes are refused.
  const origin = req.headers.get('origin')
  if (req.method !== 'GET' && origin && origin !== req.nextUrl.origin) return error(403, 'FORBIDDEN', 'Bad origin.')

  const user = await currentUser()
  if (!user) return error(401, 'UNAUTHENTICATED', 'Please sign in to continue.')

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  let res: Response
  try {
    res = await fetch(`${process.env.BACKEND_URL}/api/v1/${path}${req.nextUrl.search}`, {
      method: req.method,
      headers: {
        authorization: `Bearer ${userAssertion(user, ip)}`,
        'content-type': 'application/json',
        accept: req.headers.get('accept') ?? 'application/json',
        'x-request-id': crypto.randomUUID(),
      },
      body: req.method === 'POST' ? await req.text() : undefined,
      signal: req.signal, // browser disconnect → backend cancels the AI call
      cache: 'no-store',
    })
  } catch (e) {
    if (req.signal.aborted) return new Response(null, { status: 499 })
    console.error('[backend] unreachable', e instanceof Error ? e.message : e)
    return error(502, 'BACKEND_UNAVAILABLE', 'The service is temporarily unavailable. Please try again.')
  }
  const headers = new Headers({ 'content-type': res.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' })
  for (const h of ['x-request-id', 'retry-after']) {
    const v = res.headers.get(h)
    if (v) headers.set(h, v)
  }
  return new Response(res.status === 204 ? null : res.body, { status: res.status, headers })
}

export { forward as GET, forward as POST, forward as DELETE }
