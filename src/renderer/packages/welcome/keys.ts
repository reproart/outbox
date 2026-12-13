import type { OpenRouterModel } from '@shared/welcome'

/**
 * Checking a key before it is trusted: one cheap request that costs nothing, so a wrong key is told at once and not
 * found out in the first chat. A key that is right but out of balance or over a limit counts as right.
 */

export type KeyCheck = { ok: true } | { ok: false; reason: 'empty' | 'invalid' | 'network' }

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; signal?: AbortSignal }
) => Promise<{ status: number; ok: boolean; json(): Promise<unknown> }>

/**
 * The request of the app itself (with its proxy setting, and whatever way the app takes to the network), not a bare
 * `fetch`. An answer with an error status comes back as an answer, not as an exception.
 */
export const appFetch: FetchLike = async (url, init) => {
  const { createModelDependencies } = await import('@/adapters')
  const deps = await createModelDependencies()
  try {
    return await deps.request.apiRequest({
      url,
      method: init.method,
      headers: init.headers,
      signal: init.signal,
      retry: 0,
    })
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode
    if (typeof status === 'number') return { status, ok: false, json: async () => ({}) }
    throw err
  }
}

const URLS = {
  deepseek: 'https://api.deepseek.com/models',
  openrouter: 'https://openrouter.ai/api/v1/auth/key',
} as const

export async function checkKey(
  provider: keyof typeof URLS,
  key: string,
  fetchImpl: FetchLike = appFetch,
  timeoutMs = 10_000
): Promise<KeyCheck> {
  const clean = key.trim()
  if (!clean) return { ok: false, reason: 'empty' }
  try {
    const res = await fetchImpl(URLS[provider], {
      method: 'GET',
      headers: { Authorization: `Bearer ${clean}` },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (res.status === 401 || res.status === 403) return { ok: false, reason: 'invalid' }
    // right key, no money (402) or too many requests (429) is still a right key
    if (res.ok || res.status === 402 || res.status === 429) return { ok: true }
    return { ok: false, reason: 'network' }
  } catch {
    return { ok: false, reason: 'network' }
  }
}

/** The models of OpenRouter, from its public list (no key needed); an empty list when it cannot be had */
export async function fetchOpenRouterModels(
  fetchImpl: FetchLike = appFetch,
  timeoutMs = 15_000
): Promise<OpenRouterModel[]> {
  try {
    const res = await fetchImpl('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      headers: {},
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return []
    const json = (await res.json()) as { data?: OpenRouterModel[] }
    return Array.isArray(json.data) ? json.data.filter((m) => m && typeof m.id === 'string') : []
  } catch {
    return []
  }
}
