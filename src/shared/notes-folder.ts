/**
 * Notes kept as plain text files in a folder the user chose (an iA Writer library, an Obsidian vault, any folder),
 * next to the app's own notes. The files stay where they are and stay the user's: Rebox lists, shows, edits and
 * creates `.md` / `.txt` files in it and nothing else.
 */

export const NOTES_FOLDER_EXTENSIONS = ['.md', '.markdown', '.mdx', '.txt', '.text']
/** A new note is written as Markdown */
export const NOTES_FOLDER_NEW_EXTENSION = '.md'
/** How much of a note the list carries; the rest is read when the note is unfolded, copied or edited */
export const NOTES_FOLDER_PREVIEW_CHARS = 3000
export const NOTES_FOLDER_LIST_LIMIT = 500

export interface FolderNote {
  /** path inside the folder, with `/`: the same on every system, and all that the renderer ever names a file by */
  id: string
  /** file name without its extension (the title of the note) */
  name: string
  /** sub-folder inside the notes folder, '' for the folder itself */
  folder: string
  mtimeMs: number
  size: number
  /** the start of the text (all of it for a short note) */
  preview: string
  /** the preview is not the whole text */
  more: boolean
  tags: string[]
}

export interface FolderNoteList {
  notes: FolderNote[]
  /** how many notes match (the list is cut at NOTES_FOLDER_LIST_LIMIT) */
  total: number
  /** the folder has more files than were looked at */
  truncated: boolean
  /** every tag in the folder with how many notes carry it */
  tags: { tag: string; count: number }[]
}

export type FolderNoteWrite = { ok: true; mtimeMs: number } | { ok: false; conflict: true; mtimeMs: number }

export type NotesFolderStatus = { configured: false } | { configured: true; folder: string; exists: boolean }

/** One note found by meaning and words (see main/notes-semantic.ts) */
export interface FolderNoteFound {
  note: FolderNote
  /** the heading path of the part that matched */
  section: string
  /** the start of that part */
  snippet: string
  relevance: number | null
  matchedBy: 'meaning' | 'words'
}

export interface FolderNoteSearch {
  results: FolderNoteFound[]
  /** 'words' when the embedding model is not installed: only words were compared */
  mode: 'meaning' | 'words'
}
