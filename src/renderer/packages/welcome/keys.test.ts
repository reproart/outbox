import { describe, expect, it, vi } from 'vitest'
import { checkKey, fetchOpenRouterModels, type FetchLike } from './keys'

const answer = (status: number, body: unknown = {}) =>
  vi.fn(async () => ({ status, ok: status >= 200 && status < 300, json: async () => body })) as unknown as FetchLike &
    ReturnType<typeof vi.fn>

describe('checkKey', () => {
  it('says a key is right when the provider answers, with the key in the header and nothing in the address', async () => {
    const f = answer(200)
    expect(await checkKey('deepseek', ' sk-abc ', f)).toEqual({ ok: true })
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(url).toBe('https://api.deepseek.com/models')
    expect(url).not.toContain('sk-abc')
    expect(init.headers.Authorization).toBe('Bearer sk-abc')
  })

  it('tells a wrong key from a key without balance, a limit, and no network', async () => {
    expect(await checkKey('openrouter', 'k', answer(401))).toEqual({ ok: false, reason: 'invalid' })
    expect(await checkKey('openrouter', 'k', answer(403))).toEqual({ ok: false, reason: 'invalid' })
    expect(await checkKey('openrouter', 'k', answer(402))).toEqual({ ok: true })
    expect(await checkKey('openrouter', 'k', answer(429))).toEqual({ ok: true })
    expect(await checkKey('openrouter', 'k', answer(500))).toEqual({ ok: false, reason: 'network' })
    const down = vi.fn(async () => {
      throw new Error('offline')
    }) as unknown as FetchLike
    expect(await checkKey('deepseek', 'k', down)).toEqual({ ok: false, reason: 'network' })
    expect(await checkKey('deepseek', '   ', answer(200))).toEqual({ ok: false, reason: 'empty' })
  })
})

describe('fetchOpenRouterModels', () => {
  it('reads the list, and gives an empty one when it cannot', async () => {
    expect(await fetchOpenRouterModels(answer(200, { data: [{ id: 'a/b' }, { nope: 1 }] }))).toEqual([{ id: 'a/b' }])
    expect(await fetchOpenRouterModels(answer(500))).toEqual([])
    expect(await fetchOpenRouterModels(answer(200, { data: 'x' }))).toEqual([])
  })
})
