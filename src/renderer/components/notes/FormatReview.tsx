import { Button, Flex, Loader, Text } from '@mantine/core'
import type { FormatWarning } from '@shared/note-autoformat'
import { diffWordsWithSpace } from 'diff'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NoteText } from './NoteText'

/** A text this long is not compared word by word (the page would stall) */
const DIFF_MAX_CHARS = 60_000

/** What the model changed, as the text with the removed words struck out and the added ones marked */
function ChangedText(props: { before: string; after: string }) {
  const parts = useMemo(
    () =>
      props.before.length + props.after.length > DIFF_MAX_CHARS ? null : diffWordsWithSpace(props.before, props.after),
    [props.before, props.after]
  )
  if (!parts)
    return (
      <pre className="m-0 whitespace-pre-wrap break-words text-[15px]" style={{ fontFamily: 'inherit' }}>
        {props.after}
      </pre>
    )
  return (
    <pre
      className="m-0 whitespace-pre-wrap break-words text-[15px] leading-relaxed"
      style={{ fontFamily: 'inherit' }}
      data-testid="format-diff"
    >
      {parts.map((p, i) => {
        // a change that is only white space (a new blank line) is shown with a mark, or it could not be seen
        const blank = p.value.trim() === ''
        if (p.added) {
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts come in a fixed order
            <ins
              key={i}
              style={{
                background: 'color-mix(in srgb, var(--chatbox-tint-success) 22%, transparent)',
                textDecoration: 'none',
              }}
            >
              {blank && p.value.includes('\n') ? `↵${p.value}` : p.value}
            </ins>
          )
        }
        if (p.removed) {
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts come in a fixed order
            <del key={i} style={{ background: 'color-mix(in srgb, var(--chatbox-tint-error) 22%, transparent)' }}>
              {blank ? '·' : p.value}
            </del>
          )
        }
        // biome-ignore lint/suspicious/noArrayIndexKey: the parts come in a fixed order
        return <span key={i}>{p.value}</span>
      })}
    </pre>
  )
}

/** The right pane while the model's formatting waits for a yes: the changes, or the result as it will be drawn */
export function FormatReview(props: { before: string; after: string }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'changes' | 'result'>('changes')
  return (
    <div
      className="flex min-w-0 flex-1 flex-col overflow-hidden border-0 border-l border-solid border-chatbox-border-primary"
      data-testid="format-review"
    >
      <Flex gap={4} px="md" py={6} className="flex-none">
        {(['changes', 'result'] as const).map((id) => (
          <Button
            key={id}
            size="compact-xs"
            variant={tab === id ? 'light' : 'subtle'}
            color={tab === id ? undefined : 'gray'}
            onClick={() => setTab(id)}
          >
            {id === 'changes' ? t('Changes') : t('Result')}
          </Button>
        ))}
      </Flex>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {tab === 'changes' ? (
          <ChangedText before={props.before} after={props.after} />
        ) : (
          <NoteText id="format-result" text={props.after} />
        )}
      </div>
    </div>
  )
}

function warningText(w: FormatWarning, t: (key: string, options?: Record<string, unknown>) => string): string {
  switch (w.kind) {
    case 'tags':
      return t('Tags missing in the result: {{items}}', { items: w.items.join(' ') })
    case 'links':
      return t('Links missing in the result: {{items}}', { items: w.items.join(' ') })
    case 'numbers':
      return t('Numbers missing in the result: {{items}}', { items: w.items.join(', ') })
    case 'shorter':
      return t('The result is much shorter than the text: something may have been dropped.')
    case 'longer':
      return t('The result is much longer than the text: something may have been added.')
    case 'kept':
      return t('Part {{parts}} was left as it was: the model did not return it whole.', { parts: w.parts.join(', ') })
  }
}

/** The bar over the editor while the model formats (progress, stop) or waits for a yes (the warnings, accept, discard) */
export function FormatBar(props: {
  state:
    | { phase: 'running'; part: number; parts: number }
    | { phase: 'review'; warnings: FormatWarning[] }
    | { phase: 'info'; message: string }
    | { phase: 'error'; message: string }
  onStop: () => void
  onAccept: () => void
  onDiscard: () => void
}) {
  const { t } = useTranslation()
  const { state } = props
  return (
    <div
      className="flex-none border-0 border-b border-solid border-chatbox-border-primary px-4 py-2"
      data-testid="format-bar"
    >
      {state.phase === 'running' && (
        <Flex align="center" gap="xs">
          <Loader size={14} />
          <Text size="sm">
            {state.parts > 1
              ? t('Formatting… part {{part}} of {{parts}}', { part: state.part, parts: state.parts })
              : t('Formatting…')}
          </Text>
          <Button size="compact-xs" variant="subtle" onClick={props.onStop}>
            {t('Stop')}
          </Button>
        </Flex>
      )}
      {state.phase === 'review' && (
        <>
          <Flex align="center" gap="xs" wrap="wrap">
            <Text size="sm" fw={500}>
              {t('Review the formatting: nothing is changed until you accept.')}
            </Text>
            <Button size="compact-xs" variant="light" onClick={props.onAccept}>
              {t('Accept')}
            </Button>
            <Button size="compact-xs" variant="subtle" onClick={props.onDiscard}>
              {t('Discard')}
            </Button>
          </Flex>
          {state.warnings.map((w) => (
            <Text
              key={`${w.kind}-${'items' in w ? w.items.join() : 'parts' in w ? w.parts.join() : ''}`}
              size="xs"
              c="orange"
              mt={2}
              data-testid="format-warning"
            >
              {warningText(w, t as never)}
            </Text>
          ))}
        </>
      )}
      {(state.phase === 'info' || state.phase === 'error') && (
        <Flex align="center" gap="xs">
          <Text size="sm" c={state.phase === 'error' ? 'red' : undefined}>
            {state.message}
          </Text>
          <Button size="compact-xs" variant="subtle" onClick={props.onDiscard}>
            {t('Close')}
          </Button>
        </Flex>
      )}
    </div>
  )
}
