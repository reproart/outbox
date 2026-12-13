import { hasAllTags, normalizeTag } from '@shared/tags'
import { type Note, searchNotes } from '@shared/notes'
import { type LocalApiFailure, type LocalApiOp } from '@shared/local-api'
import { type CopilotDetail, createMessage, type Message } from '@shared/types'
import { getMessageText } from '@shared/utils/message'
import type { ReplyDone } from '@/stores/replyEvents'

/**
 * What the window does for each request of the local API (see shared/local-api.ts and docs/local-api.md). Everything
 * outside comes in through `HandlerDeps`, so this is tested without the stores.
 */

export interface HandlerDeps {
  appVersion: string
  listChats(): Promise<{ id: string; name: string; type?: string; hidden?: boolean; starred?: boolean }[]>
  createChat(name?: string): Promise<{ id: string; name: string }>
  getMessages(chatId: string): Promise<Message[] | null>
  findCopilot(idOrName: string): Promise<CopilotDetail | undefined>
  makeCopilotCall(copilot: CopilotDetail): NonNullable<Message['copilotCall']>
  /** inserts the message and, when asked, makes the answer; resolves when that is over */
  submit(chatId: string, message: Message, needGenerating: boolean): Promise<void>
  onReplyDone(listener: (reply: ReplyDone) => void): () => void
  abort(chatId: string): Promise<void>
  addNote(text: string, chatName?: string): Promise<Note | null>
  getNotes(): Promise<Note[]>
  lastRequests(count: number): unknown[]
  now(): number
}

export type HandlerResult = { ok: true; result: unknown } | { ok: false; error: LocalApiFailure }

const fail = (status: number, code: string, message: string): HandlerResult => ({
  ok: false,
  error: { status, code, message },
})
const ok = (result: unknown): HandlerResult => ({ ok: true, result })

/** What the model said, without its reasoning */
export function answerText(message: Message): string {
  return getMessageText(message, false, false)
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    .trim()
}

function originOf(m: Message): 'api' | 'telegram' | 'task' | undefined {
  return m.api ? 'api' : m.telegram ? 'telegram' : m.scheduled ? 'task' : undefined
}

function describeMessage(m: Message) {
  const origin = originOf(m)
  return {
    id: m.id,
    role: m.role,
    text: m.role === 'assistant' ? answerText(m) : getMessageText(m),
    ...(m.timestamp ? { createdAt: m.timestamp } : {}),
    ...(origin ? { origin } : {}),
    ...(m.generating ? { generating: true } : {}),
    ...(m.role === 'user' && m.recall ? { memory: m.recall.hits.length } : {}),
  }
}

export function createHandlers(deps: HandlerDeps) {
  async function postMessage(params: Record<string, unknown>): Promise<HandlerResult> {
    const chatId = String(params.chatId)
    const messages = await deps.getMessages(chatId)
    if (!messages) return fail(404, 'chat_not_found', 'No chat with this id. List the chats with GET /v1/chats.')
    const generate = params.generate !== false
    if (generate && messages.some((m) => m.generating)) {
      return fail(409, 'chat_busy', 'An answer is being given in this chat. Wait for it, or use another chat.')
    }
    const message = createMessage('user', String(params.text))
    message.api = {
      restricted: true,
      ...(typeof params.client === 'string' && params.client ? { client: params.client } : {}),
    }
    if (typeof params.copilot === 'string' && params.copilot) {
      const copilot = await deps.findCopilot(params.copilot)
      if (!copilot) return fail(404, 'copilot_not_found', `No copilot "${params.copilot}" (by id or name).`)
      message.copilotCall = deps.makeCopilotCall(copilot)
    }
    if (!generate) {
      await deps.submit(chatId, message, false)
      return ok({ chatId, messageId: message.id })
    }

    const wait = params.wait === true
    const timeoutMs = Number(params.timeoutSeconds) * 1000
    let stop = () => {}
    const reply = new Promise<ReplyDone>((resolve) => {
      stop = deps.onReplyDone((r) => {
        if (r.sessionId !== chatId || (r.userMessage && r.userMessage.id !== message.id)) return
        stop()
        resolve(r)
      })
    })
    const started = deps.submit(chatId, message, true)
    if (!wait) {
      // an answer that cannot even start (no model is set) is told at once; the rest comes later
      const early = await Promise.race([
        started.then(() => null).catch((err: unknown) => (err instanceof Error ? err.message : String(err))),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
      ])
      stop()
      if (early) return fail(500, 'generation_failed', early)
      void started.catch(() => undefined)
      return ok({ chatId, messageId: message.id, status: 'accepted' })
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    const outcome = await Promise.race([
      reply,
      started
        .then(() => new Promise<never>(() => {}))
        .catch((err: unknown) => {
          throw err
        }),
      new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), timeoutMs)
      }),
    ]).catch((err: unknown) => (err instanceof Error ? err : new Error(String(err))))
    clearTimeout(timer)
    stop()
    if (outcome === 'timeout') {
      await deps.abort(chatId).catch(() => undefined)
      return fail(504, 'timeout', 'The answer took longer than the wait and was stopped.')
    }
    if (outcome instanceof Error) return fail(500, 'generation_failed', outcome.message)
    const failed = outcome.status !== 'done' || !!outcome.message.error || !!outcome.message.errorCode
    return ok({
      chatId,
      messageId: message.id,
      status: outcome.status === 'aborted' ? 'aborted' : failed ? 'error' : 'done',
      reply: {
        id: outcome.message.id,
        text: answerText(outcome.message),
        ...(outcome.message.error ? { error: outcome.message.error } : {}),
        ...(outcome.message.model ? { model: outcome.message.model } : {}),
      },
    })
  }

  return async function handle(op: LocalApiOp, params: Record<string, unknown>): Promise<HandlerResult> {
    switch (op) {
      case 'status': {
        const chats = (await deps.listChats()).filter((c) => !c.hidden && c.type !== 'picture')
        return ok({ app: 'rebox', version: deps.appVersion, chats: chats.length })
      }
      case 'chats.list': {
        const chats = (await deps.listChats()).filter((c) => !c.hidden && c.type !== 'picture')
        return ok(
          chats.slice(0, Number(params.limit ?? 100)).map((c) => ({ id: c.id, name: c.name, starred: !!c.starred }))
        )
      }
      case 'chats.create':
        return ok(
          await deps.createChat(typeof params.name === 'string' && params.name.trim() ? params.name.trim() : undefined)
        )
      case 'messages.list': {
        const messages = await deps.getMessages(String(params.chatId))
        if (!messages) return fail(404, 'chat_not_found', 'No chat with this id. List the chats with GET /v1/chats.')
        const shown = messages.filter((m) => m.role !== 'system')
        return ok(shown.slice(-Number(params.limit ?? 50)).map(describeMessage))
      }
      case 'messages.post':
        return postMessage(params)
      case 'notes.add': {
        const note = await deps.addNote(String(params.text), typeof params.chat === 'string' ? params.chat : undefined)
        return note ? ok({ id: note.id, createdAt: note.createdAt }) : fail(400, 'bad_request', 'The note is empty.')
      }
      case 'notes.list': {
        let notes = await deps.getNotes()
        if (typeof params.tag === 'string' && params.tag) {
          const tag = normalizeTag(params.tag)
          notes = notes.filter((n) => hasAllTags(n.text, [tag]))
        }
        notes = searchNotes(notes, typeof params.q === 'string' ? params.q : '')
        return ok(
          notes.slice(0, Number(params.limit ?? 20)).map((n) => ({
            id: n.id,
            text: n.text,
            createdAt: n.createdAt,
            ...(n.source ? { chat: n.source.sessionName } : {}),
          }))
        )
      }
      case 'debug.lastRequest':
        return ok({ requests: deps.lastRequests(Number(params.count ?? 1)) })
    }
  }
}
