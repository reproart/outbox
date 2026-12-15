// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { isEmptyArea } from './empty-area'

/** jsdom does not lay anything out: the lines of text are given */
function withLines(lines: { left: number; right: number; top: number; bottom: number }[]) {
  const original = document.createRange
  document.createRange = () => ({ selectNodeContents() {}, getClientRects: () => lines }) as unknown as Range
  return () => {
    document.createRange = original
  }
}

function html(markup: string) {
  document.body.innerHTML = markup
  return (selector: string) => document.querySelector(selector) as Element
}

describe('an empty place of a note', () => {
  it('is a margin, a gap between paragraphs or any plain block with no text of its own', () => {
    const $ = html('<div id="card"><div id="row"></div><div id="body"><p>text</p></div></div>')
    expect(isEmptyArea($('#card'), 5, 5)).toBe(true)
    expect(isEmptyArea($('#row'), 5, 5)).toBe(true)
    expect(isEmptyArea($('#body'), 5, 5)).toBe(true)
  })

  it('is never a link, a button, an image, code or a table', () => {
    const $ = html(
      '<div><a href="#">x</a><button>b</button><img alt=""><pre><code>c</code></pre><table><tr><td id="td">1</td></tr></table></div>'
    )
    for (const sel of ['a', 'button', 'img', 'pre', 'code', '#td']) expect(isEmptyArea($(sel), 5, 5)).toBe(false)
  })

  it('is the free end of a line of text, but not the text itself', () => {
    const $ = html('<div><p id="p">A short line</p></div>')
    const restore = withLines([{ left: 0, right: 100, top: 0, bottom: 20 }])
    try {
      expect(isEmptyArea($('#p'), 50, 10)).toBe(false)
      expect(isEmptyArea($('#p'), 400, 10)).toBe(true)
      expect(isEmptyArea($('#p'), 50, 60)).toBe(true)
    } finally {
      restore()
    }
  })

  it('counts a click on text that cannot be measured as on text, so that nothing folds by mistake', () => {
    const $ = html('<div><p id="p">text</p></div>')
    const restore = withLines([])
    try {
      expect(isEmptyArea($('#p'), 400, 10)).toBe(false)
    } finally {
      restore()
    }
  })

  it('inline emphasis inside a paragraph is text too', () => {
    const $ = html('<p><strong id="s">bold</strong></p>')
    const restore = withLines([{ left: 0, right: 40, top: 0, bottom: 20 }])
    try {
      expect(isEmptyArea($('#s'), 10, 10)).toBe(false)
      expect(isEmptyArea($('#s'), 300, 10)).toBe(true)
    } finally {
      restore()
    }
  })
})
