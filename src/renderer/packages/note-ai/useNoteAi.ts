import {
  type NoteAiMessages,
  type NoteAiPreset,
  cleanNoteAiPresets,
  NOTE_AI_PRESETS_MAX,
  type TagSuggestion,
} from '@shared/note-ai'
import { useCallback, useMemo } from 'react'
import { v4 as uuidv4 } from 'uuid'
import { useSettingsStore } from '@/stores/settingsStore'
import { askNoteModel, noteAiModelName, suggestNoteTags } from './index'

/** What the editor and the note cards use of the model; the editor is given it, so that a test can give another */
export interface NoteAiApi {
  /** the model's name, or null when none is set */
  modelName: string | null
  ask: (messages: NoteAiMessages, onText: (text: string) => void, signal: AbortSignal) => Promise<string>
  suggestTags: (text: string, signal?: AbortSignal) => Promise<TagSuggestion[]>
  /** the user's own commands */
  presets: NoteAiPreset[]
  savePreset: (name: string, instruction: string) => void
  deletePreset: (id: string) => void
}

export function useNoteAi(): NoteAiApi {
  const stored = useSettingsStore((s) => s.noteAiPresets)
  const setSettings = useSettingsStore((s) => s.setSettings)
  const presets = useMemo(() => cleanNoteAiPresets(stored), [stored])
  const savePreset = useCallback(
    (name: string, instruction: string) => {
      const next = cleanNoteAiPresets([...presets, { id: uuidv4(), name, instruction }])
      if (next.length > presets.length) setSettings({ noteAiPresets: next.slice(0, NOTE_AI_PRESETS_MAX) })
    },
    [presets, setSettings]
  )
  const deletePreset = useCallback(
    (id: string) => setSettings({ noteAiPresets: presets.filter((p) => p.id !== id) }),
    [presets, setSettings]
  )
  return {
    modelName: noteAiModelName(),
    ask: (messages, onText, signal) => askNoteModel(messages, { onText, signal }),
    suggestTags: suggestNoteTags,
    presets,
    savePreset,
    deletePreset,
  }
}
