import { describe, expect, it } from 'vitest'
import { cleanApiSettings } from './local-api'

describe('cleanApiSettings', () => {
  it('accepts the allowed keys with values that fit', () => {
    expect(cleanApiSettings({ chatMemory: 'all', notesForModel: true, toolResultsInHistory: 'always' })).toEqual({
      ok: true,
      patch: { chatMemory: 'all', notesForModel: true, toolResultsInHistory: 'always' },
    })
  })

  it('refuses a key that is not on the list, naming the ones that are (never a key, a folder or a provider)', () => {
    const res = cleanApiSettings({ providers: {} })
    expect(res.ok).toBe(false)
    expect(res.ok === false && res.message).toContain('chatMemory')
    for (const forbidden of ['apiKey', 'mcp', 'proxy', 'defaultChatModel', 'licenseKey']) {
      expect(cleanApiSettings({ [forbidden]: 'x' }).ok).toBe(false)
    }
  })

  it('lets the new-chat web search be put back to "not chosen" with null, and no other key', () => {
    expect(cleanApiSettings({ newChatsWebSearch: null })).toEqual({ ok: true, patch: { newChatsWebSearch: null } })
    expect(cleanApiSettings({ newChatsWebSearch: false }).ok).toBe(true)
    expect(cleanApiSettings({ newChatsWebSearch: 'yes' }).ok).toBe(false)
    expect(cleanApiSettings({ notesForModel: null }).ok).toBe(false)
    expect(cleanApiSettings({ chatMemory: null }).ok).toBe(false)
  })

  it('refuses a value that does not fit, and nothing at all', () => {
    expect(cleanApiSettings({ chatMemory: 'sometimes' }).ok).toBe(false)
    expect(cleanApiSettings({ notesForModel: 'yes' }).ok).toBe(false)
    expect(cleanApiSettings({}).ok).toBe(false)
    expect(cleanApiSettings([1]).ok).toBe(false)
    expect(cleanApiSettings(null).ok).toBe(false)
  })
})
