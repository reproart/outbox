import { extractTags } from './tags'

/**
 * Auto-format of a note by the model: fix spelling and punctuation and lay the text out as clean Markdown, without
 * changing what it says. The model never sees code blocks (they are swapped for markers and put back), a long note
 * goes in parts, and the result is checked against the original before the user is asked: what must not change
 * (#tags, links, numbers) is compared, and a part the model did not return whole stays as it was.
 */

export const AUTOFORMAT_INSTRUCTION =
  'Auto-format the text. Fix spelling, punctuation and grammar mistakes. Lay it out as clean Markdown: split a wall of text into paragraphs, make a line that is plainly a heading a heading (#, ##, ###), write lists as lists, fix the spacing and the blank lines. Keep the language, the wording, the meaning and the order: do not translate, shorten, summarize, add or drop anything. Keep every #tag, link, number, name and quotation as it is. A line like [[CODE_BLOCK_1]] stands for a block of code: keep each such line exactly as it is, once, on its own line.'

/** A part of a long note goes to the model at most this long (in characters) */
export const AUTOFORMAT_PART_MAX = 5000

const FENCE = /^\s*(```|~~~)/

export interface ProtectedText {
  text: string
  blocks: string[]
}

const marker = (n: number) => `[[CODE_BLOCK_${n}]]`

/** The text with every fenced block of code replaced by a marker line (the blocks are kept, in order) */
export function protectCode(text: string): ProtectedText {
  const lines = text.split('\n')
  const out: string[] = []
  const blocks: string[] = []
  let current: string[] | null = null
  let fence = ''
  for (const line of lines) {
    if (current === null) {
      const m = FENCE.exec(line)
      if (m) {
        current = [line]
        fence = m[1]
      } else {
        out.push(line)
      }
      continue
    }
    current.push(line)
    if (line.trim().startsWith(fence) && current.length > 1) {
      blocks.push(current.join('\n'))
      out.push(marker(blocks.length))
      current = null
    }
  }
  // a fence that was never closed is not a block: it stays text
  if (current) out.push(...current)
  return { text: out.join('\n'), blocks }
}

/** The result with the blocks put back; null when a marker the text had is missing or stands twice */
export function restoreCode(
  result: string,
  blocks: string[],
  expected: number[] = blocks.map((_, i) => i + 1)
): string | null {
  let out = result
  for (const n of expected) {
    const m = marker(n)
    const first = out.indexOf(m)
    if (first < 0 || out.indexOf(m, first + m.length) >= 0) return null
    out = `${out.slice(0, first)}${blocks[n - 1]}${out.slice(first + m.length)}`
  }
  return out
}

/** The numbers of the markers in a text */
export function markersIn(text: string): number[] {
  return [...text.matchAll(/\[\[CODE_BLOCK_(\d+)\]\]/g)].map((m) => Number(m[1]))
}

/** Pieces of the text, cut at blank lines where it can be, that put together are the text; none is longer than `max` unless it cannot be cut */
export function splitForFormat(text: string, max = AUTOFORMAT_PART_MAX): string[] {
  if (text.length <= max) return [text]
  const lines = text.split('\n')
  // blocks: runs of lines up to and including the blank lines that follow them
  const blocks: string[] = []
  let cur = ''
  let sawBlank = false
  lines.forEach((line, i) => {
    const blank = line.trim() === ''
    if (sawBlank && !blank && cur) {
      blocks.push(cur)
      cur = ''
    }
    sawBlank = blank
    cur += i < lines.length - 1 ? `${line}\n` : line
  })
  if (cur) blocks.push(cur)

  const pieces: string[] = []
  for (const block of blocks) {
    if (block.length <= max) {
      pieces.push(block)
      continue
    }
    // one block longer than a part: cut at a line end, else at a sentence end, else anywhere
    let rest = block
    while (rest.length > max) {
      const slice = rest.slice(0, max)
      let at = slice.lastIndexOf('\n') + 1
      if (at < max / 2) at = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? ')) + 2
      if (at < max / 2) at = max
      pieces.push(rest.slice(0, at))
      rest = rest.slice(at)
    }
    if (rest) pieces.push(rest)
  }
  const parts: string[] = []
  for (const piece of pieces) {
    if (parts.length > 0 && parts[parts.length - 1].length + piece.length <= max) parts[parts.length - 1] += piece
    else parts.push(piece)
  }
  return parts
}

/** The instruction for one part of a note (the first part of one when the note is short) */
export function autoformatInstruction(part: number, parts: number): string {
  if (parts <= 1) return AUTOFORMAT_INSTRUCTION
  return `${AUTOFORMAT_INSTRUCTION} This is part ${part} of ${parts} of a longer note: format it the way the whole note would be, and add no title, introduction or conclusion of your own.`
}

export type FormatWarning =
  | { kind: 'tags' | 'links' | 'numbers'; items: string[] }
  | { kind: 'shorter' | 'longer' }
  | { kind: 'kept'; parts: number[] }

const LINK = /https?:\/\/[^\s)\]>"']+/g
const NUMBER = /\d+(?:[.,:]\d+)*/g

function counts(items: string[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1)
  return m
}

/** What the result lost that must not be lost, and whether it is much shorter or longer than the original */
export function checkFormatted(original: string, result: string): FormatWarning[] {
  const warnings: FormatWarning[] = []
  const lost = (before: string[], after: string[]) => {
    const have = counts(after)
    const missing: string[] = []
    for (const [item, n] of counts(before)) if ((have.get(item) ?? 0) < n && !missing.includes(item)) missing.push(item)
    return missing
  }
  const tags = lost(extractTags(original), extractTags(result)).map((t) => `#${t}`)
  if (tags.length) warnings.push({ kind: 'tags', items: tags.slice(0, 8) })
  const links = lost(original.match(LINK) ?? [], result.match(LINK) ?? [])
  if (links.length) warnings.push({ kind: 'links', items: links.slice(0, 5) })
  const numbers = lost(original.match(NUMBER) ?? [], result.match(NUMBER) ?? [])
  if (numbers.length) warnings.push({ kind: 'numbers', items: numbers.slice(0, 8) })
  if (original.length >= 200) {
    const ratio = result.length / original.length
    if (ratio < 0.75) warnings.push({ kind: 'shorter' })
    else if (ratio > 1.4) warnings.push({ kind: 'longer' })
  }
  return warnings
}
