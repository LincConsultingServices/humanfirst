// Server-only: signs short-lived user assertions for the Human First Backend.
// The private key never leaves this server; the backend holds only the public key.
import crypto from 'crypto'

let key: crypto.KeyObject | null = null
function signingKey() {
  const pem = process.env.BACKEND_ASSERTION_PRIVATE_KEY
  if (!pem) throw new Error('BACKEND_ASSERTION_PRIVATE_KEY is not set')
  key ??= crypto.createPrivateKey(pem.replace(/\\n/g, '\n'))
  return key
}

export const backendConfigured = () => !!(process.env.BACKEND_URL && process.env.BACKEND_ASSERTION_PRIVATE_KEY)

const b64url = (v: object | Buffer) => (Buffer.isBuffer(v) ? v : Buffer.from(JSON.stringify(v))).toString('base64url')

/** A 60-second, single-use EdDSA JWT for this user (never sent to the browser). */
export function userAssertion(user: { id: string; email?: string; profile?: { fullName?: string } }, clientIp?: string) {
  const now = Math.floor(Date.now() / 1000)
  const payload = {
    iss: 'humanfirst-web',
    aud: 'human-first-backend',
    sub: user.id,
    email: user.email,
    name: user.profile?.fullName,
    ...(clientIp && /^[0-9a-fA-F:.]{2,64}$/.test(clientIp) ? { cip: clientIp } : {}),
    iat: now,
    exp: now + 60,
    jti: crypto.randomUUID(),
  }
  const input = `${b64url({ alg: 'EdDSA', typ: 'JWT' })}.${b64url(payload)}`
  const sig = crypto.sign(null, Buffer.from(input), signingKey())
  return `${input}.${b64url(sig)}`
}
