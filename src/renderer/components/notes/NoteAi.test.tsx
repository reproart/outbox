// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import type { Note } from '@shared/notes'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? key.replace(/\{\{(\w+)\}\}/g, (_, name) => String(options[name])) : key,
  }),
}))
vi.mock('@/components/Markdown', () => ({
  default: ({ children }: { children: string }) => <p>{children}</p>,
  BlockCodeCollapsedStateProvider: ({ children }: { children: unknown }) => <>{children}</>,
}))
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
  onchange: null,
})) as never
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

const { NoteEditor } = await import('./NoteEditor')
const { NoteCard } = await import('./NoteCard')
import type { NoteAiApi } from '@/packages/note-ai/useNoteAi'

afterEach(cleanup)

function fakeAi(over: Partial<NoteAiApi> = {}): NoteAiApi & { asked: { system: string; user: string }[] } {
  const asked: { system: string; user: string }[] = []
  return {
    asked,
    modelName: 'deepseek-flash',
    presets: [],
    ask: async (messages, onText) => {
      asked.push(messages)
      onText('Fixed')
      return 'Fixed text'
    },
    suggestTags: async () => [
      { tag: 'work', known: true },
      { tag: 'fresh', known: false },
    ],
    savePreset: vi.fn(),
    deletePreset: vi.fn(),
    ...over,
  }
}

function openEditor(initial: string, ai: NoteAiApi) {
  render(
    <MantineProvider env="test">
      <NoteEditor initial={initial} title="Note" onSave={vi.fn()} onCancel={vi.fn()} ai={ai} />
    </MantineProvider>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Commands for the model' }))
  return screen.getByLabelText('Note') as HTMLTextAreaElement
}

describe('commands for the model in the editor', () => {
  it('has no AI button without a model api', () => {
    render(
      <MantineProvider env="test">
        <NoteEditor initial="x" title="Note" onSave={vi.fn()} onCancel={vi.fn()} />
      </MantineProvider>
    )
    expect(screen.queryByRole('button', { name: 'Commands for the model' })).toBeNull()
  })

  it('runs a ready command on the whole note and replaces it with the result', async () => {
    const ai = fakeAi()
    const box = openEditor('Thsi is a note', ai)
    expect(screen.getByText(/deepseek-flash/)).toBeTruthy()
    fireEvent.click(screen.getByText('Check spelling'))
    await waitFor(() => expect(screen.getByTestId('note-ai-result')).toBeTruthy())
    await waitFor(() => expect(screen.getByText('Fixed text')).toBeTruthy())
    expect(ai.asked[0].user).toContain('Thsi is a note')
    expect(ai.asked[0].user).toContain('the whole note')
    fireEvent.click(screen.getByText('Replace the note'))
    expect(box.value).toBe('Fixed text')
    expect(screen.queryByTestId('note-ai-result')).toBeNull()
  })

  it('works on the selection, and the result goes below it on request', async () => {
    const ai = fakeAi()
    const box = openEditor('First line. Second line.', ai)
    box.setSelectionRange(0, 11)
    fireEvent.click(screen.getByText('Shorten'))
    await waitFor(() => expect(screen.getByText('Fixed text')).toBeTruthy())
    expect(ai.asked[0].user).toContain('a selected part')
    expect(ai.asked[0].user).toContain('First line.')
    fireEvent.click(screen.getByText('Insert below'))
    expect(box.value).toBe('First line.\n\nFixed text Second line.')
  })

  it('takes a command written in the line, and does nothing for an empty one', async () => {
    const ai = fakeAi()
    openEditor('Hello', ai)
    expect((screen.getByText('Run').closest('button') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Command for the model'), { target: { value: 'Make it rhyme' } })
    fireEvent.click(screen.getByText('Run'))
    await waitFor(() => expect(ai.asked).toHaveLength(1))
    expect(ai.asked[0].user).toContain('Instruction: Make it rhyme')
  })

  it('saves a written command under a name, and deletes a saved one', () => {
    const ai = fakeAi({ presets: [{ id: 'p1', name: 'Formal', instruction: 'Make it formal' }] })
    openEditor('Hello', ai)
    fireEvent.change(screen.getByLabelText('Command for the model'), { target: { value: 'Make it rhyme' } })
    fireEvent.click(screen.getByText('Save as a command'))
    fireEvent.change(screen.getByLabelText('Name of the command'), { target: { value: 'Rhyme' } })
    fireEvent.click(within(screen.getByTestId('note-ai')).getByText('Save'))
    expect(ai.savePreset).toHaveBeenCalledWith('Rhyme', 'Make it rhyme')
    fireEvent.click(screen.getByLabelText('Delete the command'))
    expect(ai.deletePreset).toHaveBeenCalledWith('p1')
  })

  it('says why when the model fails, and refuses to run on an empty note', async () => {
    openEditor('Hello', fakeAi({ ask: async () => Promise.reject(new Error('API Error: 429')) }))
    fireEvent.click(screen.getByText('Summarize'))
    await waitFor(() => expect(screen.getByTestId('note-ai-error').textContent).toContain('429'))
    cleanup()
    openEditor('   ', fakeAi())
    fireEvent.click(screen.getByText('Summarize'))
    expect(screen.getByTestId('note-ai-error').textContent).toContain('no text')
  })

  it('offers no commands when no model is set', () => {
    openEditor('Hello', fakeAi({ modelName: null }))
    expect(screen.getByText(/No chat model is set/)).toBeTruthy()
    expect((screen.getByText('Summarize').closest('button') as HTMLButtonElement).disabled).toBe(true)
  })

  it('does not put a result where the text has since changed', async () => {
    let finish: (s: string) => void = () => {}
    const ai = fakeAi({
      ask: () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    })
    const box = openEditor('Original text', ai)
    fireEvent.click(screen.getByText('Shorten'))
    fireEvent.change(box, { target: { value: 'Something else entirely' } })
    finish('Short')
    await waitFor(() => expect(screen.getByText('Replace the note')).toBeTruthy())
    fireEvent.click(screen.getByText('Replace the note'))
    expect(screen.getByTestId('note-ai-error').textContent).toContain('changed')
    expect(box.value).toBe('Something else entirely')
  })
})

describe('tags for a note', () => {
  it('are suggested in the editor and added at the end of the note, the ones chosen', async () => {
    const box = openEditor('A note about work.', fakeAi())
    fireEvent.click(screen.getByText('Suggest tags'))
    await waitFor(() => expect(screen.getByTestId('tag-suggestions')).toBeTruthy())
    fireEvent.click(screen.getByText('#fresh ✦'))
    fireEvent.click(screen.getByText('Add to the note'))
    expect(box.value).toBe('A note about work.\n\n#work')
  })

  it('show the tags already in use first, and the new ones marked', async () => {
    openEditor(
      'Text',
      fakeAi({
        suggestTags: async () => [
          { tag: 'new1', known: false },
          { tag: 'old1', known: true },
        ],
      })
    )
    fireEvent.click(screen.getByText('Suggest tags'))
    await waitFor(() => expect(screen.getByTestId('tag-suggestions')).toBeTruthy())
    const labels = Array.from(screen.getByTestId('tag-suggestions').querySelectorAll('button[aria-pressed]')).map(
      (b) => b.textContent
    )
    expect(labels).toEqual(['#old1', '#new1 ✦'])
  })

  it('say so when there is nothing new', async () => {
    openEditor('Text', fakeAi({ suggestTags: async () => [] }))
    fireEvent.click(screen.getByText('Suggest tags'))
    await waitFor(() => expect(screen.getByText('No new tags to suggest.')).toBeTruthy())
  })

  it('are suggested from a note card in the list, and added to that note', async () => {
    const note: Note = { id: 'n1', text: 'Contract draft', createdAt: 1 }
    const onAddTags = vi.fn()
    render(
      <MantineProvider env="test">
        <NoteCard
          note={note}
          sourceExists={false}
          onOpenSource={vi.fn()}
          onStartChat={vi.fn()}
          onCopy={vi.fn()}
          onSaveFile={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          ai={fakeAi()}
          onAddTags={onAddTags}
        />
      </MantineProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
    await waitFor(() => expect(screen.getByTestId('tag-suggestions')).toBeTruthy())
    fireEvent.click(screen.getByText('Add to the note'))
    expect(onAddTags).toHaveBeenCalledWith(['work', 'fresh'])
  })

  it('have no button on a card without a model', () => {
    render(
      <MantineProvider env="test">
        <NoteCard
          note={{ id: 'n2', text: 'x', createdAt: 1 }}
          sourceExists={false}
          onOpenSource={vi.fn()}
          onStartChat={vi.fn()}
          onCopy={vi.fn()}
          onSaveFile={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          ai={fakeAi({ modelName: null })}
        />
      </MantineProvider>
    )
    expect(screen.queryByRole('button', { name: 'Suggest tags' })).toBeNull()
  })
})
