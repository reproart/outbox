import { Button, Flex, Text } from '@mantine/core'
import type { TagSuggestion } from '@shared/note-ai'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * The tags the model suggests, as buttons to take or leave: the tags the user already uses first, then the new ones
 * (marked), all taken to begin with. "Add" puts the chosen ones at the end of the note.
 */
export function TagSuggestions(props: {
  suggestions: TagSuggestion[]
  onAdd: (tags: string[]) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const ordered = [...props.suggestions].sort((a, b) => Number(b.known) - Number(a.known))
  const [chosen, setChosen] = useState(() => new Set(ordered.map((s) => s.tag)))
  if (ordered.length === 0) {
    return (
      <Flex align="center" gap="xs" data-testid="tag-suggestions">
        <Text size="xs" c="chatbox-tertiary">
          {t('No new tags to suggest.')}
        </Text>
        <Button size="compact-xs" variant="subtle" onClick={props.onCancel}>
          {t('Close')}
        </Button>
      </Flex>
    )
  }
  const toggle = (tag: string) =>
    setChosen((prev) => {
      const next = new Set(prev)
      if (next.has(tag)) next.delete(tag)
      else next.add(tag)
      return next
    })
  return (
    <Flex align="center" gap={6} wrap="wrap" data-testid="tag-suggestions">
      {ordered.map((s) => (
        <button
          key={s.tag}
          type="button"
          aria-pressed={chosen.has(s.tag)}
          title={s.known ? (t('A tag you already use') ?? undefined) : (t('A new tag') ?? undefined)}
          onClick={() => toggle(s.tag)}
          className={`cursor-pointer rounded-full border border-solid px-2 py-0.5 text-xs ${
            chosen.has(s.tag)
              ? 'border-[var(--chatbox-tint-brand)] bg-[var(--mantine-primary-color-light)] text-[var(--chatbox-tint-brand)]'
              : 'border-chatbox-border-primary bg-transparent text-chatbox-tint-tertiary line-through'
          }`}
        >
          #{s.tag}
          {s.known ? '' : ' ✦'}
        </button>
      ))}
      <Button
        size="compact-xs"
        variant="light"
        disabled={chosen.size === 0}
        onClick={() => props.onAdd(ordered.map((s) => s.tag).filter((tag) => chosen.has(tag)))}
      >
        {t('Add to the note')}
      </Button>
      <Button size="compact-xs" variant="subtle" onClick={props.onCancel}>
        {t('cancel')}
      </Button>
    </Flex>
  )
}
