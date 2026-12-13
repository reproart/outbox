import type { BridgeRequest, LocalApiStatus } from '@shared/local-api'
import type { CopilotDetail } from '@shared/types'
import platform from '@/platform'
import storage, { StorageKey } from '@/storage'
import { onReplyDone } from '@/stores/replyEvents'
import { makeCopilotCall } from '../copilot-call'
import { captureRequest, lastRequests, setCaptureEnabled } from './debug-capture'
import { createHandlers } from './handlers'

export { captureRequest }

let started = false

/** Starts answering the requests of the local API on desktop; safe to call more than once */
export async function initLocalApi() {
  if (started || platform.type !== 'desktop') return
  const api = window.electronAPI
  if (!api?.onLocalApiRequest) return
  started = true
  const [chatStore, { submitNewUserMessage }, { initEmptyChatSession }, notes] = await Promise.all([
    import('@/stores/chatStore'),
    import('@/stores/sessionActions'),
    import('@/stores/sessionHelpers'),
    import('@/hooks/useNotes'),
  ])
  const copilots = async () => (await storage.getItem<CopilotDetail[]>(StorageKey.MyCopilots, [])) ?? []
  const handle = createHandlers({
    appVersion: await platform.getVersion().catch(() => ''),
    listChats: async () => (await chatStore.listAllSessionsMeta()).map((m) => ({ ...m })),
    createChat: async (name) => {
      const session = await chatStore.createSession({ ...initEmptyChatSession(), ...(name ? { name } : {}) })
      return { id: session.id, name: session.name }
    },
    getMessages: async (chatId) => {
      const session = await chatStore.getSession(chatId)
      return session && session.type !== 'picture' ? (session.messages ?? []) : null
    },
    findCopilot: async (idOrName) => {
      const list = await copilots()
      const wanted = idOrName.trim().toLowerCase()
      return list.find((c) => c.id === idOrName) ?? list.find((c) => c.name?.trim().toLowerCase() === wanted)
    },
    makeCopilotCall: (copilot) => makeCopilotCall(copilot),
    submit: (chatId, message, needGenerating) => submitNewUserMessage(chatId, { newUserMsg: message, needGenerating }),
    onReplyDone,
    abort: async (chatId) => {
      const session = await chatStore.getSession(chatId)
      for (const m of session?.messages ?? []) m?.cancel?.()
    },
    addNote: (text, chatName) => notes.saveNote(text, chatName ? { sessionId: '', sessionName: chatName } : undefined),
    getNotes: notes.getNotes,
    lastRequests,
    now: () => Date.now(),
  })

  api.onLocalApiRequest(async (request: BridgeRequest) => {
    let response: { id: string; ok: boolean; result?: unknown; error?: unknown }
    try {
      const out = await handle(request.op, request.params)
      response = out.ok
        ? { id: request.id, ok: true, result: out.result }
        : { id: request.id, ok: false, error: out.error }
    } catch (err) {
      response = {
        id: request.id,
        ok: false,
        error: { status: 500, code: 'internal_error', message: err instanceof Error ? err.message : String(err) },
      }
    }
    void api.invoke('local-api:respond', response)
  })

  // requests are kept for the debug endpoint only while it is on
  const follow = (status: LocalApiStatus) => setCaptureEnabled(status.running && status.debug)
  api.onLocalApiStatus(follow)
  void (api.invoke('local-api:status') as Promise<LocalApiStatus>).then(follow).catch(() => undefined)
}
