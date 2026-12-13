import { MANUAL, type ManualLanguage, type ManualPage } from './index'

/**
 * The built-in manual as something the model can look in (Core's app_help): the sections that fit a question,
 * not whole pages. The question is in the user's words ("how do I link Telegram"), so a section needs only some of
 * them, and a word counts by its beginning (Russian endings differ: "задачи", "задачу").
 */

export interface HelpSection {
  page: string
  title: string
  section: string
  text: string
}

const STOP = new Set([
  'the',
  'a',
  'an',
  'to',
  'of',
  'in',
  'on',
  'is',
  'are',
  'how',
  'do',
  'does',
  'i',
  'it',
  'my',
  'me',
  'can',
  'what',
  'where',
  'and',
  'or',
  'for',
  'with',
  'как',
  'что',
  'где',
  'это',
  'мне',
  'мой',
  'моя',
  'можно',
  'ли',
  'для',
  'при',
  'или',
  'так',
  'его',
  'она',
  'они',
  'чтобы',
  'про',
  'сделать',
  'делать',
  'нужно',
  'надо',
  'есть',
  'какой',
  'какая',
  'какие',
  'если',
  'хочу',
  'make',
  'want',
  'need',
  'use',
  'модели',
  'модель',
  'моделью',
])

/** Names the manual writes in Latin letters, as a Russian question writes them (by the beginning of the word) */
const ALIASES: [string, string][] = [
  ['телеграм', 'telegram'],
  ['шелл', 'shell'],
  ['шэлл', 'shell'],
  ['апи', 'api'],
  ['контекст7', 'context7'],
  ['докс', 'docs'],
  ['кор', 'core'],
  ['бэкап', 'backup'],
  ['бекап', 'backup'],
  ['вебхук', 'webhook'],
  ['тулз', 'tools'],
]

/** A word's stem for matching: its first letters (the whole word when short) */
function stem(word: string): string {
  if (word.length >= 6) return word.slice(0, Math.max(5, word.length - 2))
  return word.length === 5 ? word.slice(0, 4) : word
}

export function queryStems(query: string): string[] {
  return [
    ...new Set(
      query
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length > 1 && !STOP.has(w))
        .map((w) => ALIASES.find(([from]) => w === from || (from.length >= 6 && w.startsWith(from)))?.[1] ?? w)
        .map(stem)
    ),
  ]
}

/** The language of the question: Russian when it has Cyrillic letters, English otherwise */
export function questionLanguage(query: string): ManualLanguage {
  return /[Ѐ-ӿ]/.test(query) ? 'ru' : 'en'
}

function sectionsOf(page: ManualPage, language: ManualLanguage): HelpSection[] {
  const title = page.title[language]
  const parts = page.text[language].split(/\n(?=## )/)
  return parts.map((part, i) => {
    const heading = i === 0 ? title : (part.match(/^## (.+)/)?.[1] ?? title)
    return { page: page.id, title, section: heading, text: part.trim() }
  })
}

export const HELP_SECTION_CHARS = 2200
export const HELP_SECTIONS_MAX = 3

/** The best sections for a question, best first; empty when nothing fits */
export function helpForModel(query: string, pages: ManualPage[] = MANUAL): HelpSection[] {
  const language = questionLanguage(query)
  const stems = queryStems(query)
  if (stems.length === 0) return []
  const all = pages.flatMap((page) => sectionsOf(page, language))
  const lowers = all.map((s) => s.text.toLowerCase())
  // a word that is in few sections says more than one that is in many ("shell" against "turn on")
  const weight = stems.map((s) => Math.log(1 + all.length / (1 + lowers.filter((l) => l.includes(s)).length)))
  const scored: { section: HelpSection; score: number }[] = []
  all.forEach((section, i) => {
    const lower = lowers[i]
    const head = `${section.title} ${section.section}`.toLowerCase()
    let score = 0
    let found = 0
    stems.forEach((s, k) => {
      const count = lower.split(s).length - 1
      if (count > 0) {
        found++
        score += weight[k] * (Math.min(count, 5) + 4)
      }
      if (head.includes(s)) score += weight[k] * 6
    })
    if (found === 0) return
    scored.push({ section: { ...section, text: section.text.slice(0, HELP_SECTION_CHARS) }, score })
  })
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, HELP_SECTIONS_MAX)
    .map((s) => s.section)
}

/** The pages of the manual, for a question that found nothing */
export function manualContents(pages: ManualPage[] = MANUAL, language: ManualLanguage = 'en'): string[] {
  return pages.map((p) => p.title[language])
}

/** The same, in the language of the question */
export function contentsFor(query: string): string[] {
  return manualContents(MANUAL, questionLanguage(query))
}
