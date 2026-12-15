/**
 * Small Markdown edits for a plain text field (the note editor): each takes the text and the selection and gives the new
 * text and the selection to put back. No editor library: a note is Markdown text, and these are what its toolbar does.
 */

export interface EditState {
  text: string
  /** the selection: start ≤ end; start = end is a caret */
  start: number
  end: number
}

/** The first and last character of the lines the selection touches */
function lineRange(text: string, start: number, end: number): { from: number; to: number } {
  const from = text.lastIndexOf('\n', start - 1) + 1
  // a selection that ends right after a line break does not include the next line
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end
  const nl = text.indexOf('\n', last)
  return { from, to: nl === -1 ? text.length : nl }
}

/**
 * Wraps the selection in `mark` (**bold**, *italic*, `code`); a selection that is already wrapped, or sits right inside
 * the marks, is unwrapped. An empty selection gets `placeholder`, selected, between the marks.
 */
export function wrapSelection(state: EditState, mark: string, placeholder: string): EditState {
  const { text, start, end } = state
  const n = mark.length
  // the marks are inside the selection
  const selected = text.slice(start, end)
  if (selected.length >= 2 * n && selected.startsWith(mark) && selected.endsWith(mark)) {
    const inner = selected.slice(n, selected.length - n)
    return { text: text.slice(0, start) + inner + text.slice(end), start, end: start + inner.length }
  }
  // the marks are just outside it
  if (text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) {
    return {
      text: text.slice(0, start - n) + selected + text.slice(end + n),
      start: start - n,
      end: end - n,
    }
  }
  const body = selected || placeholder
  const out = text.slice(0, start) + mark + body + mark + text.slice(end)
  return { text: out, start: start + n, end: start + n + body.length }
}

/**
 * Puts `prefix` at the start of each line the selection touches ("- ", "> "); when every one of them already has it, takes
 * it off. A numbered prefix (`1. `) counts the lines.
 */
export function toggleLinePrefix(state: EditState, prefix: '- ' | '> ' | '1. ' | '- [ ] '): EditState {
  const { text, start, end } = state
  const { from, to } = lineRange(text, start, end)
  const lines = text.slice(from, to).split('\n')
  const numbered = prefix === '1. '
  const has = (l: string) => (numbered ? /^\d+\. /.test(l) : l.startsWith(prefix))
  const everyHas = lines.every((l) => l.trim() === '' || has(l))
  const next = lines.map((l, i) => {
    if (everyHas) return numbered ? l.replace(/^\d+\. /, '') : l.startsWith(prefix) ? l.slice(prefix.length) : l
    if (l.trim() === '') return l
    // a list line of another kind changes its marker instead of getting a second one
    const bare = l.replace(/^(?:- \[[ x]\] |- |> |\d+\. )/, '')
    return (numbered ? `${i + 1}. ` : prefix) + bare
  })
  const joined = next.join('\n')
  const out = text.slice(0, from) + joined + text.slice(to)
  return { text: out, start: from, end: from + joined.length }
}

/**
 * Makes the lines a heading of `level` (1 to 4): a line that has another level changes to this one, and when every line
 * already has this level the heading is taken off (the same button turns it on and off).
 */
export function setHeading(state: EditState, level: 1 | 2 | 3 | 4): EditState {
  const { text, start, end } = state
  const { from, to } = lineRange(text, start, end)
  const lines = text.slice(from, to).split('\n')
  const mark = `${'#'.repeat(level)} `
  const same = (l: string) => l.startsWith(mark) && !l.startsWith(`${mark}#`)
  const off = lines.every((l) => l.trim() === '' || same(l))
  const next = lines.map((l) => {
    if (l.trim() === '') return l
    const bare = l.replace(/^#{1,6} /, '')
    return off ? bare : mark + bare
  })
  const joined = next.join('\n')
  return { text: text.slice(0, from) + joined + text.slice(to), start: from, end: from + joined.length }
}

/** `[text](url)`: the selection becomes the text and `url` is selected for typing; with no selection, "link" */
export function insertLink(state: EditState): EditState {
  const { text, start, end } = state
  const label = text.slice(start, end) || 'link'
  const url = 'https://'
  const out = `${text.slice(0, start)}[${label}](${url})${text.slice(end)}`
  const urlStart = start + label.length + 3
  return { text: out, start: urlStart, end: urlStart + url.length }
}

const TABLE = '| Column | Column |\n| --- | --- |\n|  |  |'

/** A table template on its own lines, with the first heading cell selected */
export function insertTable(state: EditState): EditState {
  const { text, start, end } = state
  const before = text.slice(0, start)
  const lead = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
  const after = text.slice(end)
  const trail = after.startsWith('\n') ? '' : '\n'
  const out = before + lead + TABLE + trail + after
  const cell = before.length + lead.length + 2
  return { text: out, start: cell, end: cell + 'Column'.length }
}

/** A fenced block of code: the selection inside it, or an empty one with the caret in */
export function insertCodeBlock(state: EditState): EditState {
  const { text, start, end } = state
  const selected = text.slice(start, end)
  const lead = start === 0 || text[start - 1] === '\n' ? '' : '\n'
  const body = selected || ''
  const out = `${text.slice(0, start)}${lead}\`\`\`\n${body}\n\`\`\`\n${text.slice(end).replace(/^\n/, '')}`
  const caret = start + lead.length + 4
  return { text: out, start: caret, end: caret + body.length }
}

export function wordCount(text: string): number {
  return text.trim() === '' ? 0 : text.trim().split(/\s+/).length
}
