// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import type { Note } from '@shared/notes'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? key.replace(/\{\{(\w+)\}\}/g, (_, name) => String(options[name])) : key,
  }),
}))
// the text of a note is drawn by the Markdown component, which is heavy; here it is only text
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

const { NoteCard } = await import('./NoteCard')
const { NoteEditor, applyEdit } = await import('./NoteEditor')
const { uiStore } = await import('@/stores/uiStore')

const note: Note = {
  id: 'n1',
  text: 'Check the contract #work',
  createdAt: new Date(2026, 11, 10, 15, 30).getTime(),
  source: { sessionId: 's1', sessionName: 'Contracts chat', messageId: 'm1' },
}

function setup(over: { sourceExists?: boolean; note?: Note } = {}) {
  const handlers = {
    onOpenSource: vi.fn(),
    onStartChat: vi.fn(),
    onCopy: vi.fn(),
    onSaveFile: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
  }
  render(
    <MantineProvider env="test">
      <NoteCard note={over.note ?? note} sourceExists={over.sourceExists ?? true} {...handlers} />
    </MantineProvider>
  )
  return handlers
}

beforeEach(() => uiStore.getState().setTagFilter([]))
afterEach(cleanup)

describe('a note card', () => {
  it('shows the text, the chat it came from as a way back, and the controls under it', () => {
    const h = setup()
    expect(screen.getByText('Check the contract #work')).toBeTruthy()
    fireEvent.click(screen.getByText('Contracts chat'))
    expect(h.onOpenSource).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start a chat with this' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save as file' }))
    expect(h.onCopy).toHaveBeenCalled()
    expect(h.onStartChat).toHaveBeenCalled()
    expect(h.onSaveFile).toHaveBeenCalled()
  })

  it('shows only the name of a chat that is gone, not a way to it', () => {
    setup({ sourceExists: false })
    expect(screen.getByText('Contracts chat').closest('button')).toBeNull()
  })

  it('shows its tags as buttons that filter by them', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: '#work' }))
    expect(uiStore.getState().tagFilter).toEqual(['work'])
  })

  it('asks for the editor when Edit is pressed (the text is edited in the editor, not in the card)', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(h.onEdit).toHaveBeenCalledTimes(1)
    expect(screen.queryByLabelText('Note')).toBeNull()
  })

  it('asks before it deletes', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(h.onDelete).not.toHaveBeenCalled()
    expect(screen.getByText('Delete this note?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(h.onDelete).toHaveBeenCalled()
  })

  it('has no way back for a note that did not come from a chat', () => {
    setup({ note: { id: 'n2', text: 'Typed by hand', createdAt: 1 } })
    expect(screen.queryByText('Contracts chat')).toBeNull()
  })
})

describe('a long note', () => {
  const long: Note = { id: 'long', text: 'x '.repeat(500), createdAt: 1 }
  const heights = { scrollHeight: 600 }
  let spy: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    spy = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => heights.scrollHeight)
  })
  afterEach(() => spy.mockRestore())

  it('is cut with an arrow that opens it, and closes it again', () => {
    setup({ note: long })
    expect(screen.getByTestId('note-body').getAttribute('data-cut')).toBe('true')
    // the arrow is the first of the icons under the note
    const row = screen.getByRole('button', { name: 'Show more' }).parentElement?.parentElement
    expect(row?.querySelector('button')?.getAttribute('aria-label')).toBe('Show more')
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(screen.getByTestId('note-body').getAttribute('data-cut')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(screen.getByTestId('note-body').getAttribute('data-cut')).toBe('true')
  })

  it('folds and unfolds on a double click on an empty place, never on the text, and a click on the folded end unfolds', () => {
    setup({ note: { ...long, id: 'dbl' } })
    const card = screen.getByTestId('note-card')
    expect(screen.getByTestId('note-body').getAttribute('data-cut')).toBe('true')
    // on the text: a double click there selects a word, so nothing changes
    fireEvent.doubleClick(screen.getByText(/x x x/))
    expect(screen.getByTestId('note-body').getAttribute('data-cut')).toBe('true')
    // on the margin of the card
    fireEvent.doubleClick(card)
    expect(screen.getByTestId('note-body').getAttribute('data-cut')).toBeNull()
    fireEvent.doubleClick(card)
    expect(screen.getByTestId('note-body').getAttribute('data-cut')).toBe('true')
    // a click on the folded end
    fireEvent.click(card.querySelector('[aria-hidden]') as Element)
    expect(screen.getByTestId('note-body').getAttribute('data-cut')).toBeNull()
  })

  it('does nothing on a double click when the note is not folded', () => {
    heights.scrollHeight = 40
    setup({ note: { id: 'short2', text: 'Short', createdAt: 1 } })
    fireEvent.doubleClick(screen.getByTestId('note-card'))
    expect(screen.getByTestId('note-body').getAttribute('data-cut')).toBeNull()
    heights.scrollHeight = 600
  })

  it('stays open when the list is drawn again', () => {
    setup({ note: { ...long, id: 'again' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    cleanup()
    setup({ note: { ...long, id: 'again' } })
    expect(screen.getByTestId('note-body').getAttribute('data-cut')).toBeNull()
  })

  it('is not cut by a few lines, and a short note has no button', () => {
    heights.scrollHeight = 230
    setup({ note: { ...long, id: 'barely' } })
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
    cleanup()
    heights.scrollHeight = 40
    setup()
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
    heights.scrollHeight = 600
  })
})

describe('the tags of a note', () => {
  it('are shown once: a line of tags at the end of the text is left to the buttons under it', () => {
    setup({ note: { id: 'tg', text: 'A note about work.\n\n#work #idea', createdAt: 1 } })
    const body = screen.getByTestId('note-body').textContent ?? ''
    expect(body).toContain('A note about work.')
    expect(body).not.toContain('#work')
    expect(screen.getByRole('button', { name: '#work' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '#idea' })).toBeTruthy()
  })

  it('stay where they are in a sentence, and the buttons are there too', () => {
    setup({ note: { id: 'tg2', text: 'Check this #work today', createdAt: 1 } })
    expect(screen.getByTestId('note-body').textContent).toContain('#work')
    expect(screen.getByRole('button', { name: '#work' })).toBeTruthy()
  })

  it('a note that is only tags has the buttons and no text', () => {
    setup({ note: { id: 'tg3', text: '#modbus #security', createdAt: 1 } })
    expect((screen.getByTestId('note-body').textContent ?? '').trim()).toBe('')
    expect(screen.getByRole('button', { name: '#modbus' })).toBeTruthy()
  })
})

describe('the note editor', () => {
  function open(initial = '', over: { onSave?: () => void; onCancel?: () => void } = {}) {
    const onSave = over.onSave ?? vi.fn()
    const onCancel = over.onCancel ?? vi.fn()
    render(
      <MantineProvider env="test">
        <NoteEditor initial={initial} title="New note" onSave={onSave} onCancel={onCancel} />
      </MantineProvider>
    )
    return { onSave, onCancel, box: screen.getByLabelText('Note') as HTMLTextAreaElement }
  }

  it('saves what is written, and does not save an empty or an unchanged text', () => {
    const { onSave, box } = open()
    const save = screen.getByText('Save').closest('button') as HTMLButtonElement
    expect(save.disabled).toBe(true)
    fireEvent.change(box, { target: { value: '   ' } })
    expect(save.disabled).toBe(true)
    fireEvent.change(box, { target: { value: 'Idea #work' } })
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    expect(onSave).toHaveBeenCalledWith('Idea #work')
  })

  it('an unchanged text cannot be saved either', () => {
    const { box } = open('Same')
    expect(box.value).toBe('Same')
    expect((screen.getByText('Save').closest('button') as HTMLButtonElement).disabled).toBe(true)
  })

  it('leaves at once when nothing was changed, and asks first when something was', () => {
    const a = open('Text')
    fireEvent.click(screen.getByText('cancel'))
    expect(a.onCancel).toHaveBeenCalledTimes(1)
    cleanup()
    const b = open('Text')
    fireEvent.change(b.box, { target: { value: 'Text changed' } })
    fireEvent.click(screen.getByText('cancel'))
    expect(b.onCancel).not.toHaveBeenCalled()
    expect(screen.getByText('Discard the changes?')).toBeTruthy()
    fireEvent.click(screen.getByText('Keep editing'))
    expect(screen.queryByText('Discard the changes?')).toBeNull()
    fireEvent.click(screen.getByText('cancel'))
    fireEvent.click(screen.getByText('Discard'))
    expect(b.onCancel).toHaveBeenCalledTimes(1)
  })

  it('saves on Ctrl+S, leaves on Escape', () => {
    const { onSave, onCancel, box } = open()
    fireEvent.change(box, { target: { value: 'Draft' } })
    fireEvent.keyDown(box, { key: 's', ctrlKey: true })
    expect(onSave).toHaveBeenCalledWith('Draft')
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.getByText('Discard the changes?')).toBeTruthy()
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('the tools edit the selection (here without execCommand, so the text is set directly)', () => {
    const { box } = open('say hello now')
    box.setSelectionRange(4, 9)
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    expect(box.value).toBe('say **hello** now')
    fireEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(box.value).toBe('- say **hello** now')
    fireEvent.keyDown(box, { key: 'i', metaKey: true })
    expect(box.value).toContain('*')
  })

  it('counts words and shows a preview that can be switched off', () => {
    open('one two three')
    expect(screen.getByTestId('note-words').textContent).toContain('3')
    expect(screen.getByTestId('note-preview')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    expect(screen.queryByTestId('note-preview')).toBeNull()
  })
})

describe('applyEdit', () => {
  it('replaces only the part that differs, through the browser command when there is one', () => {
    const el = document.createElement('textarea')
    el.value = 'abc def ghi'
    document.body.append(el)
    const calls: [string, string | undefined][] = []
    const exec = (command: string, value?: string) => {
      calls.push([command, value])
      return false
    }
    const set = vi.fn()
    applyEdit(el, { text: 'abc **def** ghi', start: 6, end: 9 }, set, exec)
    expect(calls).toEqual([['insertText', '**def**']])
    // the command did not change the field, so the text is set directly
    expect(set).toHaveBeenCalledWith('abc **def** ghi')
    el.remove()
  })

  it('uses delete for a pure removal', () => {
    const el = document.createElement('textarea')
    el.value = 'abc **def** ghi'
    document.body.append(el)
    const calls: string[] = []
    applyEdit(el, { text: 'abc  ghi', start: 4, end: 4 }, vi.fn(), (c) => {
      calls.push(c)
      return true
    })
    expect(calls).toEqual(['delete'])
    el.remove()
  })
})
