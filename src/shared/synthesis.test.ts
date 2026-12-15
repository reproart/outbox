import { describe, expect, it } from 'vitest'
import {
  answerLabel,
  buildSynthesisMessages,
  cleanSynthesis,
  SYNTHESIS_ANSWER_MAX_CHARS,
  SYNTHESIS_SYSTEM,
  SYNTHESIS_VERSIONS_MAX,
  synthesisLegend,
} from './synthesis'

describe('the request for a merge', () => {
  const answers = [
    { text: 'Use A.', model: 'DeepSeek V4.1 Flash' },
    { text: 'Use B.', model: 'GPT-6 Luna' },
  ]

  it('has the question and the answers under their labels, and never the names of the models', () => {
    const m = buildSynthesisMessages('  Which one?  ', answers)
    expect(m.user).toContain('<question>\nWhich one?\n</question>')
    expect(m.user).toContain('<answer label="A">\nUse A.\n</answer>')
    expect(m.user).toContain('<answer label="B">\nUse B.\n</answer>')
    expect(m.user).not.toMatch(/DeepSeek|GPT/)
    expect(m.system).toBe(SYNTHESIS_SYSTEM)
  })

  it('asks to show where the answers disagree, not to pick silently, and not to invent', () => {
    expect(SYNTHESIS_SYSTEM).toContain('DISAGREE')
    expect(SYNTHESIS_SYSTEM).toContain('Do not add facts')
    expect(SYNTHESIS_SYSTEM).toContain('language of the question')
  })

  it('cuts a very long answer and takes no more than the most versions', () => {
    const long = buildSynthesisMessages('q', [{ text: 'x'.repeat(SYNTHESIS_ANSWER_MAX_CHARS + 500) }])
    expect(long.user).toContain('[cut]')
    expect(long.user.length).toBeLessThan(SYNTHESIS_ANSWER_MAX_CHARS + 400)
    const many = buildSynthesisMessages(
      'q',
      Array.from({ length: 12 }, (_, i) => ({ text: `a${i}` }))
    )
    expect((many.user.match(/<answer label=/g) ?? []).length).toBe(SYNTHESIS_VERSIONS_MAX)
  })
})

describe('labels and the legend', () => {
  it('are A, B, C…, and the legend says who wrote which', () => {
    expect([0, 1, 2].map(answerLabel)).toEqual(['A', 'B', 'C'])
    expect(synthesisLegend([{ text: 'x', model: 'M1' }, { text: 'y' }, { text: 'z', model: ' M3 ' }], 'a model')).toBe(
      'A = M1, B = a model, C = M3'
    )
  })
})

describe('the merged answer', () => {
  it('loses its thoughts and a fence round it', () => {
    expect(cleanSynthesis('<think>hm</think>\n```markdown\n# Result\n\ntext\n```')).toBe('# Result\n\ntext')
  })
})
