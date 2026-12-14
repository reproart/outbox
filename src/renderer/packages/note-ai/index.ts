import {
  type NoteAiMessages,
  type TagCount,
  type TagSuggestion,
  buildTagsMessages,
  cleanAiResult,
  parseTagSuggestions,
} from '@shared/note-ai'
import { tagCounts } from '@shared/tags'
import type { ModelMessage } from 'ai'
import { createModel } from '@/adapters'
import { getNotes } from '@/hooks/useNotes'
import { listSessionsMeta } from '@/stores/chatStore'
import { lastUsedModelStore } from '@/stores/lastUsedModelStore'
import { settingsStore } from '@/stores/settingsStore'

/**
 * The model for the note editor's commands and tag suggestions: the default chat model (the one a new chat gets). The
 * text goes to its provider like a message does, which is why the editor shows its name.
 */
export function noteAiModelSettings() {
  const global = settingsStore.getState().getSettings()
  const chosen = global.defaultChatModel
    ? { provider: global.defaultChatModel.provider, modelId: global.defaultChatModel.model }
    : lastUsedModelStore.getState().chat
  return { settings: { ...global, ...(chosen ?? {}) }, modelId: chosen?.modelId ?? null }
}

export function noteAiModelName(): string | null {
  return noteAiModelSettings().modelId
}

/** Asks the model; `onText` gets the answer as it is written; the cleaned answer is returned */
export async function askNoteModel(
  messages: NoteAiMessages,
  options: { onText?: (text: string) => void; signal?: AbortSignal } = {}
): Promise<string> {
  const { settings, modelId } = noteAiModelSettings()
  if (!modelId) throw new Error('No chat model is set. Choose one in Settings → Default Models.')
  const model = await createModel(settings as never)
  const prompt: ModelMessage[] = model.isSupportSystemMessage()
    ? [
        { role: 'system', content: messages.system },
        { role: 'user', content: messages.user },
      ]
    : [{ role: 'user', content: `${messages.system}\n\n${messages.user}` }]
  const result = await model.chat(prompt, {
    signal: options.signal,
    onResultChange: (data) => {
      if (!data.contentParts || !options.onText) return
      options.onText(
        cleanAiResult(
          data.contentParts
            .filter((c) => c.type === 'text')
            .map((c) => c.text)
            .join('')
        )
      )
    },
  })
  return cleanAiResult(
    (result.contentParts ?? [])
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .join('')
  )
}

/** Every tag in use in the notes and the chat names, the most used first */
export async function tagVocabulary(): Promise<TagCount[]> {
  const [notes, chats] = await Promise.all([getNotes(), listSessionsMeta()])
  return tagCounts([...notes.map((n) => n.text), ...chats.map((c) => c.name)])
}

/** Tags for a note, chosen from those in use where they fit */
export async function suggestNoteTags(text: string, signal?: AbortSignal): Promise<TagSuggestion[]> {
  const vocabulary = await tagVocabulary()
  const answer = await askNoteModel(buildTagsMessages(text, vocabulary), { signal })
  return parseTagSuggestions(answer, vocabulary, text)
}
