import type { Message } from '@shared/types'
import { describe, expect, it } from 'vitest'
import { buildTailBlock, EPHEMERAL_TOOL_RESULTS_NOTE, formatNow, injectTailContext, TAIL_MARKER } from './tail-context'

const sys: Message = { id: 's', role: 'system', contentParts: [{ type: 'text', text: 'You are helpful.' }] }
const u1: Message = { id: 'u1', role: 'user', contentParts: [{ type: 'text', text: 'first' }] }
const a1: Message = { id: 'a1', role: 'assistant', contentParts: [{ type: 'text', text: 'answer' }] }
const u2: Message = {
  id: 'u2',
  role: 'user',
  contentParts: [
    { type: 'text', text: 'what is this?' },
    { type: 'image', storageKey: 'picture:1' },
  ],
}

describe('buildTailBlock', () => {
  it('includes the date and time, instructions and the ephemeral note only when relevant', () => {
    const now = new Date('2026-11-29T10:00:00Z')
    expect(buildTailBlock({ includeMetadata: true, now, timeZone: 'UTC' })).toBe(
      'Current date and time: Sunday, 2026-11-29 10:00 (UTC)'
    )
    expect(buildTailBlock({ includeMetadata: false, instructions: '  ' })).toBe('')
    // tools without instructions (e.g. MCP only) still get the note
    expect(buildTailBlock({ includeMetadata: false, ephemeralToolResults: true })).toBe(EPHEMERAL_TOOL_RESULTS_NOTE)
    const withTools = buildTailBlock({
      includeMetadata: false,
      instructions: '## web_search\nUse it.',
      ephemeralToolResults: true,
    })
    expect(withTools).toBe(`## web_search\nUse it.\n\n${EPHEMERAL_TOOL_RESULTS_NOTE}`)
  })

  it('does not tell the model its own name', () => {
    expect(buildTailBlock({ includeMetadata: true })).not.toMatch(/model/i)
  })
})

describe('formatNow', () => {
  it('gives the weekday, date, 24-hour time and zone, in the zone asked for', () => {
    const now = new Date('2026-12-08T23:30:00Z')
    expect(formatNow(now, 'UTC')).toBe('Tuesday, 2026-12-08 23:30 (UTC)')
    expect(formatNow(now, 'Asia/Tokyo')).toBe('Wednesday, 2026-12-09 08:30 (Asia/Tokyo)')
    expect(formatNow(now, 'America/New_York')).toBe('Tuesday, 2026-12-08 18:30 (America/New_York)')
  })

  it('writes midnight as 00, not 24', () => {
    expect(formatNow(new Date('2026-12-08T00:05:00Z'), 'UTC')).toContain('00:05')
  })
})

describe('injectTailContext', () => {
  it('appends the block, as a part of its own, to the newest user message only, keeping what it has', () => {
    const input = [sys, u1, a1, u2]
    const out = injectTailContext(input, 'BLOCK')
    expect(out[0]).toBe(sys) // system prompt untouched → cached prefix intact
    expect(out[1]).toBe(u1)
    expect(out[2]).toBe(a1)
    expect(out[3].contentParts).toEqual([
      { type: 'text', text: 'what is this?' },
      { type: 'image', storageKey: 'picture:1' },
      { type: 'text', text: `${TAIL_MARKER}BLOCK` },
    ])
    // the stored message is not mutated (it is rendered and saved as is)
    expect(u2.contentParts).toHaveLength(2)
  })

  it("labels the block as Rebox's, so that it is not taken for the user's words or for a document", () => {
    expect(TAIL_MARKER.startsWith('\n\n---\n[Rebox context for this request')).toBe(true)
    expect(TAIL_MARKER.endsWith(']\n\n')).toBe(true)
  })

  it('keeps a message that is long (a document in it) a prefix of itself in the next request', () => {
    // the cache of a provider holds up to the first token that differs: the message of one turn, sent again clean in
    // the next, must be the start of what was sent with the block, document included
    const document = `Read this.\n\n<ATTACHMENT_FILE>\n${'line of the document\n'.repeat(400)}</ATTACHMENT_FILE>\n`
    const asked: Message = { id: 'q', role: 'user', contentParts: [{ type: 'text', text: document }] }
    const answer: Message = { id: 'r', role: 'assistant', contentParts: [{ type: 'text', text: 'ok' }] }
    const next: Message = { id: 'q2', role: 'user', contentParts: [{ type: 'text', text: 'and now?' }] }
    const text = (m: Message) => (m.contentParts ?? []).map((p) => (p.type === 'text' ? p.text : '[image]')).join('')

    const turn1 = injectTailContext([sys, asked], 'Current date and time: Monday 10:00')
    const turn2 = injectTailContext([sys, asked, answer, next], 'Current date and time: Monday 10:05')

    // everything before the newest message is the same bytes
    expect(JSON.stringify(turn2.slice(0, 2))).toBe(
      JSON.stringify(turn1.slice(0, 2).map((m, i) => (i === 1 ? asked : m)))
    )
    // the message as it was sent with the block starts with the message as it is sent now
    expect(text(turn1[1]).startsWith(text(turn2[1]))).toBe(true)
    expect(text(turn1[1]).slice(text(turn2[1]).length).startsWith(TAIL_MARKER)).toBe(true)
  })

  it('does nothing for an empty block and appends a user message when there is none', () => {
    expect(injectTailContext([sys, u1], '')).toEqual([sys, u1])
    const out = injectTailContext([sys], 'BLOCK')
    expect(out).toHaveLength(2)
    expect(out[1]).toMatchObject({ role: 'user', contentParts: [{ type: 'text', text: 'BLOCK' }] })
  })
})

describe('answer notes', () => {
  it('go into the tail block after the instructions, and only when there are some', () => {
    const block = buildTailBlock({
      includeMetadata: false,
      instructions: 'TOOLS',
      answerNotes: '  Be brief.  ',
    })
    expect(block).toBe('TOOLS\n\n## How to answer this message\nBe brief.')
    expect(buildTailBlock({ includeMetadata: false, answerNotes: '   ' })).toBe('')
  })

  it('tells the model to say aloud what it will need from a long read', () => {
    expect(EPHEMERAL_TOOL_RESULTS_NOTE).toContain('think aloud')
    // reading it again costs time: that is the reason to write the facts down
    expect(EPHEMERAL_TOOL_RESULTS_NOTE).toContain('read_tool_result brings it back, but that costs time')
  })

  it('puts what was found for a message into the block, before the notes on how to answer', () => {
    const block = buildTailBlock({
      includeMetadata: false,
      recall: '## From the user\'s earlier conversations and notes\n- Chat "A" (id: c1, #3): text',
      answerNotes: 'Short.',
    })
    expect(block.indexOf('## From the user')).toBeGreaterThanOrEqual(0)
    expect(block.indexOf('## From the user')).toBeLessThan(block.indexOf('## How to answer this message'))
    expect(buildTailBlock({ includeMetadata: false, recall: '  ' })).toBe('')
  })
})
