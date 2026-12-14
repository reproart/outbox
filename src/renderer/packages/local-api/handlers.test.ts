import type { Note } from '@shared/notes'
import type { ScheduledTask } from '@shared/tasks'
import { createMessage, type Message } from '@shared/types'
import { describe, expect, it, vi } from 'vitest'
import { type Artifact, makeArtifact, withNewVersion } from '@shared/artifacts'
import type { ReplyDone } from '@/stores/replyEvents'
import { trimForDebug } from './debug-capture'
import { createHandlers, type HandlerDeps } from './handlers'

function setup(
  options: {
    chat?: Message[] | null
    reply?: (m: Message) => ReplyDone | null
    submitError?: Error
    apiChat?: boolean
    tasks?: ScheduledTask[]
    artifacts?: Artifact[]
  } = {}
) {
  const settingsState: Record<string, unknown> = { chatMemory: undefined, workingRules: false }
  const listeners = new Set<(r: ReplyDone) => void>()
  const submitted: { chatId: string; message: Message; generate: boolean }[] = []
  const notes: Note[] = []
  const deps: HandlerDeps = {
    appVersion: '1.2.3',
    listChats: async () => [
      { id: 'c1', name: 'Work', type: 'chat' },
      { id: 'p1', name: 'Pictures', type: 'picture' },
      { id: 'h1', name: 'Hidden', hidden: true },
    ],
    createChat: async (name) => ({ id: 'new', name: name ?? 'Untitled' }),
    getMessages: async (id) => (id === 'c1' ? (options.chat ?? []) : null),
    getArtifacts: async (id) => (id === 'c1' ? (options.artifacts ?? []) : null),
    findCopilot: async (q) => (q === 'Analyst' ? ({ id: 'cp1', name: 'Analyst', prompt: 'p' } as never) : undefined),
    makeCopilotCall: (c) => ({ id: c.id, name: c.name, prompt: c.prompt }),
    submit: vi.fn(async (chatId: string, message: Message, generate: boolean) => {
      submitted.push({ chatId, message, generate })
      if (options.submitError) throw options.submitError
      const reply = generate ? options.reply?.(message) : null
      if (reply) setTimeout(() => [...listeners].forEach((l) => l(reply)), 0)
    }),
    onReplyDone: (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    abort: vi.fn(async () => {}),
    addNote: async (text, chat) => {
      const n: Note = {
        id: `n${notes.length + 1}`,
        text,
        createdAt: 1000,
        ...(chat ? { source: { sessionId: '', sessionName: chat } } : {}),
      }
      notes.push(n)
      return n
    },
    getNotes: async () => notes,
    lastRequests: (n) => [{ count: n }],
    now: () => 1000,
    startChapter: vi.fn(async () => 2),
    editText: vi.fn(async () => {}),
    resend: vi.fn(async (chatId: string, messageId: string) => {
      const user = (options.chat ?? []).find((m) => m.id === messageId) as Message
      const reply = options.reply?.(user)
      if (reply) setTimeout(() => [...listeners].forEach((l) => l(reply)), 0)
      void chatId
    }),
    regenerate: vi.fn(async () => {}),
    isApiChat: async () => options.apiChat === true,
    deleteChat: vi.fn(async () => {}),
    deleteNote: vi.fn(async (id: string) => (id === 'mine' ? 'deleted' : id === 'user-note' ? 'not_api' : 'not_found')),
    getSettings: () => settingsState,
    setSettings: vi.fn((patch: Record<string, string | boolean>) => Object.assign(settingsState, patch)),
    listTasks: async () => options.tasks ?? [],
    runTask: vi.fn(async (id: string) => (id === 'busy' ? 'busy' : id === 't1' ? 'ran' : 'missing')),
  }
  return { handle: createHandlers(deps), deps, submitted, listeners, notes, settingsState }
}

const answered =
  (text: string) =>
  (m: Message): ReplyDone => ({
    sessionId: 'c1',
    userMessage: m,
    message: { ...createMessage('assistant', text), model: 'fake' },
    status: 'done',
  })

describe('chats', () => {
  it('lists chats without picture and hidden ones, and makes a new one', async () => {
    const { handle } = setup()
    expect(await handle('chats.list', { limit: 100 })).toEqual({
      ok: true,
      result: [{ id: 'c1', name: 'Work', starred: false }],
    })
    expect(await handle('chats.create', { name: ' Test ' })).toEqual({ ok: true, result: { id: 'new', name: 'Test' } })
    expect(await handle('status', {})).toMatchObject({ ok: true, result: { app: 'rebox', version: '1.2.3', chats: 1 } })
  })

  it('shows the messages of a chat without the system prompt, with where each came from', async () => {
    const user = { ...createMessage('user', 'hi'), api: { restricted: true, client: 'x' } }
    const { handle } = setup({
      chat: [createMessage('system', 'sys'), user, createMessage('assistant', '<think>hmm</think>Hello')],
    })
    const res = await handle('messages.list', { chatId: 'c1', limit: 50 })
    expect(res).toMatchObject({ ok: true })
    const list = (res as { result: { role: string; text: string; origin?: string }[] }).result
    expect(list.map((m) => [m.role, m.text, m.origin])).toEqual([
      ['user', 'hi', 'api'],
      ['assistant', 'Hello', undefined],
    ])
    expect(list.every((m) => !('tools' in m))).toBe(true)
    expect(await handle('messages.list', { chatId: 'nope' })).toMatchObject({
      ok: false,
      error: { status: 404, code: 'chat_not_found' },
    })
  })
})

describe('posting a message', () => {
  it('marks the message as from the API and restricted, and waits for the answer when asked', async () => {
    const { handle, submitted } = setup({ reply: answered('The answer') })
    const res = await handle('messages.post', {
      chatId: 'c1',
      text: 'Question',
      generate: true,
      wait: true,
      timeoutSeconds: 5,
      client: 'script',
    })
    expect(submitted[0].message.api).toEqual({ restricted: true, client: 'script' })
    expect(submitted[0].generate).toBe(true)
    expect(res).toMatchObject({
      ok: true,
      result: { chatId: 'c1', status: 'done', reply: { text: 'The answer', model: 'fake' } },
    })
  })

  it('only puts a message into the chat when no answer is asked for', async () => {
    const { handle, submitted } = setup()
    const res = await handle('messages.post', { chatId: 'c1', text: 'Note to the chat', generate: false })
    expect(submitted[0].generate).toBe(false)
    expect(res).toMatchObject({ ok: true, result: { chatId: 'c1' } })
  })

  it('accepts a message and lets the answer come later, without waiting', async () => {
    const { handle } = setup({ reply: answered('later') })
    const res = await handle('messages.post', {
      chatId: 'c1',
      text: 'q',
      generate: true,
      wait: false,
      timeoutSeconds: 5,
    })
    expect(res).toMatchObject({ ok: true, result: { status: 'accepted' } })
  })

  it('refuses a chat that is not there, a chat that is busy, and a copilot that does not exist', async () => {
    const busy = { ...createMessage('assistant', ''), generating: true }
    const { handle, submitted } = setup({ chat: [busy] })
    expect(
      await handle('messages.post', { chatId: 'zzz', text: 'q', generate: true, timeoutSeconds: 5 })
    ).toMatchObject({ error: { status: 404 } })
    expect(await handle('messages.post', { chatId: 'c1', text: 'q', generate: true, timeoutSeconds: 5 })).toMatchObject(
      { error: { status: 409, code: 'chat_busy' } }
    )
    // a message that asks for no answer can go into a busy chat
    expect(await handle('messages.post', { chatId: 'c1', text: 'q', generate: false })).toMatchObject({ ok: true })
    const free = setup()
    expect(
      await free.handle('messages.post', { chatId: 'c1', text: 'q', generate: false, copilot: 'Ghost' })
    ).toMatchObject({ error: { code: 'copilot_not_found' } })
    expect(free.submitted).toEqual([])
    expect(submitted).toHaveLength(1)
  })

  it('puts a copilot, found by name, on the message', async () => {
    const { handle, submitted } = setup({ reply: answered('x') })
    await handle('messages.post', {
      chatId: 'c1',
      text: 'q',
      generate: true,
      wait: true,
      timeoutSeconds: 5,
      copilot: 'Analyst',
    })
    expect(submitted[0].message.copilotCall).toMatchObject({ name: 'Analyst' })
  })

  it('stops an answer that takes longer than the wait, and tells a failure to start', async () => {
    const slow = setup()
    const res = await slow.handle('messages.post', {
      chatId: 'c1',
      text: 'q',
      generate: true,
      wait: true,
      timeoutSeconds: 0.05,
    })
    expect(res).toMatchObject({ ok: false, error: { status: 504, code: 'timeout' } })
    expect(slow.deps.abort).toHaveBeenCalledWith('c1')
    expect(slow.listeners.size).toBe(0)
    const broken = setup({ submitError: new Error('No model is set') })
    expect(
      await broken.handle('messages.post', { chatId: 'c1', text: 'q', generate: true, wait: true, timeoutSeconds: 5 })
    ).toMatchObject({ error: { status: 500, message: 'No model is set' } })
    expect(
      await setup({ submitError: new Error('No model is set') }).handle('messages.post', {
        chatId: 'c1',
        text: 'q',
        generate: true,
        wait: false,
        timeoutSeconds: 5,
      })
    ).toMatchObject({ error: { code: 'generation_failed' } })
  })
})

describe('notes and the debug endpoint', () => {
  it('adds a note, and finds notes by words and by tag', async () => {
    const { handle } = setup()
    expect(await handle('notes.add', { text: 'Hetzner contract #work', chat: 'Hosting' })).toMatchObject({
      ok: true,
      result: { id: 'n1' },
    })
    await handle('notes.add', { text: 'Buy milk' })
    const found = await handle('notes.list', { q: 'hetzner', limit: 20 })
    expect((found as { result: { text: string; chat?: string }[] }).result).toEqual([
      expect.objectContaining({ text: 'Hetzner contract #work', chat: 'Hosting' }),
    ])
    const tagged = await handle('notes.list', { tag: '#work', limit: 20 })
    expect((tagged as { result: unknown[] }).result).toHaveLength(1)
    expect(((await handle('notes.list', { limit: 20 })) as { result: unknown[] }).result).toHaveLength(2)
  })

  it('hands over the kept requests', async () => {
    expect(await setup().handle('debug.lastRequest', { count: 2 })).toEqual({
      ok: true,
      result: { requests: [{ count: 2 }] },
    })
  })
})

describe('trimForDebug', () => {
  it('cuts long texts and pictures, and leaves the rest', () => {
    const out = trimForDebug({
      a: 'x'.repeat(30_000),
      b: 'data:image/png;base64,' + 'A'.repeat(5000),
      c: ['ok', 1, null],
    }) as Record<string, unknown>
    expect(String(out.a).length).toBeLessThan(20_100)
    expect(String(out.a)).toContain('cut, 30000 chars')
    expect(String(out.b)).toContain('data, ')
    expect(out.c).toEqual(['ok', 1, null])
  })
})

describe('chapters, edits and answers again', () => {
  const apiUser = (text = 'ask', id = 'u1'): Message => ({
    ...createMessage('user', text),
    id,
    api: { restricted: true },
  })
  const assistant = (id = 'a1'): Message => ({ ...createMessage('assistant', 'old answer'), id })

  it('starts a new chapter, and says which one it is; not in a chat that is busy, or that does not exist', async () => {
    const t = setup({ chat: [apiUser(), assistant()] })
    expect(await t.handle('chats.chapter', { chatId: 'c1' })).toEqual({
      ok: true,
      result: { chatId: 'c1', chapter: 2 },
    })
    expect(t.deps.startChapter).toHaveBeenCalledWith('c1')
    expect(await t.handle('chats.chapter', { chatId: 'nope' })).toMatchObject({ error: { status: 404 } })
    const busy = setup({ chat: [{ ...createMessage('assistant', ''), generating: true }] })
    expect(await busy.handle('chats.chapter', { chatId: 'c1' })).toMatchObject({
      error: { status: 409, code: 'chat_busy' },
    })
  })

  it('edits the words of a message that came through the API, and can answer it again at once', async () => {
    const reply = (m: Message): ReplyDone => ({
      sessionId: 'c1',
      userMessage: m,
      message: createMessage('assistant', 'new answer'),
      status: 'done',
    })
    const t = setup({ chat: [apiUser(), assistant()], reply })
    expect(await t.handle('messages.edit', { chatId: 'c1', messageId: 'u1', text: 'changed' })).toMatchObject({
      ok: true,
      result: { edited: true, messageId: 'u1' },
    })
    expect(t.deps.editText).toHaveBeenCalledWith('c1', expect.objectContaining({ id: 'u1' }), 'changed')
    expect(t.deps.resend).not.toHaveBeenCalled()
    const resent = await t.handle('messages.edit', {
      chatId: 'c1',
      messageId: 'u1',
      text: 'again',
      resend: true,
      wait: true,
      timeoutSeconds: 5,
    })
    expect(resent).toMatchObject({ ok: true, result: { status: 'done', reply: { text: 'new answer' } } })
    expect(t.deps.resend).toHaveBeenCalledWith('c1', 'u1')
  })

  it('refuses to change or answer again what the API did not send, and the answers of the model for editing', async () => {
    const typed = { ...createMessage('user', 'typed by hand'), id: 'u9' }
    const t = setup({ chat: [typed, assistant('a9')] })
    expect(await t.handle('messages.edit', { chatId: 'c1', messageId: 'u9', text: 'x' })).toMatchObject({
      error: { status: 403, code: 'not_api_message' },
    })
    expect(await t.handle('messages.regenerate', { chatId: 'c1', messageId: 'a9' })).toMatchObject({
      error: { code: 'not_api_message' },
    })
    expect(t.deps.editText).not.toHaveBeenCalled()
    const own = setup({ chat: [apiUser(), assistant()] })
    expect(await own.handle('messages.edit', { chatId: 'c1', messageId: 'a1', text: 'x' })).toMatchObject({
      error: { status: 400, code: 'not_editable' },
    })
    expect(await own.handle('messages.edit', { chatId: 'c1', messageId: 'missing', text: 'x' })).toMatchObject({
      error: { status: 404, code: 'message_not_found' },
    })
  })

  it('makes a new answer in place of an old one (by the answer or by the question), and waits for it when asked', async () => {
    const reply = (m: Message): ReplyDone => ({
      sessionId: 'c1',
      userMessage: m,
      message: createMessage('assistant', 'fresh'),
      status: 'done',
    })
    const t = setup({ chat: [apiUser(), assistant()], reply })
    const accepted = await t.handle('messages.regenerate', {
      chatId: 'c1',
      messageId: 'a1',
      wait: false,
      timeoutSeconds: 5,
    })
    expect(accepted).toMatchObject({ ok: true, result: { status: 'accepted', messageId: 'u1' } })
    expect(t.deps.regenerate).toHaveBeenCalledWith('c1', expect.objectContaining({ id: 'a1' }))
    const waited = await t.handle('messages.regenerate', {
      chatId: 'c1',
      messageId: 'u1',
      wait: true,
      timeoutSeconds: 5,
    })
    expect(waited).toMatchObject({ ok: true, result: { status: 'done', reply: { text: 'fresh' } } })
    expect(t.deps.resend).toHaveBeenCalledWith('c1', 'u1')
  })
})

describe('deleting', () => {
  it('deletes only the chats and the notes that the API made', async () => {
    const mine = setup({ chat: [], apiChat: true })
    expect(await mine.handle('chats.delete', { chatId: 'c1' })).toEqual({ ok: true, result: { deleted: 'c1' } })
    expect(mine.deps.deleteChat).toHaveBeenCalledWith('c1')
    const theirs = setup({ chat: [], apiChat: false })
    expect(await theirs.handle('chats.delete', { chatId: 'c1' })).toMatchObject({
      error: { status: 403, code: 'not_created_by_api' },
    })
    expect(theirs.deps.deleteChat).not.toHaveBeenCalled()
    expect(await theirs.handle('chats.delete', { chatId: 'nope' })).toMatchObject({ error: { status: 404 } })

    const t = setup()
    expect(await t.handle('notes.delete', { noteId: 'mine' })).toEqual({ ok: true, result: { deleted: 'mine' } })
    expect(await t.handle('notes.delete', { noteId: 'user-note' })).toMatchObject({
      error: { status: 403, code: 'not_created_by_api' },
    })
    expect(await t.handle('notes.delete', { noteId: 'zzz' })).toMatchObject({
      error: { status: 404, code: 'note_not_found' },
    })
  })
})

describe('settings and tasks', () => {
  it('shows the settings in force, and changes the allowed ones only', async () => {
    const t = setup()
    expect(await t.handle('settings.get', {})).toEqual({
      ok: true,
      result: {
        chatMemory: 'chat',
        notesForModel: false,
        newChatsWebSearch: null,
        workingRules: false,
        visualHints: true,
        injectDefaultMetadata: true,
        toolResultsInHistory: 'turn',
      },
    })
    const set = await t.handle('settings.set', { chatMemory: 'all', notesForModel: true })
    expect(set).toMatchObject({ ok: true, result: { chatMemory: 'all', notesForModel: true } })
    expect(t.deps.setSettings).toHaveBeenCalledWith({ chatMemory: 'all', notesForModel: true })
    expect(await t.handle('settings.set', { newChatsWebSearch: null })).toMatchObject({ ok: true })
    expect(t.deps.setSettings).toHaveBeenLastCalledWith({ newChatsWebSearch: null })
    expect(await t.handle('settings.set', { apiKey: 'x' })).toMatchObject({ error: { status: 400 } })
    expect(await t.handle('settings.set', { chatMemory: 'sometimes' })).toMatchObject({ error: { status: 400 } })
    expect(await t.handle('settings.set', {})).toMatchObject({ error: { status: 400 } })
    expect(t.deps.setSettings).toHaveBeenCalledTimes(2)
  })

  it('lists the tasks, and runs one at once', async () => {
    const task: ScheduledTask = {
      id: 't1',
      name: 'Digest',
      prompt: 'p',
      schedule: { kind: 'daily', time: '08:00' },
      enabled: true,
      telegram: false,
      createdAt: 0,
      nextRunAt: 5,
      lastRun: { at: 1, status: 'done' },
    }
    const t = setup({ tasks: [task] })
    expect(await t.handle('tasks.list', {})).toMatchObject({
      ok: true,
      result: [{ id: 't1', name: 'Digest', nextRunAt: 5 }],
    })
    expect(await t.handle('tasks.run', { taskId: 't1' })).toMatchObject({
      ok: true,
      result: { id: 't1', lastRun: { status: 'done' } },
    })
    expect(await t.handle('tasks.run', { taskId: 'busy' })).toMatchObject({ error: { status: 409, code: 'task_busy' } })
    expect(await t.handle('tasks.run', { taskId: 'zzz' })).toMatchObject({
      error: { status: 404, code: 'task_not_found' },
    })
  })

  it('lists the artifacts of a chat and gives one with its text and versions', async () => {
    const made = makeArtifact({ title: 'Page', kind: 'html', content: '<p>1</p>' }, 1, 'a1')
    if (!made.ok) throw new Error(made.message)
    const a = withNewVersion(made.value, '<p>2</p>', 2, 'second')
    const t = setup({ artifacts: [a] })
    expect(await t.handle('artifacts.list', { chatId: 'c1' })).toMatchObject({
      ok: true,
      result: [{ id: 'a1', title: 'Page', kind: 'html', version: 2, versions: 2 }],
    })
    const one = await t.handle('artifacts.get', { chatId: 'c1', artifactId: 'a1' })
    expect(one).toMatchObject({ ok: true, result: { id: 'a1', version: 2, content: '<p>2</p>' } })
    expect(JSON.stringify(one)).toContain('"note":"second"')
    expect(await t.handle('artifacts.get', { chatId: 'c1', artifactId: 'a1', version: 1 })).toMatchObject({
      result: { version: 1, content: '<p>1</p>' },
    })
    expect(await t.handle('artifacts.get', { chatId: 'c1', artifactId: 'a1', version: 9 })).toMatchObject({
      error: { status: 404, code: 'version_not_found' },
    })
    expect(await t.handle('artifacts.get', { chatId: 'c1', artifactId: 'zz' })).toMatchObject({
      error: { status: 404, code: 'artifact_not_found' },
    })
    expect(await t.handle('artifacts.list', { chatId: 'nope' })).toMatchObject({
      error: { status: 404, code: 'chat_not_found' },
    })
  })
})

describe('the tools an answer used', () => {
  it('lists the names of the tool calls of an assistant message, in order', async () => {
    const answer = createMessage('assistant', 'Done')
    answer.contentParts = [
      { type: 'tool-call', state: 'result', toolCallId: '1', toolName: 'mcp__files__read_file', args: {}, result: 'x' },
      { type: 'tool-call', state: 'result', toolCallId: '2', toolName: 'calculate', args: {}, result: 1 },
      { type: 'tool-call', state: 'result', toolCallId: '3', toolName: 'mcp__files__read_file', args: {}, result: 'y' },
      { type: 'text', text: 'Done' },
    ] as never
    const { handle } = setup({ chat: [createMessage('user', 'q'), answer] })
    const res = (await handle('messages.list', { chatId: 'c1', limit: 50 })) as { result: { tools?: string[] }[] }
    expect(res.result[1].tools).toEqual(['mcp__files__read_file', 'calculate', 'mcp__files__read_file'])
    expect(res.result[0].tools).toBeUndefined()
  })
})

describe('the tokens an answer used', () => {
  it('shows input, output and the cached part when the provider counted them', async () => {
    const counted = createMessage('assistant', 'Done')
    counted.usage = { inputTokens: 1200, outputTokens: 80, cachedInputTokens: 1000 } as never
    const plain = createMessage('assistant', 'Hi')
    const noCache = createMessage('assistant', 'Hm')
    noCache.usage = { inputTokens: 5, outputTokens: 2 } as never
    const { handle } = setup({ chat: [createMessage('user', 'q'), counted, plain, noCache] })
    const res = (await handle('messages.list', { chatId: 'c1', limit: 50 })) as {
      result: { usage?: { input: number; output: number; cached?: number } }[]
    }
    expect(res.result[1].usage).toEqual({ input: 1200, output: 80, cached: 1000 })
    expect(res.result[2].usage).toBeUndefined()
    expect(res.result[3].usage).toEqual({ input: 5, output: 2 })
    expect(res.result[0].usage).toBeUndefined()
  })
})
