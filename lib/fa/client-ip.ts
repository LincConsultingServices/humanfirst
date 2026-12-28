// Server-only: the visitor's IP address, as reported by our own hosting.
// Each proxy appends the address it saw to X-Forwarded-For, so only the last values are ours; anything
// before them was sent by the visitor and can be made up.

/** TRUSTED_PROXY_HOPS: 1 on Cloud Run alone (default), 2 when a load balancer sits in front of it. */
export function clientIp(req: { headers: Headers }): string | undefined {
  const hops = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS) || 1)
  const seen = (req.headers.get('x-forwarded-for') ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  return seen.at(-hops)
}
