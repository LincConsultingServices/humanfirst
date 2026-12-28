// Server-only: signs short-lived user assertions for the Human First Backend.
// The private key never leaves this server; the backend holds only the public key.
import crypto from 'crypto'
import { AIError } from './http'

let key: crypto.KeyObject | null = null
function signingKey() {
  const pem = process.env.BACKEND_ASSERTION_PRIVATE_KEY
  if (!pem) throw new Error('BACKEND_ASSERTION_PRIVATE_KEY is not set')
  key ??= crypto.createPrivateKey(pem.replace(/\\n/g, '\n'))
  return key
}

export const backendConfigured = () => !!(process.env.BACKEND_URL && process.env.BACKEND_ASSERTION_PRIVATE_KEY)

const b64url = (v: object | Buffer) => (Buffer.isBuffer(v) ? v : Buffer.from(JSON.stringify(v))).toString('base64url')

/** Whose AI allowance a request uses: the account, or this browser's guest id. */
export type Allowance = { bud: string; tier: 'guest' | 'member' }

/** A 60-second, single-use EdDSA JWT for this user (never sent to the browser). */
export function userAssertion(user: { id: string; email?: string; profile?: { fullName?: string } }, clientIp: string | undefined, allowance: Allowance) {
  const now = Math.floor(Date.now() / 1000)
  const payload = {
    iss: 'humanfirst-web',
    aud: 'human-first-backend',
    sub: user.id,
    email: user.email,
    name: user.profile?.fullName,
    ...(clientIp && /^[0-9a-fA-F:.]{2,64}$/.test(clientIp) ? { cip: clientIp } : {}),
    ...allowance,
    iat: now,
    exp: now + 60,
    jti: crypto.randomUUID(),
  }
  return signToken(payload)
}

function signToken(payload: object) {
  const input = `${b64url({ alg: 'EdDSA', typ: 'JWT' })}.${b64url(payload)}`
  const sig = crypto.sign(null, Buffer.from(input), signingKey())
  return `${input}.${b64url(sig)}`
}

// The backend on Cloud Run is private: Google only lets this website's own service account in. The proof is a
// token from Google's metadata server (valid for an hour), sent beside the visitor's signed assertion.
let googleToken: { value: string; until: number } | null = null
async function googleHeaders(): Promise<Record<string, string>> {
  const url = process.env.BACKEND_URL ?? ''
  if (!process.env.K_SERVICE || !url.startsWith('https://')) return {}
  if (!googleToken || Date.now() > googleToken.until) {
    const audience = process.env.BACKEND_AUDIENCE || new URL(url).origin
    const r = await fetch(`http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(audience)}`, {
      headers: { 'metadata-flavor': 'Google' }, cache: 'no-store', signal: AbortSignal.timeout(5000),
    })
    if (!r.ok) throw new Error(`No Google identity token (${r.status})`)
    googleToken = { value: (await r.text()).trim(), until: Date.now() + 45 * 60_000 }
  }
  return { 'x-serverless-authorization': `Bearer ${googleToken.value}` }
}

/** fetch() for the backend's API. `path` starts after /api/v1/. */
export async function backendFetch(path: string, init: RequestInit & { headers: Record<string, string> }) {
  return fetch(`${process.env.BACKEND_URL!.replace(/\/$/, '')}/api/v1/${path}`, { ...init, headers: { ...init.headers, ...(await googleHeaders()) }, cache: 'no-store' })
}

/** The website's own private storage on the backend. Returns null when the record does not exist; throws on any failure. */
export async function storeCall<T>(method: 'GET' | 'PUT' | 'POST', path: string, body?: unknown): Promise<T | null> {
  const now = Math.floor(Date.now() / 1000)
  let res: Response
  try {
    res = await backendFetch(`store/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${signToken({ iss: 'humanfirst-web', aud: 'human-first-backend:store', sub: 'website', iat: now, exp: now + 60, jti: crypto.randomUUID() })}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
  } catch (e) {
    console.error('[fa] storage unreachable', e instanceof Error ? e.message : e)
    throw new AIError('We could not reach your saved data. Please try again in a minute.', 503)
  }
  if (method === 'GET' && res.status === 404) return null
  const data = await res.json().catch(() => null)
  if (res.status === 409) throw new AIError(data?.error?.message ?? 'This was already saved.', 409)
  if (!res.ok || !data) {
    console.error('[fa] storage error', method, path.split('?')[0], res.status, data?.error?.code)
    throw new AIError('We could not reach your saved data. Please try again in a minute.', 503)
  }
  return data.data as T
}
