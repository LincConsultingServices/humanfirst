// Server-only module (uses the filesystem). Never import from client components.
import { promises as fs } from 'fs'
import path from 'path'
import { storeCall } from './backend'
import { rateLimited } from './http'
import type { BusinessPlan, FASession, PitchDoc, Portfolio, User, Validation, WaitlistEntry } from './types'

// The website's records. On Cloud Run they live in the Human First Backend's PostgreSQL database (files there
// are erased on every restart). On a developer's computer they are JSON files, one per record, grouped by
// collection. FA_STORE=backend or FA_STORE=file overrides the choice.
const remote = () => (process.env.FA_STORE ? process.env.FA_STORE === 'backend' : !!process.env.K_SERVICE)

const ROOT = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.FA_DATA_DIR || '.data')

type Collections = {
  sessions: FASession
  users: User
  validations: Validation
  pitches: PitchDoc
  plans: BusinessPlan
  portfolios: Portfolio
  waitlist: WaitlistEntry
}
type Name = keyof Collections

const safeId = (id: string) => /^[a-zA-Z0-9_-]{6,80}$/.test(id)

async function dir(name: string) {
  const d = path.join(/*turbopackIgnore: true*/ ROOT, name)
  await fs.mkdir(d, { recursive: true })
  return d
}

export async function get<N extends Name>(name: N, id: string): Promise<Collections[N] | null> {
  if (!safeId(id)) return null
  // A failure must not look like a missing record, or the visitor would be given a new, empty journey.
  if (remote()) return storeCall<Collections[N]>('GET', `docs/${name}/${id}`)
  try {
    const raw = await fs.readFile(path.join(/*turbopackIgnore: true*/ await dir(name), `${id}.json`), 'utf8')
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export async function put<N extends Name>(name: N, id: string, doc: Collections[N]) {
  if (!safeId(id)) throw new Error('bad id')
  if (remote()) {
    await storeCall('PUT', `docs/${name}/${id}`, doc)
    return
  }
  const file = path.join(/*turbopackIgnore: true*/ await dir(name), `${id}.json`)
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(tmp, JSON.stringify(doc, null, 2))
  await fs.rename(tmp, file)
}

type Where = { userId?: string; sessionId?: string; email?: string }

/** Every record of a collection, or only those of one person, one journey or one email address. */
export async function list<N extends Name>(name: N, where: Where = {}): Promise<Collections[N][]> {
  if (remote()) return pages<Collections[N]>(`docs/${name}`, where)
  const filter = (doc: Where) => (Object.keys(where) as (keyof Where)[]).every((k) => doc[k] === where[k])
  const d = await dir(name)
  const files = (await fs.readdir(d)).filter((f) => f.endsWith('.json'))
  const docs: Collections[N][] = []
  for (const f of files) {
    try {
      const doc = JSON.parse(await fs.readFile(path.join(/*turbopackIgnore: true*/ d, f), 'utf8'))
      if (filter(doc)) docs.push(doc)
    } catch {
      /* skip unreadable */
    }
  }
  return docs
}

async function pages<T>(path: string, where: Where = {}): Promise<T[]> {
  const out: T[] = []
  let after: string | number | null = ''
  do {
    const query: URLSearchParams = new URLSearchParams(where)
    if (after) query.set('after', String(after))
    const page: { items: T[]; next: string | number | null } | null = await storeCall('GET', `${path}?${query}`)
    out.push(...(page?.items ?? []))
    after = page?.next ?? null
  } while (after)
  return out
}

export async function findUserByEmail(email: string) {
  const users = await list('users', { email: email.toLowerCase() })
  return users[0] ?? null
}

// ---- analytics events (append-only JSON lines) ----
export async function track(event: string, props: Record<string, unknown> = {}) {
  try {
    if (remote()) {
      await storeCall('POST', 'events', { event, props })
      return
    }
    const d = await dir('events')
    const line = JSON.stringify({ event, at: new Date().toISOString(), ...props }) + '\n'
    await fs.appendFile(path.join(/*turbopackIgnore: true*/ d, 'events.jsonl'), line)
  } catch (e) {
    console.error('[fa] track failed', e)
  }
}

export async function readEvents(): Promise<{ event: string; at: string; sessionId?: string; [k: string]: unknown }[]> {
  if (remote()) return pages('events')
  try {
    const raw = await fs.readFile(path.join(/*turbopackIgnore: true*/ await dir('events'), 'events.jsonl'), 'utf8')
    return raw.split('\n').filter(Boolean).map((l) => JSON.parse(l))
  } catch {
    return []
  }
}

/**
 * True when `key` was used more than `max` times within the window. Counted in the backend's Redis on Cloud Run,
 * so every instance shares the count and a restart does not reset it.
 */
export async function overLimit(key: string, max = 60, windowMs = 3_600_000): Promise<boolean> {
  if (remote()) {
    try {
      return !!(await storeCall<{ limited: boolean }>('POST', 'hits', { key, max, windowMs }))?.limited
    } catch (e) {
      console.error('[fa] shared limit unavailable, counting on this instance only', e)
    }
  }
  return rateLimited(key, max, windowMs)
}

export async function secretFile(): Promise<string> {
  // Dev convenience only: a random secret persisted next to the data.
  const file = path.join(/*turbopackIgnore: true*/ await dir('secrets'), 'auth-secret')
  try {
    return await fs.readFile(file, 'utf8')
  } catch {
    const s = (await import('crypto')).randomBytes(32).toString('hex')
    await fs.writeFile(file, s)
    return s
  }
}
