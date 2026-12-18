// @vitest-environment node
import type { LanguageModelV3CallOptions } from '@ai-sdk/provider'
import { describe, expect, it } from 'vitest'
import { EFFORT_HEADER, effortMiddleware, fetchWithEffort } from './deepseek'

const params = (providerOptions?: LanguageModelV3CallOptions['providerOptions']) =>
  ({ prompt: [], headers: { 'x-other': '1' }, providerOptions }) as unknown as LanguageModelV3CallOptions

// biome-ignore lint/suspicious/noExplicitAny: the middleware's own signature carries more than the test needs
const transform = (p: LanguageModelV3CallOptions) => (effortMiddleware.transformParams as any)({ params: p })

describe('DeepSeek reasoning_effort', () => {
  it('goes from the provider options into a header of the call', async () => {
    const out = await transform(params({ deepseek: { thinking: { type: 'enabled' }, reasoningEffort: 'max' } }))
    expect(out.headers).toEqual({ 'x-other': '1', [EFFORT_HEADER]: 'max' })
    // nothing to send: the call is left as it is
    const plain = params({ deepseek: { thinking: { type: 'enabled' } } })
    expect(await transform(plain)).toBe(plain)
  })

  it('goes from the header into the request body, and the header does not reach the server', async () => {
    let seen: { headers: Headers; body: string } | null = null
    const inner = (async (_url: unknown, init?: RequestInit) => {
      seen = { headers: new Headers(init?.headers), body: String(init?.body) }
      return new Response('{}')
    }) as typeof fetch
    await fetchWithEffort(inner)('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { authorization: 'Bearer k', [EFFORT_HEADER]: 'high', 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'deepseek-v4-pro', thinking: { type: 'enabled' } }),
    })
    expect(JSON.parse(seen!.body)).toEqual({
      model: 'deepseek-v4-pro',
      thinking: { type: 'enabled' },
      reasoning_effort: 'high',
    })
    expect(seen!.headers.has(EFFORT_HEADER)).toBe(false)
    expect(seen!.headers.get('authorization')).toBe('Bearer k')
  })

  it('leaves a request without the header untouched', async () => {
    let init: RequestInit | undefined
    const inner = (async (_url: unknown, i?: RequestInit) => {
      init = i
      return new Response('{}')
    }) as typeof fetch
    const own = { method: 'POST', headers: { a: 'b' }, body: '{"x":1}' }
    await fetchWithEffort(inner)('https://x', own)
    expect(init).toBe(own)
  })
})

describe('through the AI SDK to a server', () => {
  it('the request has reasoning_effort next to thinking, and no private header', async () => {
    const { createServer } = await import('node:http')
    const { createDeepSeek } = await import('@ai-sdk/deepseek')
    const { generateText, wrapLanguageModel } = await import('ai')
    const seen: { body: Record<string, unknown>; headers: Record<string, unknown> }[] = []
    const server = createServer((req, res) => {
      let raw = ''
      req.on('data', (c) => {
        raw += c
      })
      req.on('end', () => {
        seen.push({ body: JSON.parse(raw), headers: req.headers })
        res.setHeader('content-type', 'application/json')
        res.end(
          JSON.stringify({
            id: 'x',
            created: 1,
            model: 'deepseek-v4-pro',
            choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          })
        )
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const { port } = server.address() as { port: number }
      const provider = createDeepSeek({ apiKey: 'k', baseURL: `http://127.0.0.1:${port}`, fetch: fetchWithEffort() })
      const model = wrapLanguageModel({ model: provider.chat('deepseek-v4-pro'), middleware: effortMiddleware })
      for (const effort of ['max', 'low']) {
        await generateText({
          model,
          prompt: 'hi',
          providerOptions: { deepseek: { thinking: { type: 'enabled' }, reasoningEffort: effort } },
        })
      }
      await generateText({ model, prompt: 'hi', providerOptions: { deepseek: { thinking: { type: 'enabled' } } } })
      expect(seen.map((s) => [s.body.reasoning_effort, (s.body.thinking as { type: string }).type])).toEqual([
        ['max', 'enabled'],
        ['low', 'enabled'],
        [undefined, 'enabled'],
      ])
      expect(seen.every((s) => !(EFFORT_HEADER in s.headers))).toBe(true)
    } finally {
      server.close()
    }
  })
})
