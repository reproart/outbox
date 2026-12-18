import { buildNoteAiMessages, cleanAiResult, type NoteAiMessages } from '@shared/note-ai'
import {
  autoformatInstruction,
  checkFormatted,
  type FormatWarning,
  markersIn,
  protectCode,
  restoreCode,
  splitForFormat,
} from '@shared/note-autoformat'

export type AskModel = (
  messages: NoteAiMessages,
  onText: (text: string) => void,
  signal: AbortSignal
) => Promise<string>

export interface FormatOutcome {
  /** the formatted text (the text itself when the model changed nothing, or no part could be used) */
  result: string
  warnings: FormatWarning[]
}

const leading = (s: string) => /^\s*/.exec(s)?.[0] ?? ''
const trailing = (s: string) => /\s*$/.exec(s)?.[0] ?? ''

/**
 * The text formatted by the model, part by part (see shared/note-autoformat.ts). A part the model did not return whole
 * (a block of code missing) or returned empty stays as it was, and is named in the warnings. `onProgress` is told which
 * part is being done; the signal stops it.
 */
export async function autoformatText(
  text: string,
  ask: AskModel,
  options: { signal: AbortSignal; scope?: 'selection' | 'note'; onProgress?: (part: number, parts: number) => void }
): Promise<FormatOutcome> {
  const { text: shielded, blocks } = protectCode(text)
  const parts = splitForFormat(shielded)
  const out: string[] = []
  const kept: number[] = []
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    options.onProgress?.(i + 1, parts.length)
    if (part.trim() === '') {
      out.push(part)
      continue
    }
    if (options.signal.aborted) throw new DOMException('Aborted', 'AbortError')
    const answer = cleanAiResult(
      await ask(
        buildNoteAiMessages(autoformatInstruction(i + 1, parts.length), part, options.scope ?? 'note'),
        () => undefined,
        options.signal
      )
    )
    // the markers of the part must all come back, once each; an empty answer is no answer
    if (!answer.trim() || restoreCode(answer, blocks, markersIn(part)) === null) {
      out.push(part)
      kept.push(i + 1)
      continue
    }
    out.push(`${leading(part)}${answer.trim()}${trailing(part)}`)
  }
  const joined = restoreCode(out.join(''), blocks) ?? text
  const warnings = checkFormatted(text, joined)
  if (kept.length) warnings.push({ kind: 'kept', parts: kept })
  return { result: joined, warnings }
}
