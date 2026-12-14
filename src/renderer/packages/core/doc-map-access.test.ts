import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('window', { electronAPI: { invoke: vi.fn(async () => ({ exists: false })) } })
const { docMapAccessFor } = await import('./doc-map-access')

const base = {
  enabledBuiltinServers: ['core', 'files'],
  chatServers: undefined,
  folders: ['/work'],
  allowWrite: true,
  restricted: false,
  desktop: true,
}

describe('when document maps are offered', () => {
  it('with Core and Files on, a shared folder and the desktop app; written only where changes are allowed', () => {
    const full = docMapAccessFor(base)
    expect(full?.write).toBeTypeOf('function')
    expect(docMapAccessFor({ ...base, allowWrite: false })?.write).toBeUndefined()
    expect(docMapAccessFor({ ...base, allowWrite: false })?.read).toBeTypeOf('function')
  })

  it('may be read but not written for a message that nobody watches (a task, Telegram, the API)', () => {
    const watched = docMapAccessFor({ ...base, restricted: true })
    expect(watched?.read).toBeTypeOf('function')
    expect(watched?.write).toBeUndefined()
  })

  it('is not offered without Core, without Files, without a folder, on the web, or when the chat leaves them out', () => {
    expect(docMapAccessFor({ ...base, enabledBuiltinServers: ['files'] })).toBeUndefined()
    expect(docMapAccessFor({ ...base, enabledBuiltinServers: ['core'] })).toBeUndefined()
    expect(docMapAccessFor({ ...base, folders: [] })).toBeUndefined()
    expect(docMapAccessFor({ ...base, folders: undefined })).toBeUndefined()
    expect(docMapAccessFor({ ...base, desktop: false })).toBeUndefined()
    expect(docMapAccessFor({ ...base, chatServers: ['files'] })).toBeUndefined()
    expect(docMapAccessFor({ ...base, chatServers: ['core', 'files'] })).toBeDefined()
  })

  it('reads through the main process', async () => {
    const access = docMapAccessFor(base)
    expect(await access?.read('a.pdf')).toEqual({ exists: false })
    const invoke = (window as unknown as { electronAPI: { invoke: ReturnType<typeof vi.fn> } }).electronAPI.invoke
    expect(invoke).toHaveBeenCalledWith('doc-map:read', 'a.pdf')
  })
})
