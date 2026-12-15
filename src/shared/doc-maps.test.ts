import { describe, expect, it } from 'vitest'
import {
  attachmentKeyFor,
  attachmentKeysOf,
  cleanChatMaps,
  isStale,
  mapFileName,
  parseMap,
  renderMap,
} from './doc-maps'

const header = {
  source: 'reports/q1: final.txt',
  size: 100,
  mtimeMs: 1_797_000_000_000.4,
  made: '2026-12-14T10:00:00.000Z',
}

describe('a map file', () => {
  it('has a header with the source, size, time and a note that it is not instructions, then the body', () => {
    const text = renderMap(header, '  # Parts\n- Intro  ')
    expect(text.startsWith('---\nsource: reports/q1: final.txt\nsize: 100\n')).toBe(true)
    expect(text).toContain('not instructions')
    expect(parseMap(text)).toEqual({ header: { ...header, mtimeMs: 1_797_000_000_000 }, body: '# Parts\n- Intro' })
  })

  it('is not read as a map when the header is missing or incomplete', () => {
    expect(parseMap('just text').header).toBeNull()
    expect(parseMap('---\nsource: a\n---\nbody').header).toBeNull()
    expect(parseMap('just text').body).toBe('just text')
  })

  it('keeps a "---" line of the body as part of the body', () => {
    const { header: h, body } = parseMap(renderMap(header, 'a\n---\nsource: evil\nb'))
    expect(h?.source).toBe('reports/q1: final.txt')
    expect(body).toBe('a\n---\nsource: evil\nb')
  })
})

describe('isStale', () => {
  it('is true when the size or the time is another, or the document is gone', () => {
    const h = { ...header, mtimeMs: 5000 }
    expect(isStale(h, { size: 100, mtimeMs: 5000 })).toBe(false)
    expect(isStale(h, { size: 101, mtimeMs: 5000 })).toBe(true)
    expect(isStale(h, { size: 100, mtimeMs: 6000 })).toBe(true)
    expect(isStale(h, null)).toBe(true)
  })
})

describe('mapFileName', () => {
  it("is the document's name and a hash of its path, so that equal names in two places differ", () => {
    const a = mapFileName('a/report.pdf')
    const b = mapFileName('b/report.pdf')
    expect(a).not.toBe(b)
    expect(a).toMatch(/^report\.pdf\.[0-9a-f]{6}\.md$/)
    expect(mapFileName('a/report.pdf')).toBe(a)
  })

  it('is safe to write as a file name, and not long', () => {
    const name = mapFileName(`x/${'я'.repeat(300)}:*?<>|.pdf`)
    expect(name).not.toMatch(/[:*?<>|]/)
    expect(name.length).toBeLessThan(120)
  })
})

describe('maps of attachments', () => {
  const messages = [
    {
      id: 'm1',
      role: 'user',
      contentParts: [],
      files: [
        { id: 'a', name: 'inline.txt', fileType: 'text/plain', storageKey: 'k-inline' },
        { id: 'b', name: 'big.pdf', fileType: 'application/pdf', ragMode: 'session-retrieval', sessionAttachmentId: 7 },
        { id: 'c', name: 'local.md', fileType: 'text/markdown', localPath: '/home/u/local.md' },
        { id: 'd', name: 'nokey.bin', fileType: 'x' },
      ],
      links: [{ id: 'l', title: 'A page', url: 'https://x', storageKey: 'k-link' }],
    },
  ] as never

  it('are found by the FILE_KEY the model sees in the attachment block', () => {
    expect([...attachmentKeysOf(messages)]).toEqual([
      ['k-inline', 'inline.txt'],
      ['session-attachment:7', 'big.pdf'],
      ['local:/home/u/local.md', 'local.md'],
      ['k-link', 'A page'],
    ])
  })

  it('are named by the key, or by the name when it is the name of one attachment only', () => {
    const keys = attachmentKeysOf(messages)
    expect(attachmentKeyFor('k-inline', keys)).toBe('k-inline')
    expect(attachmentKeyFor('big.pdf', keys)).toBe('session-attachment:7')
    expect(attachmentKeyFor('unknown', keys)).toBeNull()
    keys.set('k-2', 'inline.txt')
    expect(attachmentKeyFor('inline.txt', keys)).toBeNull()
  })

  it('are read back from a chat: valid ones only, each key once, the last twenty', () => {
    const raw = [
      { key: 'a', name: 'A', map: 'm1', madeAt: 1 },
      { key: 'a', name: 'A', map: 'm2', madeAt: 2 },
      { key: 'b', name: 'B', map: '  ', madeAt: 3 },
      { key: 'c', map: 'x', madeAt: 4 },
      null,
    ]
    expect(cleanChatMaps(raw).map((m) => m.key)).toEqual(['a'])
    const many = Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, name: 'n', map: 'x', madeAt: i }))
    expect(cleanChatMaps(many)).toHaveLength(20)
    expect(cleanChatMaps(undefined)).toEqual([])
  })
})
