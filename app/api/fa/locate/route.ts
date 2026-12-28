import { NextRequest } from 'next/server'
import { z } from 'zod'
import { fail, json } from '@/lib/fa/http'
import { clientIp } from '@/lib/fa/client-ip'
import { overLimit } from '@/lib/fa/store'

export const dynamic = 'force-dynamic'

// Turns the visitor's device coordinates (shared only after they allow it in the browser) into a city and
// state, using OpenStreetMap's Nominatim. The lookup runs here so the visitor's IP address is not sent to a
// third party. Coordinates are rounded to about 1 km and never stored or logged.
const Body = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })

// Nominatim's usage policy: at most one request per second from this server, and an identifying User-Agent.
let last = 0
const cache = new Map<string, { city: string; state: string; country: string }>()

export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail('Location was not readable. Please type your city and state.')
  const ip = clientIp(req) ?? 'local'
  if (await overLimit(`locate:${ip}`, 20)) return fail('Too many location lookups. Please type your city and state.', 429)

  const lat = Math.round(parsed.data.lat * 100) / 100
  const lon = Math.round(parsed.data.lon * 100) / 100
  const key = `${lat},${lon}`
  const hit = cache.get(key)
  if (hit) return json(hit)

  const wait = last + 1100 - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  last = Date.now()
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&addressdetails=1&accept-language=en&lat=${lat}&lon=${lon}`
    const res = await fetch(url, { headers: { 'user-agent': 'humanfirstbykk-website/1.0 (future-accelerator location lookup)' }, signal: AbortSignal.timeout(8000) })
    if (!res.ok) throw new Error(`nominatim ${res.status}`)
    const a = ((await res.json()) as { address?: Record<string, string> }).address ?? {}
    const place = {
      city: a.city || a.town || a.village || a.municipality || a.hamlet || a.suburb || a.county || '',
      state: a.state || a.region || a.province || a.state_district || '',
      country: a.country || '',
    }
    if (!place.city && !place.state) return fail("We couldn't find a city for your location. Please type your city and state.", 404)
    if (cache.size > 5000) cache.clear()
    cache.set(key, place)
    return json(place)
  } catch {
    return fail("We couldn't look up your location right now. Please type your city and state.", 502)
  }
}
