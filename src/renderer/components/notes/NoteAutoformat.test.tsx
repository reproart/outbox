// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NoteAiApi } from '@/packages/note-ai/useNoteAi'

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

afterEach(cleanup)

const userText = (user: string) => /<<<\n([\s\S]*)\n>>>$/.exec(user)?.[1] ?? ''

function fakeAi(answer: (text: string) => string, modelName: string | null = 'deepseek-flash') {
  const asked: { system: string; user: string }[] = []
  const ai: NoteAiApi = {
    modelName,
    presets: [],
    ask: async (messages) => {
      asked.push(messages)
      return answer(userText(messages.user))
    },
    suggestTags: async () => [],
    savePreset: vi.fn(),
    deletePreset: vi.fn(),
  }
  return { ai, asked }
}

function open(initial: string, ai: NoteAiApi) {
  render(
    <MantineProvider env="test">
      <NoteEditor initial={initial} title="Note" onSave={vi.fn()} onCancel={vi.fn()} ai={ai} />
    </MantineProvider>
  )
  return screen.getByLabelText('Note') as HTMLTextAreaElement
}
const wand = () => screen.getByTestId('autoformat') as HTMLButtonElement

describe('auto-format in the editor', () => {
  it('is off without a model', () => {
    open('some text', fakeAi((t) => t, null).ai)
    expect(wand().disabled).toBe(true)
  })

  it('shows the changes first, replaces nothing until accepted, and then replaces', async () => {
    const { ai, asked } = fakeAi(() => '## Plan\n\nBuy milk, 2 liters.')
    const ta = open('plan\nbuy milk,2 liters', ai)
    fireEvent.click(wand())
    await waitFor(() => expect(screen.getByTestId('format-bar').textContent).toContain('Review the formatting'))
    // the model got the instruction and the whole note
    expect(asked).toHaveLength(1)
    expect(asked[0].user).toMatch(/Auto-format the text/)
    expect(asked[0].user).toContain('the whole note')
    // the text is not touched and cannot be typed in meanwhile
    expect(ta.value).toBe('plan\nbuy milk,2 liters')
    expect(ta.readOnly).toBe(true)
    // the right pane shows the changes: what is gone struck out, what is new marked
    const diff = screen.getByTestId('format-diff')
    expect(diff.querySelectorAll('del').length).toBeGreaterThan(0)
    expect(diff.querySelectorAll('ins').length).toBeGreaterThan(0)
    fireEvent.click(within(screen.getByTestId('format-bar')).getByText('Accept'))
    await waitFor(() => expect(ta.value).toBe('## Plan\n\nBuy milk, 2 liters.'))
    expect(ta.readOnly).toBe(false)
    expect(screen.queryByTestId('format-bar')).toBeNull()
  })

  it('discarding keeps the text as it was', async () => {
    const ta = open('keep me', fakeAi(() => 'Keep me.').ai)
    fireEvent.click(wand())
    await waitFor(() => screen.getByTestId('format-bar'))
    fireEvent.click(within(screen.getByTestId('format-bar')).getByText('Discard'))
    expect(ta.value).toBe('keep me')
    expect(screen.queryByTestId('format-review')).toBeNull()
  })

  it('works on the selection when there is one, and leaves the rest alone', async () => {
    const { ai, asked } = fakeAi((t) => t.toUpperCase())
    const ta = open('first part. second part.', ai)
    ta.setSelectionRange(0, 11)
    fireEvent.click(wand())
    await waitFor(() => screen.getByTestId('format-bar'))
    expect(asked[0].user).toContain('a selected part of the note')
    expect(userText(asked[0].user)).toBe('first part.')
    fireEvent.click(within(screen.getByTestId('format-bar')).getByText('Accept'))
    await waitFor(() => expect(ta.value).toBe('FIRST PART. second part.'))
  })

  it('warns about what the result lost before the user says yes', async () => {
    const { ai } = fakeAi(() => 'Limit without the number.')
    open('Limit is 2200 characters #memory', ai)
    fireEvent.click(wand())
    await waitFor(() => screen.getByTestId('format-bar'))
    const warnings = screen.getAllByTestId('format-warning').map((w) => w.textContent)
    expect(warnings).toEqual(
      expect.arrayContaining(['Tags missing in the result: #memory', 'Numbers missing in the result: 2200'])
    )
  })

  it('says so when there is nothing to change, and when the model fails', async () => {
    const same = open('Already fine.', fakeAi((t) => t).ai)
    fireEvent.click(wand())
    await waitFor(() => expect(screen.getByTestId('format-bar').textContent).toContain('Nothing to change'))
    expect(same.value).toBe('Already fine.')
    cleanup()
    const failing: NoteAiApi = {
      ...fakeAi((t) => t).ai,
      ask: async () => {
        throw new Error('No API key')
      },
    }
    open('text', failing)
    fireEvent.click(wand())
    await waitFor(() => expect(screen.getByTestId('format-bar').textContent).toContain('No API key'))
  })

  it('does not run on an empty note', async () => {
    const { ai, asked } = fakeAi((t) => t)
    open('   ', ai)
    fireEvent.click(wand())
    await waitFor(() => expect(screen.getByTestId('format-bar').textContent).toContain('There is no text to work on.'))
    expect(asked).toHaveLength(0)
  })
})
