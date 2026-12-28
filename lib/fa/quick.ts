// Fixed data and plain rules for the Future Accelerator.
// Everything here is deterministic application logic (no AI): the 5 U's questions,
// the location guess, the AI-risk rule, the score verdict and the War Room pitch link.
import type { FiveU, HumanEdge, Idea, Risk } from './types'

// The 5 U's, worded as in the playbook (Station 2 – INSIDE: The 5 U's table).
// Visitors answer in their own words: three short things per U, a few words each.
export const FIVE_U: { key: keyof FiveU; u: string; name: string; icon: string; question: string; hint: string; example: string; tip?: string; optional?: boolean }[] = [
  { key: 'love', u: 'U1', name: 'LOVE', icon: '❤️ HEART', question: 'WHAT MAKES YOU HAPPY?',
    hint: "Hobbies you lose track of time doing, content you binge, things you'd do all day for free.",
    example: 'e.g. gaming, fixing sneakers, cooking for family, anime, gym, watching reels' },
  { key: 'help', u: 'U2', name: 'HELP', icon: '🤝 HANDS', question: 'WHAT DO PEOPLE ALWAYS COME TO YOU FOR?',
    hint: "The compliment you always get, what's easy for you but hard for others, the advice friends ask you for.",
    example: 'e.g. calming people down, explaining math, picking outfits, fixing phones, planning trips',
    tip: 'Check your social media and see which type of content your feed is filled with.' },
  { key: 'learned', u: 'U3', name: 'LEARNED', icon: '🧠 HEAD', question: 'WHAT SKILLS DID YOU EARN?',
    hint: 'From school, college, courses, a job, a sport, church, a club, a certificate.',
    example: 'e.g. Excel, coding basics, first aid, customer service, Spanish, teamwork from soccer' },
  { key: 'survived', u: 'U4', name: 'SURVIVED', icon: '👁️ EYES', question: 'WHAT PAIN AND BATTLES YOU SURVIVED?',
    hint: "A hard thing you went through, a problem that hurt you, what it forced you to learn. Write only what you're comfortable sharing.",
    example: "e.g. moving countries, being bullied, a parent's illness, failing a class, money stress at home", optional: true },
  { key: 'walked', u: 'U5', name: 'WALKED', icon: '👟 FEET', question: 'WHAT IS YOUR JOURNEY?',
    hint: 'Everything that shaped you: the problems you solved alone, hard times you came through, how you learn, think, move or feel (including any disability, trauma or health condition), and the communities you know from the inside. Share only what feels comfortable.',
    example: 'e.g. translating for my parents, first in family at college, caring for a sibling, small-town life, ADHD helps me hyper focus, dyslexia taught me to learn by listening, using a wheelchair showed me which places aren\'t accessible', optional: true },
]

// Three answers per U on screen; at least MIN_ANSWERS before moving to the next question.
export type FiveUAnswers = Record<keyof FiveU, string[]>
export const MIN_ANSWERS = 2
export const emptyAnswers = (): FiveUAnswers => ({ love: ['', '', ''], help: ['', '', ''], learned: ['', '', ''], survived: ['', '', ''], walked: ['', '', ''] })
export const answeredCount = (list: string[]) => list.filter((a) => a.trim().length >= 2).length
/** The three answers are stored (and sent to the AI) as one line per U: "a; b; c". */
export const toFiveU = (a: FiveUAnswers): FiveU =>
  Object.fromEntries(Object.entries(a).map(([k, list]) => [k, list.map((x) => x.trim()).filter((x) => x.length >= 2).join('; ')])) as unknown as FiveU
export const fromFiveU = (f: FiveU): FiveUAnswers =>
  Object.fromEntries(Object.entries(f).map(([k, v]) => [k, [...String(v).split(/\s*;\s*/).filter(Boolean), '', '', ''].slice(0, 3)])) as unknown as FiveUAnswers

// Location from the browser's time zone: no GPS and no permission prompt. Country-level only,
// because a time zone covers a whole region; the visitor can change it with one tap.
const TZ_COUNTRY: Record<string, string> = {
  'Asia/Kolkata': 'India', 'Asia/Calcutta': 'India', 'Asia/Dubai': 'United Arab Emirates', 'Asia/Singapore': 'Singapore',
  'Asia/Karachi': 'Pakistan', 'Asia/Dhaka': 'Bangladesh', 'Asia/Colombo': 'Sri Lanka', 'Asia/Kathmandu': 'Nepal',
  'Asia/Kuala_Lumpur': 'Malaysia', 'Asia/Manila': 'Philippines', 'Asia/Jakarta': 'Indonesia', 'Asia/Riyadh': 'Saudi Arabia',
  'Asia/Qatar': 'Qatar', 'Asia/Bangkok': 'Thailand', 'Asia/Ho_Chi_Minh': 'Vietnam', 'Asia/Saigon': 'Vietnam',
  'Asia/Tokyo': 'Japan', 'Asia/Shanghai': 'China', 'Asia/Hong_Kong': 'Hong Kong', 'Asia/Seoul': 'South Korea',
  'Europe/London': 'United Kingdom', 'Europe/Dublin': 'Ireland', 'Europe/Berlin': 'Germany', 'Europe/Paris': 'France',
  'Europe/Madrid': 'Spain', 'Europe/Rome': 'Italy', 'Europe/Amsterdam': 'Netherlands',
  'Africa/Lagos': 'Nigeria', 'Africa/Nairobi': 'Kenya', 'Africa/Johannesburg': 'South Africa', 'Africa/Cairo': 'Egypt',
  'America/Toronto': 'Canada', 'America/Vancouver': 'Canada', 'America/Mexico_City': 'Mexico', 'America/Sao_Paulo': 'Brazil',
  'Pacific/Auckland': 'New Zealand',
}

export function guessLocation(): { city: string; state: string; country: string } {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    if (TZ_COUNTRY[tz]) return { city: '', state: '', country: TZ_COUNTRY[tz] }
    if (tz.startsWith('America/')) return { city: '', state: '', country: 'United States' }
    if (tz.startsWith('Australia/')) return { city: '', state: '', country: 'Australia' }
  } catch {
    /* fall through */
  }
  return { city: '', state: '', country: '' }
}

export const locationLabel = (l?: { city: string; state: string; country: string }) =>
  l ? [l.city, l.state, l.country].filter(Boolean).join(', ') : ''

// AI disruption risk from the five human-edge factors (each 0–2). A fixed rule, so the
// same factors always give the same badge.
export function riskFromEdge(h: HumanEdge): Risk {
  const total = h.trust + h.presence + h.judgment + h.local + h.relationships
  if (total >= 7) return 'Low'
  if (total >= 4) return 'Neutral'
  return 'High'
}

// Playbook Station 4: "Sort both tables safest first (Low risk at the top)."
const RISK_ORDER: Record<Risk, number> = { Low: 0, Neutral: 1, High: 2 }
export const safestFirst = <T extends { risk: Risk }>(items: T[]) => [...items].sort((a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk])

// Plain-language verdict for the 100-point validation score, on the same cut-offs as
// GO (70+) / CONDITIONAL GO (50–69) / NO-GO (below 50).
export function scoreVerdict(total: number): { label: 'GOOD' | 'FAIR' | 'POOR'; meaning: string } {
  if (total >= 70) return { label: 'GOOD', meaning: 'This is a good idea to build on. Test it with real customers next.' }
  if (total >= 50) return { label: 'FAIR', meaning: 'This idea has potential, but some important parts are weak or untested. Fix the low scores below first.' }
  return { label: 'POOR', meaning: 'This idea is weak right now. Look at the low scores and the pivots below before you spend money on it.' }
}

// The War Room pitch ("Because I have… / I see a problem… / My solution is…") for any idea.
// Built from the idea's own fields, so switching ideas never needs another AI call.
export function pitchFor(idea: Idea, advantage: string) {
  return { advantage, problem: idea.problem, solution: idea.solution }
}

export const WAR_ROOM_URL = 'https://enterthewarroom.humanfirstbykk.com/'
// Same destination as the CEO City card on the Experience page.
export const CEO_CITY_URL = 'https://ceocity.humanfirstbykk.com/'
// The same booking link the site header and hero use.
export const BOOKING_URL = 'https://calendly.com/kk-humanfirst/30min'

export function warRoomUrl(ref: string | undefined, title: string, from = 'future_accelerator') {
  const q = new URLSearchParams({ utm_source: 'humanfirst', utm_medium: from })
  if (ref) q.set('hf_ref', ref)
  if (title) q.set('hf_idea', title.slice(0, 120))
  return `${WAR_ROOM_URL}?${q.toString()}`
}

export const riskLegend = {
  Low: 'Strong human advantage and lower likelihood of full AI replacement.',
  Neutral: 'AI may automate some tasks, but human involvement remains important.',
  High: 'Greater exposure to automation and AI-driven disruption.',
}

export const humanEdgeFactors = [
  { key: 'trust', label: 'Human Trust' },
  { key: 'presence', label: 'Physical Presence' },
  { key: 'judgment', label: 'Judgment' },
  { key: 'local', label: 'Local Knowledge' },
  { key: 'relationships', label: 'Long-term Relationships' },
] as const
