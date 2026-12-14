import { describe, expect, it } from 'vitest'
import {
  appendTags,
  buildNoteAiMessages,
  buildTagsMessages,
  cleanAiResult,
  cleanNoteAiPresets,
  DEFAULT_NOTE_AI_PRESETS,
  NOTE_AI_SYSTEM,
  parseTagSuggestions,
  TAGS_SYSTEM,
} from './note-ai'

const vocab = [
  { tag: 'work', count: 9 },
  { tag: 'security', count: 4 },
  { tag: 'modbus', count: 2 },
]

describe('the commands', () => {
  it('come with ids that are unique and instructions that are not empty', () => {
    const ids = DEFAULT_NOTE_AI_PRESETS.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const p of DEFAULT_NOTE_AI_PRESETS) expect(p.instruction.length).toBeGreaterThan(20)
  })

  it('ask the model with a fixed instruction, and the note and the command in the user message', () => {
    const a = buildNoteAiMessages('Translate', 'Привет', 'selection')
    const b = buildNoteAiMessages('Shorten', 'Another note', 'note')
    expect(a.system).toBe(NOTE_AI_SYSTEM)
    expect(b.system).toBe(a.system)
    expect(a.user).toContain('Instruction: Translate')
    expect(a.user).toContain('a selected part')
    expect(a.user).toContain('Привет')
    expect(b.user).toContain('the whole note')
  })

  it("the user's own are kept when valid, once each, shortened", () => {
    const list = cleanNoteAiPresets([
      { id: 'a', name: '  Formal  ', instruction: 'Make it formal' },
      { id: 'a', name: 'dup', instruction: 'x' },
      { id: 'b', name: '', instruction: 'x' },
      { id: 'c', name: 'No instruction', instruction: '  ' },
      { id: 'd', name: 'n'.repeat(100), instruction: 'ok' },
      { name: 'no id', instruction: 'x' },
      null,
    ])
    expect(list.map((p) => p.id)).toEqual(['a', 'd'])
    expect(list[0].name).toBe('Formal')
    expect(list[1].name).toHaveLength(40)
    expect(cleanNoteAiPresets(undefined)).toEqual([])
  })
})

describe('the answer of the model', () => {
  it('loses its thoughts and a fence round all of it, and keeps a fence that is part of the text', () => {
    expect(cleanAiResult('<think>hmm</think>  Hello  ')).toBe('Hello')
    expect(cleanAiResult('```markdown\n# Title\n\ntext\n```')).toBe('# Title\n\ntext')
    expect(cleanAiResult('Intro\n\n```js\nx\n```')).toBe('Intro\n\n```js\nx\n```')
    expect(cleanAiResult('```js\nx\n```')).toBe('```js\nx\n```')
  })
})

describe('tag suggestions', () => {
  it('ask with the tags in use and how often, and say what the answer must look like', () => {
    const m = buildTagsMessages('Modbus has no security', vocab)
    expect(m.system).toBe(TAGS_SYSTEM)
    expect(m.user).toContain('#work (9) #security (4) #modbus (2)')
    expect(buildTagsMessages('x', []).user).toContain('none yet')
  })

  it('send only the beginning of a very long note', () => {
    expect(buildTagsMessages('a'.repeat(20000), []).user.length).toBeLessThan(6500)
  })

  it('read the tags of the answer: lower case, once, known ones marked, not those the note has, at most five', () => {
    const out = parseTagSuggestions(
      '#Security #modbus #new-idea #work #a #security #one #two #three',
      vocab,
      'Text #work'
    )
    expect(out).toEqual([
      { tag: 'security', known: true },
      { tag: 'modbus', known: true },
      { tag: 'new-idea', known: false },
      { tag: 'one', known: false },
      { tag: 'two', known: false },
    ])
  })

  it('take words without # too, leave out thoughts and nothing that is not a tag', () => {
    expect(parseTagSuggestions('<think>#no</think>security, protocols', vocab, '')).toEqual([
      { tag: 'security', known: true },
      { tag: 'protocols', known: false },
    ])
    expect(parseTagSuggestions('#1 #2 a', vocab, '')).toEqual([])
  })
})

describe('appendTags', () => {
  it('puts the tags on a line of their own at the end', () => {
    expect(appendTags('A note.', ['work', 'idea'])).toBe('A note.\n\n#work #idea')
    expect(appendTags('A note.\n\n\n', ['work'])).toBe('A note.\n\n#work')
    expect(appendTags('', ['work'])).toBe('#work')
  })

  it('adds to the last line when it is only tags', () => {
    expect(appendTags('A note.\n\n#work #idea', ['security'])).toBe('A note.\n\n#work #idea #security')
    expect(appendTags('#a1', ['b2'])).toBe('#a1 #b2')
  })

  it('does not add a tag the note has (any case), or the same twice, or nothing', () => {
    expect(appendTags('A note #Work', ['work', 'idea', 'IDEA'])).toBe('A note #Work\n\n#idea')
    expect(appendTags('Note #work', ['work'])).toBe('Note #work')
    expect(appendTags('Note', [])).toBe('Note')
  })

  it('does not take a line with words and a tag for a line of tags', () => {
    expect(appendTags('Check this #work', ['idea'])).toBe('Check this #work\n\n#idea')
  })
})
