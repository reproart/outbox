import type { NoteSource } from '@shared/notes'
import type { FolderNoteList, FolderNoteWrite, NotesFolderStatus } from '@shared/notes-folder'
import platform from '@/platform'
import { settingsStore } from '@/stores/settingsStore'
import { uiStore } from '@/stores/uiStore'
import { saveNote } from '@/hooks/useNotes'

const call = <T>(channel: string, ...args: unknown[]) => window.electronAPI.invoke(channel, ...args) as Promise<T>

/** The notes in a chosen folder (desktop only; see main/notes-folder.ts) */
export const notesFolder = {
  choose: () => call<{ canceled: true } | { canceled: false; path: string }>('notes-folder:choose'),
  status: () => call<NotesFolderStatus>('notes-folder:status'),
  list: (query: string, tags: string[]) => call<FolderNoteList>('notes-folder:list', query, tags),
  read: (id: string) => call<{ text: string; mtimeMs: number }>('notes-folder:read', id),
  write: (id: string, text: string, expectedMtimeMs?: number) =>
    call<FolderNoteWrite>('notes-folder:write', id, text, expectedMtimeMs),
  create: (text: string, folder = '') => call<string>('notes-folder:create', text, folder),
  remove: (id: string) => call<void>('notes-folder:remove', id),
  open: (id: string) => call<void>('notes-folder:open', id),
  reveal: (id: string) => call<void>('notes-folder:reveal', id),
}

/** The folder is chosen and the page shows it (the notes page's switch is on the folder) */
export function folderIsActive(): boolean {
  return (
    platform.type === 'desktop' &&
    !!settingsStore.getState().notesFolder?.trim() &&
    uiStore.getState().notesSource === 'folder'
  )
}

/**
 * "Save to notes" from a chat: the text goes where the notes page was last looking, the app's own notes unless
 * the folder is open there. Returns whether something was saved.
 */
export async function saveNoteToCurrentSource(text: string, source?: NoteSource): Promise<boolean> {
  if (folderIsActive() && text.trim()) {
    await notesFolder.create(text.replace(/\r\n?/g, '\n').trim())
    return true
  }
  return !!(await saveNote(text, source))
}
