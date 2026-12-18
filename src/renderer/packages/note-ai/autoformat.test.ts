import { describe, expect, it } from 'vitest'
import { type AskModel, autoformatText } from './autoformat'

const signal = new AbortController().signal
const userText = (user: string) => /<<<\n([\s\S]*)\n>>>$/.exec(user)?.[1] ?? ''

describe('autoformatText', () => {
  it('formats the text, keeps the blank lines around it, and checks nothing was lost', async () => {
    const ask: AskModel = async (m) => `## Title\n\n${userText(m.user).replace(/^Title /, '')}.`
    const { result, warnings } = await autoformatText('Title hello world', ask, { signal })
    expect(result).toBe('## Title\n\nhello world.')
    expect(warnings).toEqual([])
  })

  it('never shows code to the model and puts it back untouched', async () => {
    const seen: string[] = []
    const ask: AskModel = async (m) => {
      seen.push(userText(m.user))
      return userText(m.user).replace('text before', 'Text before.')
    }
    const text = 'text before\n\n```py\nprint( 1 )\n```\n\nend'
    const { result } = await autoformatText(text, ask, { signal })
    expect(seen[0]).toContain('[[CODE_BLOCK_1]]')
    expect(seen[0]).not.toContain('print')
    expect(result).toBe('Text before.\n\n```py\nprint( 1 )\n```\n\nend')
  })

  it('leaves a part as it was when the model drops its code block, and says so', async () => {
    const ask: AskModel = async () => 'The model forgot the code.'
    const text = 'before\n\n```\ncode\n```\n\nafter'
    const { result, warnings } = await autoformatText(text, ask, { signal })
    expect(result).toBe(text)
    expect(warnings).toContainEqual({ kind: 'kept', parts: [1] })
  })

  it('goes part by part for a long note, tells the progress, and keeps the instruction for a part', async () => {
    const note = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} ${'word '.repeat(150)}`.trim()).join('\n\n')
    const instructions: string[] = []
    const progress: [number, number][] = []
    const ask: AskModel = async (m) => {
      instructions.push(m.user.split('\n')[0])
      return userText(m.user)
    }
    const { result } = await autoformatText(note, ask, { signal, onProgress: (p, n) => progress.push([p, n]) })
    expect(result).toBe(note)
    expect(progress.length).toBeGreaterThan(1)
    expect(progress.at(-1)?.[0]).toBe(progress.at(-1)?.[1])
    expect(instructions[1]).toMatch(/part 2 of/)
  })

  it('warns when the result lost a tag or a number', async () => {
    const ask: AskModel = async () => 'A short result without anything.'
    const { warnings } = await autoformatText('Limit 2200 #memory', ask, { signal })
    expect(warnings.map((w) => w.kind)).toEqual(expect.arrayContaining(['tags', 'numbers']))
  })

  it('stops when the signal is aborted', async () => {
    const controller = new AbortController()
    const note = Array.from({ length: 12 }, (_, i) => `P${i} ${'word '.repeat(300)}`).join('\n\n')
    const ask: AskModel = async (m) => {
      controller.abort()
      return userText(m.user)
    }
    await expect(autoformatText(note, ask, { signal: controller.signal })).rejects.toThrow()
  })
})
