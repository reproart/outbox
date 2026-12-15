import type { Message } from '@shared/types'
import { describe, expect, it, vi } from 'vitest'

const invoke = vi.fn<(channel: string, ...args: unknown[]) => Promise<unknown>>(async (channel) =>
  channel === 'doc-map:list' ? [] : { exists: false }
)
vi.stubGlobal('window', { electronAPI: { invoke } })
const stored = new Map<string, { key: string; name: string; map: string; madeAt: number }[]>()
vi.mock('./chat-maps', () => ({
  getChatMaps: async (sessionId: string) => stored.get(sessionId) ?? [],
  putChatMap: async (sessionId: string, key: string, name: string, map: string) => {
    if (!map.trim()) return { ok: false, error: 'The map is empty.' }
    stored.set(sessionId, [
      ...(stored.get(sessionId) ?? []).filter((m) => m.key !== key),
      { key, name, map, madeAt: 1 },
    ])
    return { ok: true, chars: map.length }
  },
}))
const { docMapAccessFor } = await import('./doc-map-access')

const attached = [
  {
    id: 'm1',
    role: 'user',
    contentParts: [{ type: 'text', text: 'see' }],
    files: [{ id: 'f1', name: 'book.pdf', fileType: 'application/pdf', storageKey: 'key-1' }],
  },
] as unknown as Message[]

const base = {
  enabledBuiltinServers: ['core', 'files'],
  chatServers: undefined,
  folders: ['/work'],
  allowWrite: true,
  restricted: false,
  desktop: true,
  sessionId: 's1',
  messages: [] as Message[],
}

describe('when document maps are offered', () => {
  it('with Core and Files on, a shared folder and the desktop app; written only where changes are allowed', () => {
    expect(docMapAccessFor(base)?.write).toBeTypeOf('function')
    expect(docMapAccessFor({ ...base, allowWrite: false })?.write).toBeUndefined()
    expect(docMapAccessFor({ ...base, allowWrite: false })?.read).toBeTypeOf('function')
  })

  it('may be read but not written for a message that nobody watches (a task, Telegram, the API)', () => {
    const watched = docMapAccessFor({ ...base, restricted: true })
    expect(watched?.read).toBeTypeOf('function')
    expect(watched?.write).toBeUndefined()
    expect(docMapAccessFor({ ...base, restricted: true, messages: attached })?.write).toBeUndefined()
  })

  it('is not offered without Core, or (with no attachment) without Files, a folder, or the desktop app', () => {
    expect(docMapAccessFor({ ...base, enabledBuiltinServers: ['files'] })).toBeUndefined()
    expect(docMapAccessFor({ ...base, enabledBuiltinServers: ['core'] })).toBeUndefined()
    expect(docMapAccessFor({ ...base, folders: [] })).toBeUndefined()
    expect(docMapAccessFor({ ...base, folders: undefined })).toBeUndefined()
    expect(docMapAccessFor({ ...base, desktop: false })).toBeUndefined()
    expect(docMapAccessFor({ ...base, chatServers: ['files'] })).toBeUndefined()
    expect(docMapAccessFor({ ...base, chatServers: ['core', 'files'] })).toBeDefined()
  })

  it('is offered for a chat with an attachment, with no folder at all, and the web app too', () => {
    const access = docMapAccessFor({
      ...base,
      enabledBuiltinServers: ['core'],
      folders: [],
      desktop: false,
      messages: attached,
    })
    expect(access?.read).toBeTypeOf('function')
    // an attachment can be written about even where no folder is shared
    expect(access?.write).toBeTypeOf('function')
    // but Core off, or left out by the chat, still means none
    expect(docMapAccessFor({ ...base, enabledBuiltinServers: [], messages: attached })).toBeUndefined()
  })
})

describe('maps of attachments', () => {
  const access = () => docMapAccessFor({ ...base, enabledBuiltinServers: ['core'], folders: [], messages: attached })

  it("are written in the chat by the attachment's key or its name, and read back, never stale", async () => {
    stored.clear()
    const a = access()
    expect(await a?.read('key-1')).toEqual({ exists: false, source: 'key-1' })
    expect(await a?.write?.('key-1', '# Parts\n- Intro')).toMatchObject({ ok: true, source: 'key-1' })
    expect(await a?.read('key-1')).toMatchObject({
      exists: true,
      source: 'key-1',
      name: 'book.pdf',
      stale: false,
      map: '# Parts\n- Intro',
    })
    // by name as well, and a second write replaces the first
    await a?.write?.('book.pdf', 'second')
    expect(await a?.read('book.pdf')).toMatchObject({ map: 'second' })
    expect(stored.get('s1')).toHaveLength(1)
    expect(invoke).not.toHaveBeenCalled()
  })

  it("are listed with the name, and the shared folders' maps come after them", async () => {
    stored.clear()
    invoke.mockClear()
    invoke.mockImplementation(async (channel: string) =>
      channel === 'doc-map:list' ? [{ source: 'r/q1.txt', made: 'x', stale: false, chars: 3 }] : { exists: false }
    )
    const a = docMapAccessFor({ ...base, messages: attached })
    await a?.write?.('key-1', 'notes')
    const list = await a?.list()
    expect(list?.map((m) => [m.source, m.name])).toEqual([
      ['key-1', 'book.pdf'],
      ['r/q1.txt', undefined],
    ])
  })

  it('a name used by two attachments is not a key; other sources go to the shared folders', async () => {
    invoke.mockClear()
    const two = [
      ...attached,
      {
        id: 'm2',
        role: 'user',
        contentParts: [],
        files: [{ id: 'f2', name: 'book.pdf', fileType: 'x', storageKey: 'key-2' }],
      },
    ] as unknown as Message[]
    const a = docMapAccessFor({ ...base, messages: two })
    await a?.read('book.pdf')
    expect(invoke).toHaveBeenCalledWith('doc-map:read', 'book.pdf')
    await a?.read('key-2')
    expect(invoke).toHaveBeenCalledTimes(1)
  })

  it('say so when the source is neither an attachment nor in a shared folder', async () => {
    const a = access()
    const res = await a?.read('/etc/passwd')
    expect(res).toMatchObject({ exists: false })
    expect(res?.exists === false && res.error).toContain('Not an attachment')
    expect(await a?.write?.('/etc/passwd', 'x')).toMatchObject({ ok: false })
  })

  it('refuse an empty map', async () => {
    expect(await access()?.write?.('key-1', '  ')).toMatchObject({ ok: false })
  })
})

describe('the shared folders', () => {
  it('are read through the main process', async () => {
    invoke.mockClear()
    invoke.mockImplementation(async () => ({ exists: false }))
    const access = docMapAccessFor(base)
    expect(await access?.read('a.pdf')).toEqual({ exists: false })
    expect(invoke).toHaveBeenCalledWith('doc-map:read', 'a.pdf')
  })
})
