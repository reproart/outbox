/**
 * The last requests sent to a model, kept in memory for the debug endpoint of the local API (see docs/local-api.md):
 * what really went out, the tail of the message and the schemas of the tools included. Nothing is kept unless the
 * debug endpoint is on, and nothing leaves the computer through it except to a program that has the token.
 */

export interface CapturedRequest {
  at: number
  chatId: string
  provider?: string
  model?: string
  /** the messages as they went to the model, the system prompt and the tail of the last message included */
  messages: unknown
  tools: { name: string; description?: string; inputSchema?: unknown }[]
  /** the per-request block that was put at the start of the last user message */
  tail: string
}

const KEEP = 5
const STRING_MAX = 20_000

let enabled = false
const kept: CapturedRequest[] = []

export function setCaptureEnabled(on: boolean) {
  enabled = on
  if (!on) kept.length = 0
}

/** Keeps a request when capturing is on; `make` is called only then, so nothing is built for nothing */
export function captureRequest(make: () => CapturedRequest) {
  if (!enabled) return
  try {
    kept.unshift(make())
    kept.length = Math.min(kept.length, KEEP)
  } catch (err) {
    console.warn('could not keep a request for the debug endpoint', err)
  }
}

/** A value as JSON for the debug endpoint: long texts and pictures are cut so that the answer stays readable */
export function trimForDebug(value: unknown): unknown {
  if (typeof value === 'string') {
    if (value.startsWith('data:')) return `${value.slice(0, 64)}…[data, ${value.length} chars]`
    return value.length > STRING_MAX ? `${value.slice(0, STRING_MAX)}…[cut, ${value.length} chars]` : value
  }
  if (Array.isArray(value)) return value.map(trimForDebug)
  if (value && typeof value === 'object') {
    if (value instanceof Uint8Array) return `[${value.byteLength} bytes]`
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, trimForDebug(v)]))
  }
  return value
}

export function lastRequests(count: number): unknown[] {
  return kept.slice(0, count).map((r) => trimForDebug(r))
}
