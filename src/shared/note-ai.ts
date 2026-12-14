import { extractTags, normalizeTag, tokenizeName } from './tags'

/**
 * Commands of the model for a note (the editor's AI panel) and tag suggestions. The instructions to the model are fixed
 * texts; what changes (the note, the command, the tags in use) is in the user message. The model's answer is only ever a
 * proposal: the user chooses what goes into the note.
 */

export interface NoteAiPreset {
  id: string
  name: string
  instruction: string
}

/** The commands that come with the app (the names are shown through the translation, the instructions go to the model) */
export const DEFAULT_NOTE_AI_PRESETS: NoteAiPreset[] = [
  {
    id: 'spelling',
    name: 'Check spelling',
    instruction:
      'Fix spelling, punctuation and obvious grammar mistakes. Change nothing else: keep the wording and the style.',
  },
  {
    id: 'style',
    name: 'Improve the style',
    instruction:
      'Improve the style: make the text clear, natural and concise, and fix mistakes. Keep the meaning and the facts.',
  },
  {
    id: 'translate-en',
    name: 'Translate to English',
    instruction:
      'Translate the text into English. Keep the Markdown, the numbers, the names and the #tags as they are.',
  },
  {
    id: 'translate-ru',
    name: 'Translate to Russian',
    instruction:
      'Translate the text into Russian. Keep the Markdown, the numbers, the names and the #tags as they are.',
  },
  {
    id: 'shorten',
    name: 'Shorten',
    instruction: 'Make the text about half as long. Keep every important fact and figure, drop repetition and filler.',
  },
  {
    id: 'summary',
    name: 'Summarize',
    instruction: 'Write a short summary of the text: three to five lines, in the language of the text.',
  },
  {
    id: 'structure',
    name: 'Structure with headings and lists',
    instruction:
      'Structure the text with Markdown headings and lists where that helps. Do not change the wording or drop anything.',
  },
]

export const NOTE_AI_PRESETS_MAX = 20
export const NOTE_AI_NAME_MAX = 40
export const NOTE_AI_INSTRUCTION_MAX = 2000

/** The user's own commands from the settings: only valid ones, each id once */
export function cleanNoteAiPresets(raw: unknown): NoteAiPreset[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: NoteAiPreset[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const p = item as Record<string, unknown>
    if (typeof p.id !== 'string' || !p.id || seen.has(p.id)) continue
    if (typeof p.name !== 'string' || typeof p.instruction !== 'string') continue
    const name = p.name.trim().slice(0, NOTE_AI_NAME_MAX)
    const instruction = p.instruction.trim().slice(0, NOTE_AI_INSTRUCTION_MAX)
    if (!name || !instruction) continue
    seen.add(p.id)
    out.push({ id: p.id, name, instruction })
  }
  return out.slice(0, NOTE_AI_PRESETS_MAX)
}

export const NOTE_AI_SYSTEM = `You edit the user's notes. You get an instruction and a text. Do what the instruction says to the text and answer with the resulting text only: no introduction, no comments, no quotation marks around it, no code fence around it. Write Markdown. Keep the language of the text unless the instruction asks for another. Keep #tags, links, numbers and names as they are unless the instruction says otherwise.`

export const TAGS_SYSTEM = `You choose tags for the user's note. A tag is one lower-case word written as #word (letters, digits, "_" or "-"; at least two characters). You get the note and the tags the user already uses, with how many times each is used. Prefer the tags already used: take one of them whenever it fits. Add a new tag only when none of them fits, and then make it short and general, in the language the user's tags are in (or the note's, if there are none). Answer with 2 to 5 tags in one line separated by spaces, and nothing else.`

export interface NoteAiMessages {
  system: string
  user: string
}

/** The request for a command: `scope` says whether the text is the selection or the whole note */
export function buildNoteAiMessages(instruction: string, text: string, scope: 'selection' | 'note'): NoteAiMessages {
  return {
    system: NOTE_AI_SYSTEM,
    user: `Instruction: ${instruction.trim()}\n\nText (${scope === 'selection' ? 'a selected part of the note' : 'the whole note'}):\n<<<\n${text}\n>>>`,
  }
}

/** The model's answer as text to put in a note: without its thoughts and without a fence it put around everything */
export function cleanAiResult(output: string): string {
  const text = output.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim()
  const fenced = /^```(?:markdown|md|text)?\s*\n([\s\S]*?)\n```$/.exec(text)
  // a fence round the whole answer is the model's habit; one inside the text is the text's
  if (fenced && !fenced[1].includes('```')) return fenced[1].trim()
  return text
}

export const TAG_VOCABULARY_MAX = 40
export const TAG_SUGGESTIONS_MAX = 5
/** What of the note goes to the model for tags: the beginning is enough to say what it is about */
export const TAGS_TEXT_MAX = 6000

export interface TagCount {
  tag: string
  count: number
}

export function buildTagsMessages(text: string, vocabulary: TagCount[]): NoteAiMessages {
  const used = vocabulary
    .slice(0, TAG_VOCABULARY_MAX)
    .map((v) => `#${v.tag} (${v.count})`)
    .join(' ')
  return {
    system: TAGS_SYSTEM,
    user: `Tags the user already uses: ${used || 'none yet'}\n\nNote:\n<<<\n${text.slice(0, TAGS_TEXT_MAX)}\n>>>`,
  }
}

export interface TagSuggestion {
  tag: string
  /** the user already uses it somewhere */
  known: boolean
}

/**
 * The tags in the model's answer: each once, in the order given, not those the note has already, at most five. A word
 * that is not a valid tag (too short, starting with a digit) is left out.
 */
export function parseTagSuggestions(output: string, vocabulary: TagCount[], noteText: string): TagSuggestion[] {
  const known = new Set(vocabulary.map((v) => v.tag))
  const have = new Set(extractTags(noteText))
  const out: TagSuggestion[] = []
  for (const m of output.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').matchAll(/#?(\p{L}[\p{L}\p{N}_-]+)/gu)) {
    const tag = normalizeTag(m[1])
    if (have.has(tag) || out.some((o) => o.tag === tag)) continue
    out.push({ tag, known: known.has(tag) })
    if (out.length >= TAG_SUGGESTIONS_MAX) break
  }
  return out
}

/** A line that holds nothing but tags */
function isTagLine(line: string): boolean {
  const tokens = tokenizeName(line)
  return tokens.length > 0 && tokens.every((t) => t.type === 'tag' || (t.type === 'text' && t.value.trim() === ''))
}

/**
 * The note with `tags` at the end: on the last line when that line is only tags, else on a line of their own after a
 * blank one. Tags the note already has are not added again.
 */
export function appendTags(text: string, tags: string[]): string {
  const have = new Set(extractTags(text))
  const missing = [...new Set(tags.map(normalizeTag))].filter((t) => !have.has(t))
  if (missing.length === 0) return text
  const add = missing.map((t) => `#${t}`).join(' ')
  const trimmed = text.replace(/\s+$/, '')
  const lines = trimmed.split('\n')
  const last = lines[lines.length - 1]
  if (trimmed !== '' && isTagLine(last)) {
    lines[lines.length - 1] = `${last.trimEnd()} ${add}`
    return lines.join('\n')
  }
  return trimmed === '' ? add : `${trimmed}\n\n${add}`
}
