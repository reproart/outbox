import { describe, expect, it } from 'vitest'
import { checkAccess, createRateLimiter, matchRoute } from './router'

const ok = { host: '127.0.0.1:47831', authorization: 'Bearer secret-token' }
const options = { token: 'secret-token', port: 47831 }

describe('checkAccess', () => {
  it('lets in a request with the token for the loopback address', () => {
    expect(checkAccess(ok, options)).toBeNull()
    expect(checkAccess({ ...ok, host: 'localhost:47831' }, options)).toBeNull()
    expect(checkAccess({ ...ok, authorization: 'bearer secret-token' }, options)).toBeNull()
  })

  it('refuses a request without the right token', () => {
    expect(checkAccess({ host: ok.host }, options)?.status).toBe(401)
    expect(checkAccess({ ...ok, authorization: 'Bearer nope' }, options)?.status).toBe(401)
    expect(checkAccess({ ...ok, authorization: 'secret-token' }, options)?.status).toBe(401)
    // no token set: nothing gets in
    expect(checkAccess({ ...ok, authorization: 'Bearer ' }, { ...options, token: '' })?.status).toBe(401)
  })

  it('refuses a request from a web page, even with the token, and a request for another host', () => {
    expect(checkAccess({ ...ok, origin: 'https://evil.example' }, options)).toMatchObject({
      status: 403,
      code: 'origin_not_allowed',
    })
    expect(checkAccess({ ...ok, origin: 'null' }, options)?.status).toBe(403)
    expect(checkAccess({ ...ok, host: 'evil.example:47831' }, options)).toMatchObject({ code: 'host_not_allowed' })
    expect(checkAccess({ ...ok, host: '127.0.0.1:1' }, options)?.status).toBe(403)
  })
})

describe('matchRoute', () => {
  it('finds the route of a request, with the chat id', () => {
    expect(matchRoute('GET', '/v1/status')).toMatchObject({ op: 'status' })
    expect(matchRoute('POST', '/v1/chats/abc-1/messages')).toEqual({
      op: 'messages.post',
      params: { chatId: 'abc-1' },
      body: true,
    })
    expect(matchRoute('GET', '/v1/chats/a%20b/messages')).toMatchObject({ params: { chatId: 'a b' } })
    expect(matchRoute('GET', '/v1/debug/last-request')).toMatchObject({ op: 'debug.lastRequest', body: false })
  })

  it('tells a wrong method from a path that does not exist', () => {
    expect(matchRoute('DELETE', '/v1/chats')).toBe('method')
    expect(matchRoute('GET', '/v1/nothing')).toBeNull()
    expect(matchRoute('GET', '/v1/chats/a/b/messages')).toBeNull()
  })
})

describe('createRateLimiter', () => {
  it('allows a number of events in a minute, and again after it', () => {
    const limiter = createRateLimiter(3)
    expect([0, 10, 20, 30].map((t) => limiter.take(t))).toEqual([true, true, true, false])
    expect(limiter.take(60_001)).toBe(true)
  })
})
