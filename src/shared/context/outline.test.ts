import { describe, expect, it } from 'vitest'
import { extractOutline, formatOutline, OUTLINE_MAX_CHARS, OUTLINE_MAX_ENTRIES, outlineFor, thin } from './outline'

const text = (s: string) => s.split('\n')
const titles = (lines: string[], from = 0) => extractOutline(lines, from).map((e) => e.title)

describe('extractOutline', () => {
  it('finds Markdown headings, outside fenced code', () => {
    const lines = text('# One\n\ntext\n\n## Two\n\n```\n# not a heading\n```\n\n### Three\n\nmore')
    expect(titles(lines)).toEqual(['# One', '## Two', '### Three'])
  })

  it('finds "Chapter 3" and "Глава 4" style lines, and roman numbers, after a blank line', () => {
    const lines = text('Intro.\n\nChapter 1. The start\n\nbody\n\nГлава II\n\nbody\n\nPART 3 — The end\n\nbody')
    expect(titles(lines)).toEqual(['Chapter 1. The start', 'Глава II', 'PART 3 — The end'])
  })

  it('does not take a sentence that begins with a structure word, or one not after a blank line', () => {
    const lines = text(
      'Part of the problem is that we ran out.\nChapter 4 shows how.\n\nSection 9 is where it ends but this is a long sentence that goes on and on and on and on.'
    )
    expect(extractOutline(lines)).toEqual([])
  })

  it('finds numbered titles and capitals standing alone, but not numbered list items', () => {
    const lines = text(
      '1. Introduction\n\ntext\n\n2.1 Methods\n\ntext\n\nRESULTS\n\ntext\n\n- 3. an item in a list.\n1. Buy milk.\n2. Buy bread.'
    )
    expect(titles(lines)).toEqual(['1. Introduction', '2.1 Methods', 'RESULTS'])
  })

  it('leaves out what comes back on every page, and gives nothing for fewer than three places', () => {
    const page = 'ANNUAL REPORT\n\nsome text\n\n'
    const lines = text(`${page.repeat(8)}# A\n\n# B`)
    expect(extractOutline(lines)).toEqual([])
    expect(titles(text('# A\n\n# B\n\n# C'))).toEqual(['# A', '# B', '# C'])
  })

  it('starts after the preview: what is already shown is not listed', () => {
    const lines = text('# A\n\n# B\n\n# C\n\n# D\n\n# E')
    expect(extractOutline(lines, 4).map((e) => e.lineOffset)).toEqual([4, 6, 8])
  })

  it('gives the lineOffset that read_file needs: the index of the line', () => {
    const lines = ['x', '', '## Methods', '', 'y', '', '## Results', '', '## End']
    expect(extractOutline(lines).map((e) => [e.lineOffset, lines[e.lineOffset]])).toEqual([
      [2, '## Methods'],
      [6, '## Results'],
      [8, '## End'],
    ])
  })
})

describe('formatOutline', () => {
  it('writes each place with its offset, and nothing for none', () => {
    expect(formatOutline([])).toBe('')
    expect(formatOutline([{ lineOffset: 7, title: 'A' }])).toBe('- A (lineOffset=7)')
  })

  it('thins a long list evenly, so that it reaches the end of the file, and says so', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ lineOffset: i * 10, title: `Title ${i}` }))
    const out = formatOutline(many)
    expect(out.split('\n').filter((l) => l.startsWith('- ')).length).toBeLessThanOrEqual(OUTLINE_MAX_ENTRIES)
    expect(out).toContain('Title 0 ')
    expect(out).toContain('Title 299')
    expect(out).toContain('more places not shown')
    expect(out.length).toBeLessThan(OUTLINE_MAX_CHARS + 200)
  })

  it('stays within its size even with long titles', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ lineOffset: i, title: `${'x'.repeat(75)}${i}` }))
    expect(formatOutline(many).length).toBeLessThan(OUTLINE_MAX_CHARS + 200)
  })
})

describe('thin and outlineFor', () => {
  it('keeps the ends when it thins', () => {
    const list = Array.from({ length: 100 }, (_, i) => i)
    const t = thin(list, 5)
    expect(t).toHaveLength(5)
    expect(t[0]).toBe(0)
    expect(t[4]).toBe(99)
    expect(thin([1, 2], 5)).toEqual([1, 2])
  })

  it('is worked out once for the same file', () => {
    const lines = text('# A\n\n# B\n\n# C')
    const a = outlineFor('k1', lines, 0)
    expect(a).toContain('# A (lineOffset=0)')
    // another size is another file: worked out again (and has no places)
    expect(outlineFor('k1', ['changed'], 0)).toBe('')
    expect(outlineFor('k1', lines, 0)).toBe(a)
  })
})
