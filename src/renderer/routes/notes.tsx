import { ActionIcon, Flex, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { displayName } from '@shared/tags'
import { appendTags } from '@shared/note-ai'
import { hasAllTags } from '@shared/tags'
import { searchNotes } from '@shared/notes'
import { IconPlus, IconSearch, IconViewportNarrow, IconViewportWide } from '@tabler/icons-react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NoteEditor } from '@/components/notes/NoteEditor'
import { NoteCard } from '@/components/notes/NoteCard'
import Page from '@/components/layout/Page'
import { formatSelectionQuote } from '@/components/chat/SelectionReply'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { useNotes } from '@/hooks/useNotes'
import { useIsLargeScreen } from '@/hooks/useScreenChange'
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
  const [searching, setSearching] = useState(false)
  const isLargeScreen = useIsLargeScreen()
  const widthFull = useUIStore((s) => s.widthFull)
  const setWidthFull = useUIStore((s) => s.setWidthFull)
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

  // the controls of the title bar are those of a chat: search, and the width of the text; and a "+" for a new note
  const controls = (
    <Flex align="center" gap={4} className="controls">
      {searching && (
        <TextInput
          size="xs"
          w={220}
          autoFocus
          value={query}
          placeholder={t('Search notes') ?? ''}
          aria-label={t('Search notes') ?? 'Search notes'}
          onChange={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setQuery('')
              setSearching(false)
            }
          }}
        />
      )}
      <Tooltip label={t('Search')} withArrow>
        <ActionIcon
          variant="subtle"
          size={26}
          color="chatbox-tertiary"
          aria-label={t('Search notes') ?? 'Search notes'}
          aria-pressed={searching}
          onClick={() => {
            if (searching) setQuery('')
            setSearching(!searching)
          }}
        >
          <ScalableIcon icon={IconSearch} size={18} strokeWidth={1.5} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label={t('New note')} withArrow>
        <ActionIcon
          variant="subtle"
          size={26}
          color="chatbox-tertiary"
          aria-label={t('New note') ?? 'New note'}
          onClick={() => setEditing('new')}
        >
          <ScalableIcon icon={IconPlus} size={18} strokeWidth={1.5} />
        </ActionIcon>
      </Tooltip>
      {isLargeScreen && (
        <ActionIcon
          variant="subtle"
          size={26}
          color="chatbox-tertiary"
          aria-label={t('Text width') ?? 'Text width'}
          onClick={() => setWidthFull(!widthFull)}
        >
          <ScalableIcon icon={widthFull ? IconViewportNarrow : IconViewportWide} size={18} strokeWidth={1.5} />
        </ActionIcon>
      )}
    </Flex>
  )

  return (
    <Page title={t('Notes')} right={controls}>
      {/* no frames: the notes stand one under another as the messages of a chat do, as wide as the chat is */}
      <Stack className={widthFull ? 'w-full' : 'max-w-4xl mx-auto w-full'} px="md" py="xs" gap={0}>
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
              onDelete={() => void remove(note.id)}
            />
          ))
        )}
      </Stack>
    </Page>
  )
}
