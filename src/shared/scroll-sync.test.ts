import { describe, expect, it } from 'vitest'
import { type BlockMap, lineAtScroll, lineForPreviewScroll, previewScrollForLine, scrollOfLine } from './scroll-sync'

// an editor whose lines are 20 px (the third is a long paragraph of four screen lines) and a content of 8 lines
const lineTops = [0, 20, 40, 120, 140, 160, 180, 200]
const contentHeight = 220

describe('editor positions', () => {
  it('finds the line at the top, with the fraction inside a line', () => {
    expect(lineAtScroll(lineTops, contentHeight, 0)).toBe(1)
    expect(lineAtScroll(lineTops, contentHeight, 20)).toBe(2)
    expect(lineAtScroll(lineTops, contentHeight, 80)).toBe(3.5) // half way down the long paragraph (line 3: 40-120)
    expect(lineAtScroll(lineTops, contentHeight, 210)).toBeCloseTo(8.5)
    expect(lineAtScroll([], 0, 5)).toBe(1)
  })

  it('is the inverse of scrollOfLine', () => {
    for (const line of [1, 2, 3.25, 3.5, 4, 7.75, 8]) {
      expect(lineAtScroll(lineTops, contentHeight, scrollOfLine(lineTops, contentHeight, line))).toBeCloseTo(line)
    }
    expect(scrollOfLine(lineTops, contentHeight, 99)).toBe(contentHeight)
  })
})

// a preview with four blocks: a heading (lines 1-2), a paragraph (3-4), a list (5-7), a paragraph (8)
const map: BlockMap = { lines: [1, 3, 5, 8], tops: [0, 60, 300, 340], heights: [40, 220, 30, 60] }
const total = 8

describe('preview positions', () => {
  it('puts a block at the top when its first line is', () => {
    expect(previewScrollForLine(map, total, 1)).toBe(0)
    expect(previewScrollForLine(map, total, 3)).toBe(60)
    expect(previewScrollForLine(map, total, 5)).toBe(300)
    expect(previewScrollForLine(map, total, 8)).toBe(340)
  })

  it('goes through a block in step with the lines of its source', () => {
    // half way from line 3 to line 5 is half way through the paragraph, up to the next block
    expect(previewScrollForLine(map, total, 4)).toBe(180)
    expect(previewScrollForLine(map, total, 2)).toBe(30)
    expect(previewScrollForLine(map, total, 9)).toBe(400) // the end
  })

  it('is the inverse of the other direction', () => {
    for (const line of [1, 1.5, 3, 4, 4.75, 5, 6.5, 8, 8.5]) {
      const at = previewScrollForLine(map, total, line) as number
      expect(lineForPreviewScroll(map, total, at)).toBeCloseTo(line)
    }
  })

  it('has nothing to say about a preview with no blocks', () => {
    const none: BlockMap = { lines: [], tops: [], heights: [] }
    expect(previewScrollForLine(none, 5, 2)).toBeNull()
    expect(lineForPreviewScroll(none, 5, 20)).toBeNull()
  })

  it('handles blank lines before the first block', () => {
    const late: BlockMap = { lines: [4, 8], tops: [10, 100], heights: [80, 50] }
    expect(previewScrollForLine(late, 10, 1)).toBe(0)
    expect(previewScrollForLine(late, 10, 4)).toBe(10)
    expect(lineForPreviewScroll(late, 10, 0)).toBe(1)
  })
})
