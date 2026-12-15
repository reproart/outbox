import { cleanAiResult } from './note-ai'

/**
 * Synthesis of the versions of an answer: when a question was answered several times (by other models, or again), one
 * model reads all the answers and writes one. The request names the answers A, B, C and not the models that wrote them,
 * so that a familiar name does not tilt the merge; the draft that goes to the input box tells who is who (see
 * packages/synthesis). Only the final text of each version goes in: not its reasoning, not the steps of its tools.
 */

export const SYNTHESIS_SYSTEM = `You merge several answers to the same question into one. You get the question and the answers, labelled A, B, C… They were written by different models, or by the same one at different times; you do not know which is better. Write one answer to the question: keep what is right and useful in all of them, and where the answers agree you may be brief. Where they DISAGREE on a fact, a number, a recommendation or a conclusion, say so openly (which answers say what, and which side you find more likely and why); do not choose one silently and do not average them. Do not add facts that none of the answers has. Keep the links and the sources that the answers gave. Answer in the language of the question, in Markdown, and give only the merged answer: no preface about the task.`

/** What of one version goes to the merge: a very long answer is cut, not refused */
export const SYNTHESIS_ANSWER_MAX_CHARS = 30_000
export const SYNTHESIS_VERSIONS_MAX = 8

export interface SynthesisAnswer {
  /** the final text of the version */
  text: string
  /** the name of the model that wrote it, when the message has it */
  model?: string
}

/** A, B, C… */
export function answerLabel(index: number): string {
  return String.fromCharCode(65 + (index % 26))
}

/** The request for the merge: the question and the answers by their labels (never the names of the models) */
export function buildSynthesisMessages(question: string, answers: SynthesisAnswer[]): { system: string; user: string } {
  const parts = answers.slice(0, SYNTHESIS_VERSIONS_MAX).map((a, i) => {
    const text =
      a.text.length > SYNTHESIS_ANSWER_MAX_CHARS ? `${a.text.slice(0, SYNTHESIS_ANSWER_MAX_CHARS)}\n[cut]` : a.text
    return `<answer label="${answerLabel(i)}">\n${text}\n</answer>`
  })
  return { system: SYNTHESIS_SYSTEM, user: `<question>\n${question.trim()}\n</question>\n\n${parts.join('\n\n')}` }
}

/** The merged answer as text to put in the input: without the model's thoughts and a fence round all of it */
export const cleanSynthesis = cleanAiResult

/** "A = deepseek-flash, B = gpt-6": who wrote which answer */
export function synthesisLegend(answers: SynthesisAnswer[], unknown = 'unknown'): string {
  return answers
    .slice(0, SYNTHESIS_VERSIONS_MAX)
    .map((a, i) => `${answerLabel(i)} = ${a.model?.trim() || unknown}`)
    .join(', ')
}
