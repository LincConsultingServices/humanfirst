'use client'

export async function api<T = any>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    method: init?.method ?? (init?.json !== undefined ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  const message = typeof data.error === 'string' ? data.error : data.error?.message // backend errors are { code, message }
  if (!res.ok) throw Object.assign(new Error(message || `Request failed (${res.status})`), { status: res.status, code: data.error?.code })
  return data as T
}

/** Human First Backend, through the same-origin proxy (/api/backend/*). Responses are { data, meta }. */
export const backend = <T = any>(path: string, json?: unknown, init?: RequestInit) =>
  api<{ data: T; meta: { requestId: string; reused?: boolean; nextCursor?: string | null } }>(`/api/backend/${path}`, { ...init, ...(json === undefined ? {} : { json }) })

export function trackEvent(event: string, props: Record<string, string | number | boolean> = {}) {
  fetch('/api/fa/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event, props }),
    keepalive: true,
  }).catch(() => {})
}

export const rid = () => Math.random().toString(36).slice(2, 10)
