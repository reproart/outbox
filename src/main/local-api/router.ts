import crypto from 'node:crypto'
import type { IncomingHttpHeaders } from 'node:http'
import type { LocalApiFailure, LocalApiOp } from '../../shared/local-api'

/**
 * What decides whether a request is let in and where it goes; pure, so that it is tested without a server.
 *
 * A web page in the user's browser can send a request to 127.0.0.1 too, so a request is let in only with the token, and
 * never when it carries an `Origin` header (a browser always sets one; a program does not) or names another host (DNS
 * rebinding). A request that changes something must be JSON, which a page cannot send without being asked.
 */

export function failure(status: number, code: string, message: string): LocalApiFailure {
  return { status, code, message }
}

function sameToken(given: string, token: string): boolean {
  const a = Buffer.from(given)
  const b = Buffer.from(token)
  return a.length === b.length && crypto.timingSafeEqual(a as unknown as Uint8Array, b as unknown as Uint8Array)
}

export function checkAccess(
  headers: IncomingHttpHeaders,
  options: { token: string; port: number }
): LocalApiFailure | null {
  if (headers.origin !== undefined) {
    return failure(403, 'origin_not_allowed', 'Requests from a web page are not accepted.')
  }
  const host = String(headers.host ?? '').toLowerCase()
  if (host !== `127.0.0.1:${options.port}` && host !== `localhost:${options.port}`) {
    return failure(403, 'host_not_allowed', 'Use 127.0.0.1 or localhost with the port of the API.')
  }
  const auth = String(headers.authorization ?? '')
  const m = /^Bearer\s+(\S+)$/i.exec(auth)
  if (!m || !options.token || !sameToken(m[1], options.token)) {
    return failure(401, 'unauthorized', 'Send the token as "Authorization: Bearer <token>".')
  }
  return null
}

export interface Route {
  op: LocalApiOp
  params: Record<string, string>
  /** the request carries a JSON body */
  body: boolean
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

const ROUTES: { method: Method; pattern: RegExp; op: LocalApiOp; keys: string[] }[] = [
  { method: 'GET', pattern: /^\/v1\/status$/, op: 'status', keys: [] },
  { method: 'GET', pattern: /^\/v1\/chats$/, op: 'chats.list', keys: [] },
  { method: 'POST', pattern: /^\/v1\/chats$/, op: 'chats.create', keys: [] },
  { method: 'DELETE', pattern: /^\/v1\/chats\/([^/]+)$/, op: 'chats.delete', keys: ['chatId'] },
  { method: 'POST', pattern: /^\/v1\/chats\/([^/]+)\/chapters$/, op: 'chats.chapter', keys: ['chatId'] },
  { method: 'GET', pattern: /^\/v1\/chats\/([^/]+)\/messages$/, op: 'messages.list', keys: ['chatId'] },
  { method: 'POST', pattern: /^\/v1\/chats\/([^/]+)\/messages$/, op: 'messages.post', keys: ['chatId'] },
  {
    method: 'PATCH',
    pattern: /^\/v1\/chats\/([^/]+)\/messages\/([^/]+)$/,
    op: 'messages.edit',
    keys: ['chatId', 'messageId'],
  },
  {
    method: 'POST',
    pattern: /^\/v1\/chats\/([^/]+)\/messages\/([^/]+)\/regenerate$/,
    op: 'messages.regenerate',
    keys: ['chatId', 'messageId'],
  },
  { method: 'GET', pattern: /^\/v1\/notes$/, op: 'notes.list', keys: [] },
  { method: 'POST', pattern: /^\/v1\/notes$/, op: 'notes.add', keys: [] },
  { method: 'DELETE', pattern: /^\/v1\/notes\/([^/]+)$/, op: 'notes.delete', keys: ['noteId'] },
  { method: 'GET', pattern: /^\/v1\/settings$/, op: 'settings.get', keys: [] },
  { method: 'PUT', pattern: /^\/v1\/settings$/, op: 'settings.set', keys: [] },
  { method: 'GET', pattern: /^\/v1\/chats\/([^/]+)\/artifacts$/, op: 'artifacts.list', keys: ['chatId'] },
  {
    method: 'GET',
    pattern: /^\/v1\/chats\/([^/]+)\/artifacts\/([^/]+)$/,
    op: 'artifacts.get',
    keys: ['chatId', 'artifactId'],
  },
  { method: 'GET', pattern: /^\/v1\/tasks$/, op: 'tasks.list', keys: [] },
  { method: 'POST', pattern: /^\/v1\/tasks\/([^/]+)\/run$/, op: 'tasks.run', keys: ['taskId'] },
  { method: 'GET', pattern: /^\/v1\/debug\/last-request$/, op: 'debug.lastRequest', keys: [] },
]

/** The route of a request, 'method' when the path exists for another method, null when it does not exist */
export function matchRoute(method: string, pathname: string): Route | 'method' | null {
  let pathExists = false
  for (const r of ROUTES) {
    const m = r.pattern.exec(pathname)
    if (!m) continue
    pathExists = true
    if (r.method !== method) continue
    const params: Record<string, string> = {}
    r.keys.forEach((key, i) => {
      try {
        params[key] = decodeURIComponent(m[i + 1])
      } catch {
        params[key] = m[i + 1]
      }
    })
    return { op: r.op, params, body: r.method === 'POST' || r.method === 'PATCH' || r.method === 'PUT' }
  }
  return pathExists ? 'method' : null
}

/** A sliding window of one minute: allows `limit` events in it */
export function createRateLimiter(limit: number, windowMs = 60_000) {
  const times: number[] = []
  return {
    /** true when the event is allowed (and counted) */
    take(now: number): boolean {
      while (times.length > 0 && now - times[0] >= windowMs) times.shift()
      if (times.length >= limit) return false
      times.push(now)
      return true
    },
  }
}
