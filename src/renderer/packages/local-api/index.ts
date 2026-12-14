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
  const [
    chatStore,
    {
      submitNewUserMessage,
      refreshContextAndCreateNewThread,
      modifyMessage,
      generateMoreInNewFork,
      regenerateInNewFork,
    },
    { initEmptyChatSession },
    notes,
    tasksApi,
    { settingsStore },
  ] = await Promise.all([
    import('@/stores/chatStore'),
    import('@/stores/sessionActions'),
    import('@/stores/sessionHelpers'),
    import('@/hooks/useNotes'),
    import('@/hooks/useTasks'),
    import('@/stores/settingsStore'),
  ])
  const copilots = async () => (await storage.getItem<CopilotDetail[]>(StorageKey.MyCopilots, [])) ?? []
  const handle = createHandlers({
    appVersion: await platform.getVersion().catch(() => ''),
    listChats: async () => (await chatStore.listAllSessionsMeta()).map((m) => ({ ...m })),
    createChat: async (name) => {
      const session = await chatStore.createSession({
        ...initEmptyChatSession(),
        ...(name ? { name } : {}),
        createdByApi: true,
      })
      return { id: session.id, name: session.name }
    },
    getMessages: async (chatId) => {
      const session = await chatStore.getSession(chatId)
      return session && session.type !== 'picture' ? (session.messages ?? []) : null
    },
    getArtifacts: async (chatId) => {
      const session = await chatStore.getSession(chatId)
      return session && session.type !== 'picture' ? (session.artifacts ?? []) : null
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
    startChapter: async (chatId) => {
      await refreshContextAndCreateNewThread(chatId)
      return ((await chatStore.getSession(chatId))?.threads?.length ?? 0) + 1
    },
    editText: async (chatId, message, text) => {
      const updated = {
        ...message,
        contentParts: [{ type: 'text' as const, text }, ...message.contentParts.filter((p) => p.type !== 'text')],
      }
      await modifyMessage(chatId, updated, true)
    },
    resend: (chatId, messageId) => generateMoreInNewFork(chatId, messageId),
    regenerate: (chatId, message) => regenerateInNewFork(chatId, message),
    isApiChat: async (chatId) => (await chatStore.getSession(chatId))?.createdByApi === true,
    deleteChat: (chatId) => chatStore.deleteSession(chatId),
    deleteNote: notes.deleteApiNote,
    getSettings: () => settingsStore.getState() as unknown as Record<string, unknown>,
    // null puts a choice back to "not chosen": the key is unset
    setSettings: (patch) =>
      settingsStore.setState(
        Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === null ? undefined : v])) as never
      ),
    listTasks: tasksApi.getTasks,
    runTask: async (id) => {
      if (!(await tasksApi.getTasks()).some((t) => t.id === id)) return 'missing'
      const { runTaskNow } = await import('@/packages/tasks')
      return (await runTaskNow(id)) ? 'ran' : 'busy'
    },
    addNote: (text, chatName) =>
      notes.saveNote(text, chatName ? { sessionId: '', sessionName: chatName } : undefined, { api: true }),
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
