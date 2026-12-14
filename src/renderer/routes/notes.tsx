import { ActionIcon, Flex, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { displayName } from '@shared/tags'
import { appendTags } from '@shared/note-ai'
import { hasAllTags } from '@shared/tags'
import { searchNotes } from '@shared/notes'
import { IconPlus, IconSearch } from '@tabler/icons-react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NoteEditor } from '@/components/notes/NoteEditor'
import { NoteCard } from '@/components/notes/NoteCard'
import Page from '@/components/layout/Page'
import { formatSelectionQuote } from '@/components/chat/SelectionReply'
import { useNotes } from '@/hooks/useNotes'
import { useNoteAi } from '@/packages/note-ai/useNoteAi'
import { copyToClipboard } from '@/packages/navigator'
import platform from '@/platform'
import { useAllSessionMeta } from '@/stores/chatStore'
import * as toastActions from '@/stores/toastActions'
import { useUIStore } from '@/stores/uiStore'
import { answerFileName, embedLibraryPictures, markdownFileContent, type PictureData } from '@/utils/answer-file'

export const Route = createFileRoute('/notes')({
  component: NotesPage,
})

function NotesPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { notes, add, update, remove } = useNotes()
  const ai = useNoteAi()
  const tagFilter = useUIStore((s) => s.tagFilter)
  const setQuote = useUIStore((s) => s.setQuote)
  const [query, setQuery] = useState('')
  /** the note the editor is open on: 'new' for a note being written, a note's id, or none */
  const [editing, setEditing] = useState<'new' | string | null>(null)
  const chats = useAllSessionMeta(true)
  const chatIds = useMemo(() => new Set((chats ?? []).map((c) => c.id)), [chats])

  const shown = useMemo(
    () => searchNotes(notes, query).filter((n) => hasAllTags(n.text, tagFilter)),
    [notes, query, tagFilter]
  )

  const startChat = (text: string) => {
    // the same quote as "Reply" makes: the note goes into the input of a new chat, ready to be asked about
    setQuote(formatSelectionQuote(text))
    void navigate({ to: '/' })
  }
  const saveFile = async (text: string) => {
    // pictures of an offline library mean nothing outside the app: they go into the file as data
    const content =
      platform.type === 'desktop'
        ? await embedLibraryPictures(
            text,
            (src) => window.electronAPI.invoke('image:data', src) as Promise<PictureData>
          )
        : text
    await platform.exporter.exportTextFile(answerFileName(text), markdownFileContent(content))
  }

  const edited = editing && editing !== 'new' ? notes.find((n) => n.id === editing) : undefined
  if (editing && (editing === 'new' || edited)) {
    const date = edited
      ? new Date(edited.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
      : ''
    return (
      <Page title={t('Notes')}>
        <NoteEditor
          // a new editor for each note, so that nothing of the last one stays in it
          key={editing}
          initial={edited?.text ?? ''}
          ai={ai}
          title={
            edited ? (
              <Text size="sm" c="chatbox-tertiary" truncate>
                {date}
                {edited.source ? ` · ${displayName(edited.source.sessionName)}` : ''}
              </Text>
            ) : (
              <Text size="sm" fw={500}>
                {t('New note')}
              </Text>
            )
          }
          onSave={(text) => {
            if (edited) void update(edited.id, text)
            else void add(text)
            setEditing(null)
          }}
          onCancel={() => setEditing(null)}
        />
      </Page>
    )
  }

  return (
    <Page title={t('Notes')}>
      <Stack className="max-w-3xl mx-auto w-full" p="md" gap="sm">
        <Flex gap="xs" align="center">
          <TextInput
            flex={1}
            leftSection={<IconSearch size={16} />}
            placeholder={t('Search notes') ?? ''}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          <Tooltip label={t('New note')} withArrow openDelay={400}>
            <ActionIcon
              variant="light"
              size={36}
              aria-label={t('New note') ?? 'New note'}
              onClick={() => setEditing('new')}
            >
              <IconPlus size={18} />
            </ActionIcon>
          </Tooltip>
        </Flex>
        {notes.length === 0 ? (
          <Text c="chatbox-tertiary" size="sm" ta="center" py="xl">
            {t('No notes yet. Select a passage in an answer and press "Save to notes", or use the menu of a message.')}
          </Text>
        ) : shown.length === 0 ? (
          <Text c="chatbox-tertiary" size="sm" ta="center" py="xl">
            {t('No note matches.')}
          </Text>
        ) : (
          shown.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              sourceExists={!!note.source && chatIds.has(note.source.sessionId)}
              onOpenSource={() =>
                note.source &&
                void navigate({ to: '/session/$sessionId', params: { sessionId: note.source.sessionId } })
              }
              onStartChat={() => startChat(note.text)}
              onCopy={() => {
                copyToClipboard(note.text)
                toastActions.add(t('copied to clipboard'), 2000)
              }}
              onSaveFile={() => void saveFile(note.text)}
              onEdit={() => setEditing(note.id)}
              ai={ai}
              onAddTags={(tags) => void update(note.id, appendTags(note.text, tags))}
              showAll={query.trim() !== ''}
              onDelete={() => void remove(note.id)}
            />
          ))
        )}
        <Flex />
      </Stack>
    </Page>
  )
}
