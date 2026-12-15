import { describe, expect, it, vi } from 'vitest'

vi.mock('@/adapters', () => ({ createModel: vi.fn() }))
vi.mock('@/stores/chatStore', () => ({ getSession: vi.fn() }))
vi.mock('@/stores/settingsStore', () => ({ settingsStore: { getState: () => ({ getSettings: () => ({}) }) } }))
vi.mock('../model-calls/toolsets/expert', () => ({ expertDisplayName: () => null }))
vi.mock('@/stores/session/synthesis', () => ({ versionsOf: vi.fn() }))

const { composeSynthesisDraft } = await import('./index')

// a translation that fills the placeholders, as the app's does
const t = (key: string, options?: Record<string, unknown>) =>
  options ? key.replace(/\{\{(\w+)\}\}/g, (_, name) => String(options[name])) : key

const versions = {
  question: 'Which database?',
  answers: [
    { text: 'SQLite', model: 'Model A' },
    { text: 'Postgres', model: 'Model B' },
    { text: 'MySQL', model: 'Model C' },
  ],
  activeIndex: 1,
}

describe('the draft for the input box', () => {
  it('begins with what the summary is, names the other models and the one that merged, then the summary, then what is wanted', () => {
    const draft = composeSynthesisDraft(t, versions, 'Merged answer.', 'The Expert')
    const [intro, legend, summary, ask] = draft.split('\n\n---\n\n').flatMap((p) => p.split('\n\n'))
    expect(intro).toContain('Above is your answer to my question')
    // the other models, not the one that is on the screen (it is the one that reads this)
    expect(intro).toContain('(Model A, Model C)')
    expect(intro).toContain('The Expert merged all the answers')
    expect(intro).toContain('not as your earlier answer')
    expect(legend).toBe('In the summary the answers are named: A = Model A, B = Model B, C = Model C.')
    expect(summary).toBe('Merged answer.')
    expect(ask).toContain('final answer to my question')
  })

  it('keeps the summary between two lines, so that the edge between the words and the summary is visible', () => {
    const draft = composeSynthesisDraft(t, versions, 'Merged.', 'X')
    expect(draft.split('\n\n---\n\n')).toHaveLength(3)
    expect(draft.split('\n\n---\n\n')[1]).toBe('Merged.')
  })

  it('does not fail when a model has no name', () => {
    const draft = composeSynthesisDraft(
      t,
      { ...versions, answers: [{ text: 'a' }, { text: 'b' }], activeIndex: 0 },
      'M',
      'X'
    )
    expect(draft).toContain('(other models)')
    expect(draft).toContain('A = a model, B = a model')
  })
})
