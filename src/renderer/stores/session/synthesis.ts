import { type SynthesisAnswer } from '@shared/synthesis'
import type { Message, Session } from '@shared/types'
import { getMessageText } from '@shared/utils/message'
import { findMessageLocation } from './forks'

/**
 * The versions of the answer under a user message (the branches of its fork, the one on the screen included) and the
 * question they answer. A version is the first answer of its branch; one that failed, is still being written or is empty
 * is left out. Pure: it reads a session and changes nothing.
 */

const textOf = (m: Message) =>
  getMessageText(m, false, false)
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    .trim()

function firstAnswer(tail: Message[]): Message | undefined {
  return tail.find((m) => m.role === 'assistant' && !m.generating && !m.error && !m.errorCode && textOf(m) !== '')
}

export interface Versions {
  question: string
  answers: SynthesisAnswer[]
  /** which of the answers is the one on the screen (and so the one the chat model gave, as far as it goes on from it) */
  activeIndex: number
}

export function versionsOf(session: Session, forkMessageId: string): Versions | null {
  const entry = session.messageForksHash?.[forkMessageId]
  if (!entry) return null
  const location = findMessageLocation(session, forkMessageId)
  if (!location) return null
  const question = textOf(location.list[location.index])
  // the branch on the screen is the messages after the question; the list of its place in the fork is only a stand-in
  const onScreen = location.list.slice(location.index + 1)
  const answers: SynthesisAnswer[] = []
  let activeIndex = 0
  entry.lists.forEach((list, i) => {
    const answer = firstAnswer(i === entry.position ? onScreen : list.messages)
    if (!answer) return
    if (i === entry.position) activeIndex = answers.length
    answers.push({ text: textOf(answer), ...(answer.model ? { model: answer.model } : {}) })
  })
  return { question, answers, activeIndex }
}
