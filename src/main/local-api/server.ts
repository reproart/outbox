import http from 'node:http'
import { z } from 'zod'
import {
  LOCAL_API_DEFAULT_WAIT_SECONDS,
  LOCAL_API_GENERATIONS_PER_MINUTE,
  LOCAL_API_MAX_BODY_BYTES,
  LOCAL_API_MAX_TEXT,
  LOCAL_API_MAX_WAIT_SECONDS,
  type LocalApiFailure,
  type LocalApiOp,
  type LocalApiSettings,
} from '../../shared/local-api'
import { checkAccess, createRateLimiter, failure, matchRoute } from './router'

export type BridgeResult = { ok: true; result: unknown } | { ok: false; error: LocalApiFailure }

export interface ServerDeps {
  getSettings(): LocalApiSettings
  /** hands a request to the window; resolves with its answer (or a failure when there is no window or it is too slow) */
  bridge(op: LocalApiOp, params: Record<string, unknown>, timeoutMs: number): Promise<BridgeResult>
  now(): number
  log(message: string, err?: unknown): void
}

const limit = (max: number, fallback: number) => z.coerce.number().int().min(1).max(max).optional().default(fallback)

const SCHEMAS: Record<LocalApiOp, z.ZodType<Record<string, unknown>>> = {
  status: z.object({}).passthrough(),
  'chats.list': z.object({ limit: limit(500, 100) }),
  'chats.create': z.object({ name: z.string().max(200).optional() }),
  'messages.list': z.object({ limit: limit(200, 50) }).passthrough(),
  'messages.post': z.object({
    text: z.string().min(1).max(LOCAL_API_MAX_TEXT),
    generate: z.boolean().optional().default(true),
    wait: z.boolean().optional().default(false),
    timeoutSeconds: z
      .number()
      .int()
      .min(1)
      .max(LOCAL_API_MAX_WAIT_SECONDS)
      .optional()
      .default(LOCAL_API_DEFAULT_WAIT_SECONDS),
    copilot: z.string().max(200).optional(),
    client: z.string().max(60).optional(),
  }),
  'notes.list': z.object({
    q: z.string().max(500).optional(),
    tag: z.string().max(100).optional(),
    limit: limit(200, 20),
  }),
  'notes.add': z.object({ text: z.string().min(1).max(50_000), chat: z.string().max(200).optional() }),
  'debug.lastRequest': z.object({ count: limit(5, 1) }),
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  })
  res.end(text)
}

const sendFailure = (res: http.ServerResponse, f: LocalApiFailure) =>
  send(res, f.status, { error: { code: f.code, message: f.message } })

function readBody(req: http.IncomingMessage): Promise<string | LocalApiFailure> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > LOCAL_API_MAX_BODY_BYTES) {
        resolve(failure(413, 'too_large', 'The request is larger than 1 MB.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks as unknown as Uint8Array[]).toString('utf8')))
    req.on('error', () => resolve(failure(400, 'bad_request', 'The request could not be read.')))
  })
}

/** The HTTP server of the local API, without Electron: everything outside comes in through `ServerDeps` */
export function createLocalApiServer(deps: ServerDeps) {
  const generations = createRateLimiter(LOCAL_API_GENERATIONS_PER_MINUTE)

  async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
    try {
      const settings = deps.getSettings()
      const denied = checkAccess(req.headers, { token: settings.token, port: settings.port })
      if (denied) return sendFailure(res, denied)

      const url = new URL(req.url ?? '/', `http://127.0.0.1:${settings.port}`)
      const route = matchRoute(req.method ?? 'GET', url.pathname)
      if (route === null) return sendFailure(res, failure(404, 'not_found', 'No such endpoint.'))
      if (route === 'method')
        return sendFailure(res, failure(405, 'method_not_allowed', 'Wrong method for this endpoint.'))
      if (route.op === 'debug.lastRequest' && !settings.debug) {
        return sendFailure(
          res,
          failure(404, 'debug_off', 'The debug endpoint is off: switch it on in Settings → Local API.')
        )
      }

      let input: Record<string, unknown> = Object.fromEntries(url.searchParams)
      if (route.body) {
        if (
          !String(req.headers['content-type'] ?? '')
            .toLowerCase()
            .startsWith('application/json')
        ) {
          return sendFailure(res, failure(415, 'json_required', 'Send the body as application/json.'))
        }
        const raw = await readBody(req)
        if (typeof raw !== 'string') return sendFailure(res, raw)
        try {
          const parsed = raw.trim() ? JSON.parse(raw) : {}
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
          input = parsed as Record<string, unknown>
        } catch {
          return sendFailure(res, failure(400, 'bad_json', 'The body is not a JSON object.'))
        }
      }
      if (
        route.op === 'messages.post' &&
        typeof req.headers['x-rebox-client'] === 'string' &&
        input.client === undefined
      ) {
        input = { ...input, client: req.headers['x-rebox-client'] }
      }

      const checked = SCHEMAS[route.op].safeParse(input)
      if (!checked.success) {
        const issue = checked.error.issues[0]
        return sendFailure(res, failure(400, 'bad_request', `${issue.path.join('.') || 'request'}: ${issue.message}`))
      }
      const params = { ...checked.data, ...route.params }

      if (route.op === 'messages.post' && params.generate === true && !generations.take(deps.now())) {
        return sendFailure(
          res,
          failure(429, 'rate_limited', `At most ${LOCAL_API_GENERATIONS_PER_MINUTE} answers a minute can be asked for.`)
        )
      }

      const waits = route.op === 'messages.post' && params.generate === true && params.wait === true
      const timeoutMs = waits ? (Number(params.timeoutSeconds) + 10) * 1000 : 30_000
      const result = await deps.bridge(route.op, params, timeoutMs)
      if (!result.ok) return sendFailure(res, result.error)
      // a message that was accepted and is being answered: the answer comes later
      send(
        res,
        route.op === 'messages.post' && !waits && params.generate === true
          ? 202
          : route.op === 'chats.create' || route.op === 'notes.add'
            ? 201
            : 200,
        result.result
      )
    } catch (err) {
      deps.log('local api: a request failed', err)
      if (!res.headersSent) sendFailure(res, failure(500, 'internal_error', 'The request failed.'))
    }
  }

  const server = http.createServer((req, res) => void handle(req, res))
  // a program that connects and says nothing must not hold a connection for ever
  server.headersTimeout = 10_000
  server.requestTimeout = 0

  return {
    listen(port: number): Promise<number> {
      return new Promise((resolve, reject) => {
        const onError = (err: Error) => reject(err)
        server.once('error', onError)
        // loopback only: the API is for programs on this computer
        server.listen(port, '127.0.0.1', () => {
          server.off('error', onError)
          const address = server.address()
          resolve(typeof address === 'object' && address ? address.port : port)
        })
      })
    },
    close(): Promise<void> {
      return new Promise((resolve) => {
        server.closeAllConnections?.()
        server.close(() => resolve())
      })
    },
    get listening() {
      return server.listening
    },
  }
}
