import type { Message, Session } from '@shared/types'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../chatStore', () => ({}))
const { versionsOf } = await import('./synthesis')

const text = (role: Message['role'], id: string, body: string, extra: Partial<Message> = {}): Message =>
  ({ id, role, contentParts: [{ type: 'text', text: body }], ...extra }) as Message

function session(over: Partial<Session> = {}): Session {
  return { id: 's', name: 'n', messages: [], ...over } as unknown as Session
}

describe('the versions of an answer', () => {
  it('are the first answer of each branch of the fork, the one on the screen taken from the chat', () => {
    const s = session({
      messages: [
        text('user', 'q', 'Which database?'),
        text('assistant', 'a2', 'Postgres, because X.', { model: 'Model B' }),
        text('user', 'later', 'and indexes?'),
      ],
      messageForksHash: {
        q: {
          position: 1,
          createdAt: 1,
          lists: [
            { id: 'l1', messages: [text('assistant', 'a1', 'SQLite is enough.', { model: 'Model A' })] },
            // the list of the branch on the screen is only a stand-in
            { id: 'l2', messages: [] },
            { id: 'l3', messages: [text('assistant', 'a3', '<think>hm</think>MySQL.', { model: 'Model C' })] },
          ],
        },
      },
    })
    const v = versionsOf(s, 'q')
    expect(v?.question).toBe('Which database?')
    expect(v?.answers).toEqual([
      { text: 'SQLite is enough.', model: 'Model A' },
      { text: 'Postgres, because X.', model: 'Model B' },
      { text: 'MySQL.', model: 'Model C' },
    ])
    expect(v?.activeIndex).toBe(1)
  })

  it('leave out an answer that failed, one still being written and an empty one', () => {
    const s = session({
      messages: [text('user', 'q', 'Q?'), text('assistant', 'a1', 'Good.')],
      messageForksHash: {
        q: {
          position: 0,
          createdAt: 1,
          lists: [
            { id: 'l1', messages: [] },
            { id: 'l2', messages: [text('assistant', 'e', 'partial', { error: 'boom' })] },
            { id: 'l3', messages: [text('assistant', 'g', 'writing…', { generating: true })] },
            { id: 'l4', messages: [text('assistant', 'm', '   ')] },
            { id: 'l5', messages: [text('assistant', 'ok', 'Fine too.')] },
          ],
        },
      },
    })
    expect(versionsOf(s, 'q')?.answers.map((a) => a.text)).toEqual(['Good.', 'Fine too.'])
  })

  it('are found in a thread of the chat too, and are none without a fork', () => {
    const s = session({
      messages: [],
      threads: [
        {
          id: 't',
          name: 'T',
          createdAt: 1,
          messages: [text('user', 'tq', 'In a thread?'), text('assistant', 'ta', 'Yes.')],
        },
      ],
      messageForksHash: {
        tq: {
          position: 0,
          createdAt: 1,
          lists: [
            { id: 'a', messages: [] },
            { id: 'b', messages: [text('assistant', 'tb', 'No.')] },
          ],
        },
      },
    })
    expect(versionsOf(s, 'tq')?.answers.map((a) => a.text)).toEqual(['Yes.', 'No.'])
    expect(versionsOf(s, 'unknown')).toBeNull()
    expect(versionsOf(session({ messages: [text('user', 'x', 'q')] }), 'x')).toBeNull()
  })
})
