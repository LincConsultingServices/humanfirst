'use client'

// "Describe your idea…" chat box on the Future Accelerator start page.
// Sending hands the idea to the AI idea advisor (the validator's chat), which signs the visitor in first if needed.
// The text travels in sessionStorage, never in the URL.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowUp, Hash, Link2, Mic, Paperclip, X } from 'lucide-react'

export const IDEA_DRAFT_KEY = 'hf_fa_idea_chat'
const MIN = 10
const MAX = 2000
const STARTERS = ['An app that helps ', 'A service for ', 'A small business that ', 'A course that teaches ']

type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null }

export function IdeaComposer() {
  const router = useRouter()
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [showUrl, setShowUrl] = useState(false)
  const [showTags, setShowTags] = useState(false)
  const [listening, setListening] = useState(false)
  const [canSpeak, setCanSpeak] = useState(false)
  const rec = useRef<Recognition | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
    setCanSpeak(!!(w.SpeechRecognition || w.webkitSpeechRecognition))
  }, [])
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [text])

  const ready = text.trim().length >= MIN
  const urlOk = !url.trim() || /^https?:\/\/\S+\.\S+/.test(url.trim())

  function send() {
    if (!ready || !urlOk) return
    sessionStorage.setItem(IDEA_DRAFT_KEY, JSON.stringify({ text: text.trim().slice(0, MAX), url: url.trim() }))
    router.push('/future-accelerator/validator?from=chat')
  }

  function speak() {
    if (listening) return rec.current?.stop()
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
    const R = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!R) return
    const r = new R()
    r.lang = navigator.language || 'en-US'
    r.interimResults = false
    r.continuous = false
    const before = text
    r.onresult = (e) => {
      const said = Array.from(e.results).map((x) => x[0].transcript).join(' ')
      setText(`${before}${before && !before.endsWith(' ') ? ' ' : ''}${said}`.slice(0, MAX))
    }
    r.onend = () => setListening(false)
    rec.current = r
    setListening(true)
    r.start()
  }

  // Ring: fills up to the minimum length, then turns gold.
  const pct = Math.min(1, text.trim().length / MIN)
  const C = 2 * Math.PI * 8

  const icon = 'flex h-9 w-9 items-center justify-center rounded-lg text-fa-body hover:bg-fa-tint hover:text-fa-primary'
  return (
    <div className="rounded-2xl border border-fa-line bg-fa-surface p-3 md:p-4 shadow-[0_0_0_1px_rgba(255,255,255,0.02)] focus-within:border-fa-primary">
      <label htmlFor="fa-idea" className="sr-only">Describe your idea</label>
      <textarea
        id="fa-idea"
        ref={box}
        rows={1}
        maxLength={MAX}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            send()
          }
        }}
        placeholder="Describe your idea…"
        className="w-full resize-none bg-transparent px-2 pt-1 text-base text-fa-ink placeholder:text-fa-faint focus:outline-none"
      />
      {showUrl && (
        <div className="mx-2 mt-2 flex items-center gap-2 rounded-lg border border-fa-tint2 px-3 py-2">
          <Link2 className="h-4 w-4 shrink-0 text-fa-muted" aria-hidden />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Website or link (optional) https://…"
            aria-label="Website or link for your idea"
            className="w-full bg-transparent text-sm text-fa-ink placeholder:text-fa-faint focus:outline-none"
          />
          <button type="button" onClick={() => { setUrl(''); setShowUrl(false) }} aria-label="Remove link" className="text-fa-faint hover:text-fa-ink"><X className="h-4 w-4" /></button>
        </div>
      )}
      {!urlOk && <p className="mx-2 mt-1 text-xs text-fa-danger">The link must start with https://</p>}
      {showTags && (
        <div className="mx-2 mt-2 flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { setText(s); setShowTags(false); setTimeout(() => box.current?.focus(), 0) }}
              className="rounded-full border border-fa-line px-3 py-1 text-xs text-fa-body hover:border-fa-primary hover:text-fa-primary"
            >
              {s.trim()}…
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center gap-1">
        <button type="button" className={icon} onClick={() => setShowTags((v) => !v)} aria-label="Idea starters" aria-expanded={showTags} title="Idea starters"><Hash className="h-5 w-5" /></button>
        <button type="button" className={icon} onClick={() => setShowUrl(true)} aria-label="Add a website or link" title="Add a website or link"><Paperclip className="h-5 w-5" /></button>
        <div className="ml-auto flex items-center gap-1">
          <svg width="22" height="22" viewBox="0 0 22 22" className="mx-2" role="img" aria-label={ready ? 'Ready to send' : `Write at least ${MIN} characters`}>
            <circle cx="11" cy="11" r="8" fill="none" stroke="#C3D5F0" strokeWidth="2.5" />
            <circle cx="11" cy="11" r="8" fill="none" stroke={ready ? '#3B62C4' : '#5B8DEF'} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 11 11)" />
          </svg>
          {canSpeak && (
            <button type="button" className={`${icon} ${listening ? 'text-fa-primary animate-pulse' : ''}`} onClick={speak} aria-label={listening ? 'Stop voice typing' : 'Voice typing'} aria-pressed={listening} title="Voice typing">
              <Mic className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={send}
            disabled={!ready || !urlOk}
            aria-label="Send to the idea advisor"
            className="flex h-10 w-10 items-center justify-center rounded-lg bg-fa-primary text-white transition-opacity hover:opacity-90 disabled:bg-fa-tint2 disabled:text-fa-faint"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  )
}
