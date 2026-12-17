import { Stack, Text } from '@mantine/core'
import { appendTags } from '@shared/note-ai'
import type { FolderNote, FolderNoteList } from '@shared/notes-folder'
import { IconExternalLink, IconFolderSearch } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from '@tanstack/react-router'
import { formatSelectionQuote } from '@/components/chat/SelectionReply'
import Page from '@/components/layout/Page'
import { useNoteAi } from '@/packages/note-ai/useNoteAi'
import { copyToClipboard } from '@/packages/navigator'
import { notesFolder } from '@/packages/notes-folder'
import { useSettingsStore } from '@/stores/settingsStore'
import * as toastActions from '@/stores/toastActions'
import { useUIStore } from '@/stores/uiStore'
import { NoteCard, NoteAction } from './NoteCard'
import { NoteEditor } from './NoteEditor'
import { NotesControls, NotesTitle, useChosenTagList } from './NotesChrome'

const EMPTY: FolderNoteList = { notes: [], total: 0, truncated: false, tags: [] }

/**
 * The notes of the chosen folder (an iA Writer library, any folder of .md/.txt files): the list is made by the main
 * process, which reads the files; here only the first part of each note is held, and the rest is read when the note is
 * unfolded, copied, sent to a chat or edited. The same cards and editor as the app's own notes.
 */
export function FolderNotes() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const ai = useNoteAi()
  const folder = useSettingsStore((s) => s.notesFolder) ?? ''
  const tagFilter = useUIStore((s) => s.tagFilter)
  const setQuote = useUIStore((s) => s.setQuote)
  const widthFull = useUIStore((s) => s.widthFull)
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [debounced, setDebounced] = useState('')
  const [data, setData] = useState<FolderNoteList>(EMPTY)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** the whole text of the notes that were unfolded, by id */
  const [full, setFull] = useState<Record<string, { mtimeMs: number; text: string }>>({})
  /** the note the editor is open on: 'new', or a note read in full (with the time it had when it was read) */
  const [editing, setEditing] = useState<'new' | { id: string; text: string; mtimeMs: number } | null>(null)
  const requestRef = useRef(0)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 200)
    return () => clearTimeout(timer)
  }, [query])

  const refresh = useCallback(async () => {
    const mine = ++requestRef.current
    try {
      const list = await notesFolder.list(debounced, tagFilter)
      if (mine !== requestRef.current) return
      setData(list)
      setError(null)
    } catch (e) {
      if (mine === requestRef.current) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (mine === requestRef.current) setLoaded(true)
    }
  }, [debounced, tagFilter])

  // biome-ignore lint/correctness/useExhaustiveDependencies: the folder is a reason to read the list again
  useEffect(() => {
    void refresh()
  }, [refresh, folder])

  // the files change outside the app (iA Writer, a sync): the list is read again when the window comes back
  useEffect(() => {
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  const tagList = useChosenTagList(data.tags)

  const readFull = useCallback(
    async (note: FolderNote): Promise<string> => {
      if (!note.more) return note.preview
      // a note changed outside has another time: it is read again
      const hit = full[note.id]
      if (hit && hit.mtimeMs === note.mtimeMs) return hit.text
      const { text, mtimeMs } = await notesFolder.read(note.id)
      setFull((prev) => ({ ...prev, [note.id]: { mtimeMs, text } }))
      return text
    },
    [full]
  )

  const report = (e: unknown) => toastActions.add(e instanceof Error ? e.message : String(e), 4000)

  const openEditor = async (note: FolderNote) => {
    try {
      const { text, mtimeMs } = await notesFolder.read(note.id)
      setEditing({ id: note.id, text, mtimeMs })
    } catch (e) {
      report(e)
    }
  }

  const save = async (text: string) => {
    try {
      if (editing === 'new') {
        if (text.trim()) await notesFolder.create(text.replace(/\r\n?/g, '\n').trim())
      } else if (editing) {
        let res = await notesFolder.write(editing.id, text, editing.mtimeMs)
        if (!res.ok) {
          // the file was saved elsewhere meanwhile: the user decides
          if (
            !window.confirm(
              t('This note was changed outside Rebox while you edited it. Overwrite it with your text?') ?? ''
            )
          ) {
            return
          }
          res = await notesFolder.write(editing.id, text)
        }
      }
      setEditing(null)
      void refresh()
    } catch (e) {
      report(e)
    }
  }

  const addTags = async (note: FolderNote, tags: string[]) => {
    try {
      const { text, mtimeMs } = await notesFolder.read(note.id)
      const res = await notesFolder.write(note.id, appendTags(text, tags), mtimeMs)
      if (!res.ok) toastActions.add(t('This note was changed outside Rebox; try again.'), 4000)
      void refresh()
    } catch (e) {
      report(e)
    }
  }

  const title = <NotesTitle onNew={() => setEditing('new')} />
  const controls = (
    <NotesControls
      query={query}
      setQuery={setQuery}
      searching={searching}
      setSearching={setSearching}
      tagList={tagList}
    />
  )

  if (editing) {
    return (
      <Page title={t('Notes')}>
        <NoteEditor
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? '' : editing.text}
          ai={ai}
          title={
            <Text
              size="sm"
              c={editing === 'new' ? undefined : 'chatbox-tertiary'}
              fw={editing === 'new' ? 500 : undefined}
              truncate
            >
              {editing === 'new' ? t('New note') : editing.id}
            </Text>
          }
          onSave={(text) => void save(text)}
          onCancel={() => setEditing(null)}
        />
      </Page>
    )
  }

  return (
    <Page title={title} right={controls}>
      <Stack className={widthFull ? 'w-full' : 'max-w-4xl mx-auto w-full'} px="md" py="xs" gap={0}>
        {error ? (
          <Text c="red" size="sm" ta="center" py="xl" data-testid="folder-notes-error">
            {error}
          </Text>
        ) : !loaded ? null : data.total === 0 ? (
          <Text c="chatbox-tertiary" size="sm" ta="center" py="xl">
            {query.trim() || tagFilter.length > 0
              ? t('No note matches.')
              : t('No notes in this folder yet. Press "+" to write the first one.')}
          </Text>
        ) : (
          data.notes.map((note) => (
            <NoteCard
              key={note.id}
              note={{
                id: note.id,
                text: (full[note.id]?.mtimeMs === note.mtimeMs ? full[note.id].text : null) ?? note.preview,
                createdAt: note.mtimeMs,
              }}
              header={
                <Text size="xs" c="chatbox-tertiary" truncate title={note.id}>
                  {note.folder ? `${note.folder} / ` : ''}
                  <b>{note.name}</b>
                  {' · '}
                  {new Date(note.mtimeMs).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                </Text>
              }
              tags={note.tags}
              sourceExists={false}
              onOpenSource={() => undefined}
              hideSaveFile
              onExpand={() => void readFull(note).catch(report)}
              onStartChat={async () => {
                try {
                  setQuote(formatSelectionQuote(await readFull(note)))
                  void navigate({ to: '/' })
                } catch (e) {
                  report(e)
                }
              }}
              onCopy={async () => {
                try {
                  copyToClipboard(await readFull(note))
                  toastActions.add(t('copied to clipboard'), 2000)
                } catch (e) {
                  report(e)
                }
              }}
              onSaveFile={() => undefined}
              onEdit={() => void openEditor(note)}
              ai={
                ai.modelName
                  ? { ...ai, suggestTags: async (_text, signal) => ai.suggestTags(await readFull(note), signal) }
                  : undefined
              }
              onAddTags={(tags) => void addTags(note, tags)}
              onDelete={() => {
                void notesFolder
                  .remove(note.id)
                  .then(() => refresh())
                  .catch(report)
              }}
              extraActions={
                <>
                  <NoteAction
                    icon={IconExternalLink}
                    label={t('Open in the notes app')}
                    onClick={() => void notesFolder.open(note.id).catch(report)}
                  />
                  <NoteAction
                    icon={IconFolderSearch}
                    label={t('Show in the folder')}
                    onClick={() => void notesFolder.reveal(note.id).catch(report)}
                  />
                </>
              }
            />
          ))
        )}
        {data.total > data.notes.length && (
          <Text c="chatbox-tertiary" size="xs" ta="center" py="sm">
            {t('Showing the newest {{shown}} of {{total}} notes. Search or choose a tag to narrow the list.', {
              shown: data.notes.length,
              total: data.total,
            })}
          </Text>
        )}
        {data.truncated && (
          <Text c="chatbox-tertiary" size="xs" ta="center" py="sm">
            {t('The folder is large: only the first files were looked at.')}
          </Text>
        )}
      </Stack>
    </Page>
  )
}
