import { describe, expect, it } from 'vitest'
import {
  type EditState,
  insertCodeBlock,
  insertLink,
  insertTable,
  setHeading,
  toggleLinePrefix,
  wordCount,
  wrapSelection,
} from './markdown-edit'

const at = (text: string, start: number, end = start): EditState => ({ text, start, end })
const sel = (r: EditState) => r.text.slice(r.start, r.end)

describe('wrapSelection', () => {
  it('wraps the selection and keeps it selected', () => {
    const r = wrapSelection(at('say hello now', 4, 9), '**', 'bold')
    expect(r.text).toBe('say **hello** now')
    expect(sel(r)).toBe('hello')
  })

  it('puts a placeholder, selected, where nothing is selected', () => {
    const r = wrapSelection(at('a ', 2), '*', 'italic')
    expect(r.text).toBe('a *italic*')
    expect(sel(r)).toBe('italic')
  })

  it('takes the marks off when they are inside the selection or just around it', () => {
    const inside = wrapSelection(at('x **hi** y', 2, 8), '**', 'bold')
    expect(inside.text).toBe('x hi y')
    expect(sel(inside)).toBe('hi')
    const around = wrapSelection(at('x **hi** y', 4, 6), '**', 'bold')
    expect(around.text).toBe('x hi y')
    expect(sel(around)).toBe('hi')
  })
})

describe('toggleLinePrefix', () => {
  it('makes a list of the lines the selection touches, and back', () => {
    const text = 'one\ntwo\nthree'
    const list = toggleLinePrefix(at(text, 1, 6), '- ')
    expect(list.text).toBe('- one\n- two\nthree')
    expect(toggleLinePrefix(at(list.text, list.start, list.end), '- ').text).toBe(text)
  })

  it('numbers the lines, and changes the kind of a list instead of stacking markers', () => {
    expect(toggleLinePrefix(at('a\nb', 0, 3), '1. ').text).toBe('1. a\n2. b')
    expect(toggleLinePrefix(at('- a\n- b', 0, 7), '1. ').text).toBe('1. a\n2. b')
    expect(toggleLinePrefix(at('> a', 0, 3), '- ').text).toBe('- a')
  })

  it('leaves empty lines alone and does not take in the line after a selection that ends at a break', () => {
    expect(toggleLinePrefix(at('a\n\nb', 0, 4), '> ').text).toBe('> a\n\n> b')
    expect(toggleLinePrefix(at('a\nb', 0, 2), '> ').text).toBe('> a\nb')
  })
})

describe('setHeading', () => {
  it('makes a line a heading of the level asked for, and takes it off with the same button', () => {
    for (const level of [1, 2, 3, 4] as const) {
      const on = setHeading(at('Title', 0), level)
      expect(on.text).toBe(`${'#'.repeat(level)} Title`)
      expect(setHeading(at(on.text, 0), level).text).toBe('Title')
    }
  })

  it('changes another level to this one instead of stacking marks', () => {
    expect(setHeading(at('# Title', 0), 3).text).toBe('### Title')
    expect(setHeading(at('#### Deep', 0), 2).text).toBe('## Deep')
    expect(setHeading(at('##### Level five', 0), 2).text).toBe('## Level five')
  })

  it('works on every line the selection touches, leaves empty lines, and is "off" only when all have the level', () => {
    expect(setHeading(at('a\n\nb', 0, 4), 2).text).toBe('## a\n\n## b')
    expect(setHeading(at('## a\nb', 0, 6), 2).text).toBe('## a\n## b')
    expect(setHeading(at('## a\n## b', 0, 9), 2).text).toBe('a\nb')
  })

  it('does not take "###" for "##" (a longer mark is another level)', () => {
    expect(setHeading(at('### x', 0), 2).text).toBe('## x')
  })
})

describe('link, table, code', () => {
  it('makes a link of the selection and selects the address', () => {
    const r = insertLink(at('see docs here', 4, 8))
    expect(r.text).toBe('see [docs](https://) here')
    expect(sel(r)).toBe('https://')
    expect(insertLink(at('', 0)).text).toBe('[link](https://)')
  })

  it('puts a table on its own lines', () => {
    const r = insertTable(at('intro', 5))
    expect(r.text).toBe('intro\n\n| Column | Column |\n| --- | --- |\n|  |  |\n')
    expect(sel(r)).toBe('Column')
    expect(insertTable(at('', 0)).text.startsWith('| Column')).toBe(true)
  })

  it('fences the selection as a block of code', () => {
    const r = insertCodeBlock(at('x = 1', 0, 5))
    expect(r.text).toBe('```\nx = 1\n```\n')
    expect(sel(r)).toBe('x = 1')
  })
})

describe('wordCount', () => {
  it('counts words, not spaces', () => {
    expect(wordCount('')).toBe(0)
    expect(wordCount('  a  b\nc ')).toBe(3)
  })
})
