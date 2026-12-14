/**
 * The outline of a long text file that is attached to a message and shown to the model cut (its first lines only): where
 * its parts begin, so that the model can go to "the chapter about …" with read_file instead of paging through the file.
 * Found by the look of the lines (Markdown headings, "Chapter 3", "3.2 Title", a line of capitals standing alone), not by
 * knowing the format, so it is a help and not a table of contents: with fewer than a few such lines there is no outline.
 */

export const OUTLINE_MAX_ENTRIES = 60
export const OUTLINE_MAX_CHARS = 3500
export const OUTLINE_MIN_ENTRIES = 3
const TITLE_MAX = 80
const LINE_MAX = 100
/** The same line this many times is a running header of a page, not a heading */
const RUNNING_HEADER_MIN = 5

export interface OutlineEntry {
  /** where the part begins: the `lineOffset` that read_file needs (the first line is 0) */
  lineOffset: number
  title: string
}

const STRUCTURE =
  /^(?:Глава|ГЛАВА|Часть|ЧАСТЬ|Раздел|РАЗДЕЛ|Приложение|ПРИЛОЖЕНИЕ|Том|ТОМ|Книга|КНИГА|Chapter|CHAPTER|Part|PART|Section|SECTION|Appendix|APPENDIX|Book|BOOK)\s+(?:\d+|[IVXLCDM]+)(?=[\s.:—–-]|$)/
const NUMBERED = /^\d{1,2}(?:\.\d{1,2}){0,3}[.)]?\s+\p{Lu}/u
const MARKDOWN = /^#{1,4}\s+\S/

function isBlank(line: string | undefined): boolean {
  return line === undefined || line.trim() === ''
}

/** A line of capitals standing alone: at least two letters, most of them capitals ("INTRODUCTION", "ЗАКЛЮЧЕНИЕ") */
function isCapsLine(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? []
  if (letters.length < 4) return false
  const upper = letters.filter((c) => c === c.toLocaleUpperCase() && c !== c.toLocaleLowerCase()).length
  return upper / letters.length >= 0.9 && !/[.!?]$/.test(text)
}

/** The places in `lines` where a part begins, from line `from` on (the lines before it are in the preview) */
export function extractOutline(lines: string[], from = 0): OutlineEntry[] {
  const found: OutlineEntry[] = []
  let inFence = false
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].trim()
    if (text.startsWith('```') || text.startsWith('~~~')) {
      inFence = !inFence
      continue
    }
    if (inFence || i < from || text === '' || text.length > LINE_MAX) continue
    const before = isBlank(lines[i - 1])
    const after = isBlank(lines[i + 1])
    let heading = false
    if (MARKDOWN.test(text)) heading = true
    else if (before && STRUCTURE.test(text) && text.split(/\s+/).length <= 12) heading = true
    else if (before && after && NUMBERED.test(text) && !/[.,;:]$/.test(text) && text.split(/\s+/).length <= 12) {
      heading = true
    } else if (before && after && isCapsLine(text)) heading = true
    if (heading)
      found.push({ lineOffset: i, title: text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1)}…` : text })
  }
  // a line that comes back again and again is the top of every page
  const counts = new Map<string, number>()
  for (const e of found) counts.set(e.title, (counts.get(e.title) ?? 0) + 1)
  const entries = found.filter((e) => (counts.get(e.title) ?? 0) < RUNNING_HEADER_MIN)
  return entries.length >= OUTLINE_MIN_ENTRIES ? entries : []
}

/** At most `max` entries spread over the whole list, so that the outline reaches the end of the file */
export function thin<T>(entries: T[], max: number): T[] {
  if (entries.length <= max) return entries
  const out: T[] = []
  for (let k = 0; k < max; k++) out.push(entries[Math.round((k * (entries.length - 1)) / (max - 1))])
  return out
}

/** The outline as the text that goes to the model, or '' when the file has none */
export function formatOutline(entries: OutlineEntry[]): string {
  if (entries.length === 0) return ''
  let shown = thin(entries, OUTLINE_MAX_ENTRIES)
  const render = (list: OutlineEntry[]) => list.map((e) => `- ${e.title} (lineOffset=${e.lineOffset})`).join('\n')
  let body = render(shown)
  // a very long list of long titles is cut further, evenly
  while (body.length > OUTLINE_MAX_CHARS && shown.length > OUTLINE_MIN_ENTRIES) {
    shown = thin(entries, Math.max(OUTLINE_MIN_ENTRIES, Math.floor(shown.length * 0.8)))
    body = render(shown)
  }
  const more =
    entries.length > shown.length
      ? `\n(${entries.length - shown.length} more places not shown; search_file_content finds them)`
      : ''
  return `${body}${more}`
}

const cache = new Map<string, string>()

/**
 * The outline of a file for its message. A file is attached to a message that goes out with every later request, so the
 * result is kept by the file's key and size and not worked out again each time.
 */
export function outlineFor(key: string, lines: string[], from: number): string {
  const id = `${key}:${lines.length}:${from}`
  const hit = cache.get(id)
  if (hit !== undefined) return hit
  const text = formatOutline(extractOutline(lines, from))
  cache.set(id, text)
  if (cache.size > 30) cache.delete(cache.keys().next().value as string)
  return text
}
