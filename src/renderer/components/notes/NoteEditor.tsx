import { ActionIcon, Button, Flex, Text, Tooltip } from '@mantine/core'
import { appendTags } from '@shared/note-ai'
import {
  type EditState,
  insertCodeBlock,
  insertLink,
  insertTable,
  setHeading,
  toggleLinePrefix,
  wordCount,
  wrapSelection,
} from '@shared/markdown-edit'
import {
  IconBold,
  IconCode,
  IconDeviceFloppy,
  IconH1,
  IconH2,
  IconH3,
  IconH4,
  IconItalic,
  IconLayoutColumns,
  IconLink,
  IconList,
  IconListNumbers,
  IconQuote,
  IconSourceCode,
  IconSparkles,
  IconStrikethrough,
  IconTable,
} from '@tabler/icons-react'
import { type ReactNode, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { useIsSmallScreen } from '@/hooks/useScreenChange'
import type { NoteAiApi } from '@/packages/note-ai/useNoteAi'
import { NoteAiPanel, type NoteAiSource } from './NoteAiPanel'
import { NoteText } from './NoteText'

/**
 * Puts `next` into the text field the way typing would, so that Cmd+Z undoes it; where the browser does not allow
 * that, the text is set directly. The selection is put back afterwards.
 */
export function applyEdit(
  el: HTMLTextAreaElement,
  next: EditState,
  setDraft: (text: string) => void,
  exec: (command: string, value?: string) => boolean = (c, v) => document.execCommand?.(c, false, v) ?? false
) {
  const old = el.value
  let from = 0
  while (from < old.length && from < next.text.length && old[from] === next.text[from]) from++
  let oldEnd = old.length
  let newEnd = next.text.length
  while (oldEnd > from && newEnd > from && old[oldEnd - 1] === next.text[newEnd - 1]) {
    oldEnd--
    newEnd--
  }
  el.focus()
  el.setSelectionRange(from, oldEnd)
  const inserted = next.text.slice(from, newEnd)
  let done = false
  try {
    done = inserted === '' ? (oldEnd > from ? exec('delete') : true) : exec('insertText', inserted)
  } catch {
    done = false
  }
  if (!done || el.value !== next.text) setDraft(next.text)
  const place = () => el.setSelectionRange(next.start, next.end)
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(place)
  else place()
}

function ToolButton(props: { icon: typeof IconBold; label: string; hint?: string; onClick: () => void }) {
  return (
    <Tooltip label={props.hint ? `${props.label} (${props.hint})` : props.label} withArrow openDelay={400}>
      <ActionIcon variant="subtle" color="chatbox-tertiary" size="md" aria-label={props.label} onClick={props.onClick}>
        <ScalableIcon icon={props.icon} size={16} />
      </ActionIcon>
    </Tooltip>
  )
}

const Sep = () => <span className="mx-1 h-4 w-px bg-chatbox-border-primary" aria-hidden />

/**
 * The editor of a note, over the whole right pane: a toolbar of Markdown edits, the text, an optional preview beside it,
 * the number of words. Ctrl/Cmd+S saves, Escape leaves (asking first when there is something to lose).
 */
export function NoteEditor(props: {
  /** the text the editor opens with ('' for a new note) */
  initial: string
  /** what the note is: its date and the chat it came from, or "New note" */
  title: ReactNode
  /** next to the buttons: what else the editor offers */
  extra?: ReactNode
  /** the model's commands and tags; without it the editor has no AI button */
  ai?: NoteAiApi
  onSave: (text: string) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const isSmallScreen = useIsSmallScreen()
  const [draft, setDraft] = useState(props.initial)
  const [preview, setPreview] = useState(!isSmallScreen)
  const [confirming, setConfirming] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const dirty = draft !== props.initial
  const canSave = draft.trim() !== '' && dirty

  const run = (edit: (s: EditState) => EditState) => {
    const el = ref.current
    if (!el) return
    applyEdit(el, edit({ text: el.value, start: el.selectionStart, end: el.selectionEnd }), setDraft)
  }
  const bold = () => run((s) => wrapSelection(s, '**', t('bold') ?? 'bold'))
  const italic = () => run((s) => wrapSelection(s, '*', t('italic') ?? 'italic'))
  const link = () => run(insertLink)
  const leave = () => (dirty ? setConfirming(true) : props.onCancel())
  const save = () => {
    if (canSave) props.onSave(draft)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.metaKey || e.ctrlKey
    if (e.key === 'Escape') {
      e.preventDefault()
      leave()
    } else if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault()
      save()
    } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'b') {
      e.preventDefault()
      bold()
    } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'i') {
      e.preventDefault()
      italic()
    } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      link()
    }
  }

  const getSource = (): NoteAiSource => {
    const el = ref.current
    const value = el?.value ?? draft
    const start = el?.selectionStart ?? 0
    const end = el?.selectionEnd ?? 0
    return start !== end
      ? { text: value.slice(start, end), start, end, scope: 'selection' }
      : { text: value, start: 0, end: value.length, scope: 'note' }
  }
  /** the text the command was run on is still where it was */
  const stillThere = (source: NoteAiSource) =>
    !!ref.current && ref.current.value.slice(source.start, source.end) === source.text
  const replaceWith = (source: NoteAiSource, result: string) => {
    const el = ref.current
    if (!el || !stillThere(source)) return false
    const v = el.value
    applyEdit(
      el,
      {
        text: v.slice(0, source.start) + result + v.slice(source.end),
        start: source.start,
        end: source.start + result.length,
      },
      setDraft
    )
    return true
  }
  const insertBelow = (source: NoteAiSource, result: string) => {
    const el = ref.current
    if (!el || !stillThere(source)) return false
    const v = el.value
    const at = source.end
    const added = `\n\n${result}`
    applyEdit(el, { text: v.slice(0, at) + added + v.slice(at), start: at + 2, end: at + added.length }, setDraft)
    return true
  }
  const addTags = (tags: string[]) => {
    const el = ref.current
    if (!el) return
    const next = appendTags(el.value, tags)
    applyEdit(el, { text: next, start: next.length, end: next.length }, setDraft)
  }

  const words = wordCount(draft)

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="note-editor">
      <Flex align="center" gap="xs" px="md" py={8} className="flex-none">
        <div className="min-w-0 flex-1">{props.title}</div>
        {props.extra}
        {props.ai && (
          <Tooltip label={t('Commands for the model')} withArrow openDelay={400}>
            <ActionIcon
              variant={aiOpen ? 'light' : 'subtle'}
              color={aiOpen ? undefined : 'chatbox-tertiary'}
              size="md"
              aria-label={t('Commands for the model') ?? 'Commands for the model'}
              aria-pressed={aiOpen}
              onClick={() => setAiOpen((o) => !o)}
            >
              <ScalableIcon icon={IconSparkles} size={16} />
            </ActionIcon>
          </Tooltip>
        )}
        <Tooltip label={t('Preview')} withArrow openDelay={400}>
          <ActionIcon
            variant={preview ? 'light' : 'subtle'}
            color={preview ? undefined : 'chatbox-tertiary'}
            size="md"
            aria-label={t('Preview') ?? 'Preview'}
            aria-pressed={preview}
            onClick={() => setPreview((p) => !p)}
          >
            <ScalableIcon icon={IconLayoutColumns} size={16} />
          </ActionIcon>
        </Tooltip>
        <Button
          size="compact-sm"
          variant="light"
          leftSection={<ScalableIcon icon={IconDeviceFloppy} size={14} />}
          disabled={!canSave}
          onClick={save}
        >
          {t('Save')}
        </Button>
        <Button size="compact-sm" variant="subtle" onClick={leave}>
          {t('cancel')}
        </Button>
      </Flex>

      {confirming && (
        <Flex align="center" gap="xs" px="md" pb={6} className="flex-none">
          <Text size="sm" c="red">
            {t('Discard the changes?')}
          </Text>
          <Button size="compact-xs" color="red" variant="light" onClick={props.onCancel}>
            {t('Discard')}
          </Button>
          <Button size="compact-xs" variant="subtle" onClick={() => setConfirming(false)}>
            {t('Keep editing')}
          </Button>
        </Flex>
      )}

      <Flex
        align="center"
        gap={2}
        px="md"
        py={4}
        wrap="wrap"
        className="flex-none border-0 border-y border-solid border-chatbox-border-primary"
        role="toolbar"
        aria-label={t('Markdown tools') ?? 'Markdown tools'}
      >
        <ToolButton icon={IconH1} label={t('Heading 1')} onClick={() => run((s) => setHeading(s, 1))} />
        <ToolButton icon={IconH2} label={t('Heading 2')} onClick={() => run((s) => setHeading(s, 2))} />
        <ToolButton icon={IconH3} label={t('Heading 3')} onClick={() => run((s) => setHeading(s, 3))} />
        <ToolButton icon={IconH4} label={t('Heading 4')} onClick={() => run((s) => setHeading(s, 4))} />
        <ToolButton icon={IconList} label={t('List')} onClick={() => run((s) => toggleLinePrefix(s, '- '))} />
        <ToolButton
          icon={IconListNumbers}
          label={t('Numbered list')}
          onClick={() => run((s) => toggleLinePrefix(s, '1. '))}
        />
        <ToolButton icon={IconQuote} label={t('Quote')} onClick={() => run((s) => toggleLinePrefix(s, '> '))} />
        <Sep />
        <ToolButton icon={IconBold} label={t('Bold')} hint="Ctrl/⌘B" onClick={bold} />
        <ToolButton icon={IconItalic} label={t('Italic')} hint="Ctrl/⌘I" onClick={italic} />
        <ToolButton
          icon={IconStrikethrough}
          label={t('Strikethrough')}
          onClick={() => run((s) => wrapSelection(s, '~~', t('text') ?? 'text'))}
        />
        <ToolButton
          icon={IconCode}
          label={t('Code')}
          onClick={() => run((s) => wrapSelection(s, '`', t('code') ?? 'code'))}
        />
        <Sep />
        <ToolButton icon={IconLink} label={t('Link')} hint="Ctrl/⌘K" onClick={link} />
        <ToolButton icon={IconTable} label={t('Table')} onClick={() => run(insertTable)} />
        <ToolButton icon={IconSourceCode} label={t('Block of code')} onClick={() => run(insertCodeBlock)} />
        <div className="flex-1" />
        <Text size="xs" c="chatbox-tertiary" mr={4} data-testid="note-words">
          {t('{{count}} words', { count: words })}
        </Text>
      </Flex>

      {props.ai && aiOpen && (
        <div className="max-h-[50%] flex-none overflow-y-auto">
          <NoteAiPanel
            ai={props.ai}
            getSource={getSource}
            onReplace={replaceWith}
            onInsertBelow={insertBelow}
            onAddTags={addTags}
            getNoteText={() => ref.current?.value ?? draft}
          />
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <textarea
          ref={ref}
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.currentTarget.value)}
          onKeyDown={onKeyDown}
          placeholder={t('Write a note. Markdown and #tags work here.') ?? ''}
          aria-label={t('Note') ?? 'Note'}
          spellCheck
          className="h-full min-w-0 flex-1 resize-none border-0 bg-transparent p-4 text-[15px] leading-relaxed outline-none"
          style={{ color: 'inherit', fontFamily: 'inherit' }}
        />
        {preview && (
          <div
            className="min-w-0 flex-1 overflow-y-auto border-0 border-l border-solid border-chatbox-border-primary p-4"
            data-testid="note-preview"
          >
            <NoteText id="preview" text={draft} />
          </div>
        )}
      </div>
    </div>
  )
}
