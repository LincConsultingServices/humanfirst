import type { ValidationReport } from './types'

/** Reports carry each source's full link inside the sentence. Readers get its number in the Sources list instead: "[3]". */
export function shortSources(r: ValidationReport): ValidationReport {
  const number = new Map(r.sources.map((s, i) => [s.url, i + 1]))
  const text = (t: string) =>
    t.replace(/(?:\s*\[https?:\/\/[^\]\s]+\])+/g, (group) => {
      const found = [...group.matchAll(/\[(https?:[^\]\s]+)\]/g)].map((m) => number.get(m[1])).filter((n): n is number => !!n)
      return found.length ? ` [${[...new Set(found)].join(', ')}]` : ''
    })
  const walk = (v: unknown): unknown =>
    typeof v === 'string' ? text(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v
  return { ...(walk(r) as ValidationReport), sources: r.sources }
}
