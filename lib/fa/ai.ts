// Server-only LLM access. API keys and prompts never reach the browser.
// Provider: Google Gemini when GEMINI_API_KEY is set (primary), otherwise Claude when ANTHROPIC_API_KEY is set.
// With neither key, AI features return a clear error. Sample (demo) content is used only when FA_DEMO=1.
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod/v4'

const MODEL = process.env.FA_CLAUDE_MODEL || 'claude-opus-5-5'
// The 50-second survey's single request can use a different (faster) model if you set FA_FAST_MODEL.
const FAST_MODEL = process.env.FA_CLAUDE_FAST_MODEL || MODEL
// Server-side refusal fallback: if the model declines, the API re-runs the request
// on a fallback model inside the same call.
const BETAS = ['server-side-fallback-2026-07-01']

const geminiOn = () => !!process.env.GEMINI_API_KEY
const claudeOn = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)
export const aiEnabled = () => geminiOn() || claudeOn()
/** Sample content only when explicitly switched on (FA_DEMO=1) and no AI key is set. Never used to hide a failed AI call. */
export const demoMode = () => !aiEnabled() && process.env.FA_DEMO === '1'
const notConfigured = () => new AIError('The AI is not set up on this server yet (GEMINI_API_KEY is missing).', 503)

let _client: Anthropic | null = null
const client = () => (_client ??= new Anthropic())

export class AIError extends Error {
  status: number
  constructor(message: string, status = 502) {
    super(message)
    this.status = status
  }
}

function toAIError(e: unknown): AIError {
  if (e instanceof AIError) return e
  if (e instanceof Anthropic.RateLimitError) return new AIError('The AI is busy right now. Please try again in a moment.', 429)
  if (e instanceof Anthropic.AuthenticationError) return new AIError('AI is not configured correctly (authentication failed).', 500)
  if (e instanceof Anthropic.BadRequestError) {
    console.error('[fa] bad request', e.message)
    return new AIError('The AI request was rejected. Please try again.', 500)
  }
  if (e instanceof Anthropic.APIError) return new AIError('The AI service had a problem. Please try again.', 502)
  console.error('[fa] ai error', e)
  return new AIError('Something went wrong talking to the AI. Please try again.', 500)
}

export type Turn = { role: 'user' | 'assistant'; content: string }

type GenerateOpts<S extends z.ZodType> = {
  system: string
  prompt: string
  schema: S
  history?: Turn[]
  effort?: 'low' | 'medium' | 'high'
  fast?: boolean
  /** Files sent with the prompt, e.g. an uploaded resume PDF (base64). */
  files?: { mimeType: 'application/pdf'; data: string }[]
}

/** One structured call: returns data validated against the Zod schema. */
export async function generate<S extends z.ZodType>(opts: GenerateOpts<S>): Promise<z.infer<S>> {
  if (geminiOn()) return geminiGenerate(opts)
  if (claudeOn()) return claudeGenerate(opts)
  throw notConfigured()
}

/** Plain conversational reply (validator advisor chat). */
export async function chat(system: string, history: Turn[]): Promise<string> {
  if (geminiOn()) return geminiChat(system, history)
  if (claudeOn()) return claudeChat(system, history)
  throw notConfigured()
}

/** Live web research. Returns notes + the source URLs it read. Best-effort: the report says when it found nothing. */
export async function research(system: string, query: string): Promise<{ notes: string; sources: { title: string; url: string }[] }> {
  try {
    if (geminiOn()) return await geminiResearch(system, query)
    if (claudeOn()) return await claudeResearch(system, query)
  } catch (e) {
    console.error('[fa] research failed', e instanceof Error ? e.message : e)
  }
  return { notes: '', sources: [] }
}

// ---------------------------------------------------------------- Claude (alternative provider)

async function claudeGenerate<S extends z.ZodType>(opts: GenerateOpts<S>): Promise<z.infer<S>> {
  try {
    const res = await client().beta.messages.parse({
      model: opts.fast ? FAST_MODEL : MODEL,
      max_tokens: 16000,
      betas: BETAS,
      fallbacks: 'default',
      output_config: { effort: opts.effort ?? 'medium', format: betaZodOutputFormat(opts.schema) },
      system: opts.system,
      messages: [
        ...(opts.history ?? []),
        {
          role: 'user',
          content: opts.files?.length
            ? [
                ...opts.files.map((f) => ({ type: 'document' as const, source: { type: 'base64' as const, media_type: f.mimeType, data: f.data } })),
                { type: 'text' as const, text: opts.prompt },
              ]
            : opts.prompt,
        },
      ],
    })
    if (res.stop_reason === 'refusal') throw new AIError('The AI could not help with that request. Try rephrasing your answer.', 422)
    if (res.stop_reason === 'max_tokens') throw new AIError('The response was cut off. Please try again.', 502)
    if (res.parsed_output == null) throw new AIError('The AI response could not be read. Please try again.', 502)
    return res.parsed_output as z.infer<S>
  } catch (e) {
    throw toAIError(e)
  }
}

async function claudeChat(system: string, history: Turn[]): Promise<string> {
  try {
    const res = await client().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: BETAS,
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system,
      messages: history,
    })
    if (res.stop_reason === 'refusal') throw new AIError('The advisor could not help with that request.', 422)
    return res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim()
  } catch (e) {
    throw toAIError(e)
  }
}

async function claudeResearch(system: string, query: string): Promise<{ notes: string; sources: { title: string; url: string }[] }> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: query }]
  const sources = new Map<string, { title: string; url: string }>()
  let notes = ''
  try {
    for (let i = 0; i < 4; i++) {
      const res = await client().beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: BETAS,
        fallbacks: 'default',
        output_config: { effort: 'medium' },
        system,
        tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 6 }],
        messages,
      })
      for (const b of res.content) {
        if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
          for (const r of b.content) if (r.type === 'web_search_result') sources.set(r.url, { title: r.title, url: r.url })
        }
        if (b.type === 'text') notes += b.text
      }
      if (res.stop_reason === 'pause_turn') {
        messages.push({ role: 'assistant', content: res.content })
        continue
      }
      break
    }
  } catch (e) {
    // Research is best-effort: the report says clearly when it could not be done.
    console.error('[fa] research failed', e)
    return { notes: '', sources: [] }
  }
  return { notes: notes.trim(), sources: [...sources.values()].slice(0, 20) }
}

// ---------------------------------------------------------------- Google Gemini (primary provider)
// Server-side REST calls only. The key travels in the x-goog-api-key header, never in a URL,
// a log line or a response to the browser.

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models'
// gemini-2.5-flash is closed to new Google AI accounts, so the default is the current Flash model.
const GEMINI_MODEL = () => process.env.FA_MODEL || 'gemini-3.5-flash'
// Used automatically when the main model is overloaded (503/429) so the visitor still gets a real answer.
const GEMINI_BACKUP = () => process.env.FA_BACKUP_MODEL || 'gemini-3.5-flash-lite'
const THINKING: Record<'low' | 'medium' | 'high', string> = { low: 'low', medium: 'medium', high: 'high' }

type GeminiPart = { text?: string; thought?: boolean }
type GeminiRes = {
  candidates?: {
    content?: { parts?: GeminiPart[] }
    finishReason?: string
    groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] }
  }[]
  promptFeedback?: { blockReason?: string }
  error?: { code?: number; message?: string; status?: string }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const busy = (status: number) => status === 429 || status === 500 || status === 503 || status === 504

/** One Gemini request with retries on overload, then one try on the backup model. */
async function geminiCall(body: Record<string, unknown>, timeoutMs: number): Promise<GeminiRes> {
  const models = [GEMINI_MODEL(), GEMINI_MODEL(), GEMINI_BACKUP()]
  let last: { status: number; message: string } = { status: 0, message: '' }
  for (let i = 0; i < models.length; i++) {
    let res: Response
    try {
      res = await fetch(`${GEMINI_URL}/${models[i]}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (e) {
      last = { status: 504, message: e instanceof Error ? e.name : 'network error' }
      if (i < models.length - 1) continue
      break
    }
    const data = (await res.json().catch(() => ({}))) as GeminiRes
    if (res.ok) return data
    last = { status: res.status, message: data.error?.message ?? res.statusText }
    if (!busy(res.status)) break
    if (i < models.length - 1) await sleep(800 * (i + 1))
  }
  console.error('[fa] gemini error', last.status, last.message.slice(0, 200))
  if (last.status === 429) throw new AIError('The AI is busy right now. Please try again in a moment.', 429)
  if (last.status === 401 || last.status === 403) throw new AIError('AI is not configured correctly (the Gemini key was rejected).', 500)
  if (last.status === 400 || last.status === 404) throw new AIError('The AI request was rejected. Please try again.', 500)
  if (last.status === 504) throw new AIError('The AI took too long to answer. Please try again.', 504)
  throw new AIError('The AI service had a problem. Please try again.', 502)
}

const textOf = (r: GeminiRes) => (r.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim()

function checkFinish(r: GeminiRes) {
  if (r.promptFeedback?.blockReason) throw new AIError('The AI could not help with that request. Try rephrasing your answer.', 422)
  const reason = r.candidates?.[0]?.finishReason
  if (reason === 'SAFETY' || reason === 'PROHIBITED_CONTENT' || reason === 'BLOCKLIST') throw new AIError('The AI could not help with that request. Try rephrasing your answer.', 422)
}

const contentsOf = (history: Turn[]) => history.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] }))

function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> | undefined {
  try {
    const js = z.toJSONSchema(schema) as Record<string, unknown>
    delete js.$schema
    return js
  } catch {
    return undefined
  }
}

function parseJson(text: string): unknown {
  const t = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  return JSON.parse(t)
}

async function geminiGenerate<S extends z.ZodType>(opts: GenerateOpts<S>): Promise<z.infer<S>> {
  const schema = jsonSchemaOf(opts.schema)
  const system = schema
    ? opts.system
    : `${opts.system}\n\nReply with JSON only, matching this structure:\n${JSON.stringify(toJSONSchemaSafe(opts.schema))}`
  const history: Turn[] = [...(opts.history ?? []), { role: 'user', content: opts.prompt }]
  const promptAt = opts.history?.length ?? 0
  const filesParts = (opts.files ?? []).map((f) => ({ inlineData: { mimeType: f.mimeType, data: f.data } }))
  // Validate every answer against the schema; on invalid JSON, ask again (twice at most).
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await geminiCall(
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: contentsOf(history).map((c, i) => (i === promptAt && filesParts.length ? { ...c, parts: [...filesParts, ...c.parts] } : c)),
        generationConfig: {
          responseMimeType: 'application/json',
          ...(schema ? { responseJsonSchema: schema } : {}),
          thinkingConfig: { thinkingLevel: THINKING[opts.effort ?? 'medium'] },
          maxOutputTokens: 16000,
        },
      },
      90_000,
    )
    checkFinish(res)
    const text = textOf(res)
    let problem = ''
    try {
      const parsed = opts.schema.safeParse(parseJson(text))
      if (parsed.success) return parsed.data as z.infer<S>
      problem = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'root'}: ${i.message}`).join('; ')
    } catch {
      problem = res.candidates?.[0]?.finishReason === 'MAX_TOKENS' ? 'the JSON was cut off; be more concise' : 'the reply was not valid JSON'
    }
    console.warn('[fa] gemini output invalid, retrying:', problem.slice(0, 200))
    if (attempt === 0 && text) history.push({ role: 'assistant', content: text.slice(0, 20000) })
    if (attempt === 0) history.push({ role: 'user', content: `Your last reply did not match the required JSON structure (${problem}). Reply again with the complete, valid JSON only.` })
  }
  throw new AIError('The AI response could not be read. Please try again.', 502)
}

function toJSONSchemaSafe(schema: z.ZodType) {
  try {
    return z.toJSONSchema(schema)
  } catch {
    return {}
  }
}

async function geminiChat(system: string, history: Turn[]): Promise<string> {
  const res = await geminiCall(
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: contentsOf(history),
      generationConfig: { thinkingConfig: { thinkingLevel: 'low' }, maxOutputTokens: 4000 },
    },
    60_000,
  )
  checkFinish(res)
  const text = textOf(res)
  if (!text) throw new AIError('The advisor did not answer. Please try again.', 502)
  return text
}

async function geminiResearch(system: string, query: string) {
  const res = await geminiCall(
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: query }] }],
      tools: [{ google_search: {} }],
      generationConfig: { thinkingConfig: { thinkingLevel: 'low' }, maxOutputTokens: 8000 },
    },
    120_000,
  )
  const sources = new Map<string, { title: string; url: string }>()
  for (const c of res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []) {
    if (c.web?.uri) sources.set(c.web.uri, { title: c.web.title || c.web.uri, url: c.web.uri })
  }
  return { notes: textOf(res), sources: [...sources.values()].slice(0, 20) }
}
