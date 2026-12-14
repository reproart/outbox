import { Button, Flex, Text, TextInput } from '@mantine/core'
import { buildNoteAiMessages, DEFAULT_NOTE_AI_PRESETS, type TagSuggestion } from '@shared/note-ai'
import { IconPlayerStop, IconTags, IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import type { NoteAiApi } from '@/packages/note-ai/useNoteAi'
import { TagSuggestions } from './TagSuggestions'

/** What the commands work on: the selection, or the whole note when nothing is selected */
export interface NoteAiSource {
  text: string
  /** the part of the note the text is: the result replaces it, or goes after it */
  start: number
  end: number
  scope: 'selection' | 'note'
}

/**
 * The editor's panel for the model: commands to run on the selection or the note (ready ones and the user's own, and a
 * line to write one), tags for the note. What the model writes is a proposal: replace, insert below, or throw it away.
 */
export function NoteAiPanel(props: {
  ai: NoteAiApi
  /** the note's text and the selection, read when a command is started */
  getSource: () => NoteAiSource
  /** false when the text is no longer where it was (it was edited while the model wrote) */
  onReplace: (source: NoteAiSource, result: string) => boolean
  onInsertBelow: (source: NoteAiSource, result: string) => boolean
  onAddTags: (tags: string[]) => void
  /** the whole text of the note, for the tags */
  getNoteText: () => string
}) {
  const { ai } = props
  const { t } = useTranslation()
  const [command, setCommand] = useState('')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [source, setSource] = useState<NoteAiSource | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [naming, setNaming] = useState(false)
  const [presetName, setPresetName] = useState('')
  const [tags, setTags] = useState<TagSuggestion[] | null>(null)
  const [tagging, setTagging] = useState(false)
  const controller = useRef<AbortController | null>(null)

  // leaving the editor stops what the model is writing
  useEffect(() => () => controller.current?.abort(), [])

  const start = async (instruction: string) => {
    if (running || tagging || !instruction.trim()) return
    const src = props.getSource()
    if (!src.text.trim()) {
      setError(t('There is no text to work on.'))
      return
    }
    controller.current = new AbortController()
    setRunning(true)
    setError(null)
    setNotice(null)
    setTags(null)
    setResult('')
    setSource(src)
    try {
      const answer = await ai.ask(
        buildNoteAiMessages(instruction, src.text, src.scope),
        (text) => setResult(text),
        controller.current.signal
      )
      setResult(answer)
    } catch (e) {
      if (controller.current?.signal.aborted) return
      setResult(null)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setRunning(false)
    }
  }

  const stop = () => {
    controller.current?.abort()
    setRunning(false)
  }

  const findTags = async () => {
    if (running || tagging) return
    const text = props.getNoteText()
    if (!text.trim()) {
      setError(t('There is no text to work on.'))
      return
    }
    controller.current = new AbortController()
    setTagging(true)
    setError(null)
    setNotice(null)
    setResult(null)
    try {
      setTags(await ai.suggestTags(text, controller.current.signal))
    } catch (e) {
      if (controller.current?.signal.aborted) return
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTagging(false)
    }
  }

  const apply = (how: 'replace' | 'below') => {
    if (!source || result === null) return
    const done = how === 'replace' ? props.onReplace(source, result) : props.onInsertBelow(source, result)
    if (done) {
      setNotice(t('Done. Ctrl/⌘Z takes it back.'))
      setResult(null)
    } else {
      setError(t('The text has changed since the command was run. Run it again.'))
    }
  }

  const saveCommand = () => {
    const name = presetName.trim()
    if (!name || !command.trim()) return
    ai.savePreset(name, command)
    setNaming(false)
    setPresetName('')
  }

  const busy = running || tagging

  return (
    <div
      className="flex-none border-0 border-b border-solid border-chatbox-border-primary px-4 py-2"
      data-testid="note-ai"
    >
      <Text size="xs" c="chatbox-tertiary" mb={6}>
        {ai.modelName
          ? t(
              'The text goes to the model "{{model}}", as a message does. A command works on the selection, or on the whole note.',
              {
                model: ai.modelName,
              }
            )
          : t('No chat model is set. Choose one in Settings → Default Models.')}
      </Text>

      <Flex gap={6} wrap="wrap" align="center">
        {DEFAULT_NOTE_AI_PRESETS.map((p) => (
          <Button
            key={p.id}
            size="compact-xs"
            variant="light"
            color="gray"
            disabled={busy || !ai.modelName}
            onClick={() => void start(p.instruction)}
          >
            {t(p.name)}
          </Button>
        ))}
        {ai.presets.map((p) => (
          <Flex key={p.id} gap={0} align="center">
            <Button
              size="compact-xs"
              variant="light"
              disabled={busy || !ai.modelName}
              title={p.instruction}
              onClick={() => void start(p.instruction)}
            >
              {p.name}
            </Button>
            <button
              type="button"
              aria-label={t('Delete the command') ?? 'Delete the command'}
              className="ml-0.5 cursor-pointer border-0 bg-transparent p-0.5 text-chatbox-tint-tertiary"
              onClick={() => ai.deletePreset(p.id)}
            >
              <ScalableIcon icon={IconX} size={12} />
            </button>
          </Flex>
        ))}
        <Button
          size="compact-xs"
          variant="light"
          color="grape"
          leftSection={<ScalableIcon icon={IconTags} size={14} />}
          disabled={busy || !ai.modelName}
          onClick={() => void findTags()}
        >
          {tagging ? t('Looking for tags…') : t('Suggest tags')}
        </Button>
      </Flex>

      <Flex gap={6} mt={8} align="center">
        <TextInput
          flex={1}
          size="xs"
          value={command}
          onChange={(e) => setCommand(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void start(command)
            }
          }}
          placeholder={t('Or tell the model what to do with the text…') ?? ''}
          aria-label={t('Command for the model') ?? 'Command for the model'}
        />
        <Button
          size="compact-sm"
          disabled={busy || !command.trim() || !ai.modelName}
          onClick={() => void start(command)}
        >
          {t('Run')}
        </Button>
        {command.trim() && !naming && (
          <Button size="compact-sm" variant="subtle" onClick={() => setNaming(true)}>
            {t('Save as a command')}
          </Button>
        )}
      </Flex>
      {naming && (
        <Flex gap={6} mt={6} align="center">
          <TextInput
            size="xs"
            autoFocus
            value={presetName}
            onChange={(e) => setPresetName(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && saveCommand()}
            placeholder={t('Name of the command') ?? ''}
            aria-label={t('Name of the command') ?? 'Name of the command'}
          />
          <Button size="compact-xs" variant="light" disabled={!presetName.trim()} onClick={saveCommand}>
            {t('Save')}
          </Button>
          <Button size="compact-xs" variant="subtle" onClick={() => setNaming(false)}>
            {t('cancel')}
          </Button>
        </Flex>
      )}

      {error && (
        <Text size="xs" c="red" mt={8} data-testid="note-ai-error">
          {error}
        </Text>
      )}
      {notice && (
        <Text size="xs" c="chatbox-tertiary" mt={8}>
          {notice}
        </Text>
      )}
      {tags && (
        <div className="mt-2">
          <TagSuggestions
            suggestions={tags}
            onAdd={(chosen) => {
              props.onAddTags(chosen)
              setTags(null)
              setNotice(t('Done. Ctrl/⌘Z takes it back.'))
            }}
            onCancel={() => setTags(null)}
          />
        </div>
      )}
      {result !== null && (
        <div className="mt-2" data-testid="note-ai-result">
          <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md border border-solid border-chatbox-border-primary p-2 text-sm">
            {result || (running ? '…' : '')}
          </div>
          <Flex gap={6} mt={6} wrap="wrap">
            {running ? (
              <Button
                size="compact-xs"
                variant="light"
                color="red"
                leftSection={<ScalableIcon icon={IconPlayerStop} size={14} />}
                onClick={stop}
              >
                {t('Stop')}
              </Button>
            ) : (
              <>
                <Button size="compact-xs" variant="light" disabled={!result} onClick={() => apply('replace')}>
                  {source?.scope === 'selection' ? t('Replace the selection') : t('Replace the note')}
                </Button>
                <Button size="compact-xs" variant="light" disabled={!result} onClick={() => apply('below')}>
                  {t('Insert below')}
                </Button>
                <Button size="compact-xs" variant="subtle" onClick={() => setResult(null)}>
                  {t('Discard')}
                </Button>
              </>
            )}
          </Flex>
        </div>
      )}
    </div>
  )
}
