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

  it('knows the routes of chapters, edits, answers again, deleting, settings and tasks', () => {
    expect(matchRoute('POST', '/v1/chats/c1/chapters')).toEqual({
      op: 'chats.chapter',
      params: { chatId: 'c1' },
      body: true,
    })
    expect(matchRoute('PATCH', '/v1/chats/c1/messages/m1')).toEqual({
      op: 'messages.edit',
      params: { chatId: 'c1', messageId: 'm1' },
      body: true,
    })
    expect(matchRoute('POST', '/v1/chats/c1/messages/m1/regenerate')).toMatchObject({ op: 'messages.regenerate' })
    expect(matchRoute('DELETE', '/v1/chats/c1')).toEqual({ op: 'chats.delete', params: { chatId: 'c1' }, body: false })
    expect(matchRoute('DELETE', '/v1/notes/n1')).toMatchObject({ op: 'notes.delete', params: { noteId: 'n1' } })
    expect(matchRoute('PUT', '/v1/settings')).toMatchObject({ op: 'settings.set', body: true })
    expect(matchRoute('GET', '/v1/settings')).toMatchObject({ op: 'settings.get', body: false })
    expect(matchRoute('POST', '/v1/tasks/t1/run')).toMatchObject({ op: 'tasks.run', params: { taskId: 't1' } })
    expect(matchRoute('GET', '/v1/tasks')).toMatchObject({ op: 'tasks.list' })
    expect(matchRoute('GET', '/v1/chats/c1/artifacts')).toMatchObject({
      op: 'artifacts.list',
      params: { chatId: 'c1' },
    })
    expect(matchRoute('GET', '/v1/chats/c1/artifacts/a1')).toMatchObject({
      op: 'artifacts.get',
      params: { chatId: 'c1', artifactId: 'a1' },
    })
    // a path of a chat has no GET of its own
    expect(matchRoute('GET', '/v1/chats/c1')).toBe('method')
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
