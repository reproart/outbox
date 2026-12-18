import { describe, expect, it } from 'vitest'
import {
  AUTOFORMAT_INSTRUCTION,
  autoformatInstruction,
  checkFormatted,
  markersIn,
  protectCode,
  restoreCode,
  splitForFormat,
} from './note-autoformat'

describe("code blocks stay out of the model's hands", () => {
  const text = 'Intro\n\n```js\nconst a = 1\n\nconst b = 2\n```\n\nMiddle\n\n~~~\nplain\n~~~\nEnd'
  it('are swapped for markers and put back exactly', () => {
    const p = protectCode(text)
    expect(p.text).toBe('Intro\n\n[[CODE_BLOCK_1]]\n\nMiddle\n\n[[CODE_BLOCK_2]]\nEnd')
    expect(p.blocks).toEqual(['```js\nconst a = 1\n\nconst b = 2\n```', '~~~\nplain\n~~~'])
    expect(restoreCode(p.text, p.blocks)).toBe(text)
  })

  it('an unclosed fence is text, and a text without code is unchanged', () => {
    expect(protectCode('a\n```\nnever closed').text).toBe('a\n```\nnever closed')
    expect(protectCode('no code here').blocks).toEqual([])
  })

  it('are refused back when the model dropped or doubled a marker', () => {
    const p = protectCode(text)
    expect(restoreCode('Intro\n\nMiddle\n\n[[CODE_BLOCK_2]]', p.blocks)).toBeNull()
    expect(restoreCode('[[CODE_BLOCK_1]] [[CODE_BLOCK_1]] [[CODE_BLOCK_2]]', p.blocks)).toBeNull()
    expect(markersIn('x [[CODE_BLOCK_2]] y [[CODE_BLOCK_5]]')).toEqual([2, 5])
  })
})

describe('splitForFormat', () => {
  it('keeps a short text whole', () => {
    expect(splitForFormat('short', 100)).toEqual(['short'])
  })

  it('cuts at blank lines, puts back to the same text, and keeps the parts under the limit', () => {
    const paras = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} ${'word '.repeat(20)}`.trim())
    const text = paras.join('\n\n')
    const parts = splitForFormat(text, 600)
    expect(parts.join('')).toBe(text)
    expect(parts.length).toBeGreaterThan(3)
    expect(parts.every((p) => p.length <= 600)).toBe(true)
    // every part but the last ends at a paragraph end
    expect(parts.slice(0, -1).every((p) => p.endsWith('\n\n'))).toBe(true)
  })

  it('cuts one very long paragraph at a line end or a sentence end', () => {
    const text = `${'Sentence one is here. '.repeat(100)}`
    const parts = splitForFormat(text, 500)
    expect(parts.join('')).toBe(text)
    expect(parts.every((p) => p.length <= 500)).toBe(true)
    expect(parts.slice(0, -1).every((p) => p.endsWith('. '))).toBe(true)
  })

  it('keeps a list or a table (no blank line inside) in one piece when it fits', () => {
    const list = Array.from({ length: 10 }, (_, i) => `- item ${i}`).join('\n')
    const text = `${'a'.repeat(300)}\n\n${list}\n\n${'b'.repeat(300)}`
    const parts = splitForFormat(text, 400)
    expect(parts.join('')).toBe(text)
    expect(parts.some((p) => p.includes('- item 0') && p.includes('- item 9'))).toBe(true)
  })
})

describe('instructions', () => {
  it('say what must not change, and for a part of a longer note not to add anything', () => {
    expect(AUTOFORMAT_INSTRUCTION).toMatch(/do not translate/)
    expect(AUTOFORMAT_INSTRUCTION).toMatch(/CODE_BLOCK/)
    expect(autoformatInstruction(1, 1)).toBe(AUTOFORMAT_INSTRUCTION)
    expect(autoformatInstruction(2, 4)).toMatch(/part 2 of 4/)
  })
})

describe('checkFormatted', () => {
  const original =
    'Сервер 10.0.1.50 порт 2222, ссылка https://example.com/a?b=1 и #hermes #память. Лимит 2200 символов.'.repeat(3)
  it('finds nothing in a result that kept everything', () => {
    const result = original.replace(/\. /g, '.\n\n')
    expect(checkFormatted(original, result)).toEqual([])
  })

  it('names the tags, links and numbers the result lost', () => {
    const result = `${'Сервер, ссылка и лимит символов. '.repeat(10)}`
    const w = checkFormatted(original, result)
    expect(w.find((x) => x.kind === 'tags')).toEqual({ kind: 'tags', items: ['#hermes', '#память'] })
    expect(w.find((x) => x.kind === 'links')).toMatchObject({ kind: 'links' })
    expect((w.find((x) => x.kind === 'numbers') as { items: string[] }).items).toEqual(
      expect.arrayContaining(['2200', '2222'])
    )
  })

  it('notes a result much shorter or much longer than the text', () => {
    const text = `${'word '.repeat(100)}`
    expect(checkFormatted(text, 'word '.repeat(40)).some((w) => w.kind === 'shorter')).toBe(true)
    expect(checkFormatted(text, 'word '.repeat(160)).some((w) => w.kind === 'longer')).toBe(true)
    expect(checkFormatted(text, 'word '.repeat(105))).toEqual([])
    // a short text has no ratio to speak of
    expect(checkFormatted('hi there', 'x')).toEqual([])
  })

  it('counts a number as lost only when it appears fewer times', () => {
    expect(checkFormatted('5 and 5 and 7', '5 and 7')).toEqual([{ kind: 'numbers', items: ['5'] }])
    expect(checkFormatted('5 and 7', '5, 5 and 7')).toEqual([])
  })
})
