import { describe, expect, it } from 'vitest'
import { helpForModel, manualContents, queryStems, questionLanguage } from './help'

describe('help for the model', () => {
  it('finds the Telegram page for a question in English', () => {
    const hits = helpForModel('how do I link Telegram to Rebox')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].page).toBe('telegram')
  })

  it('finds scheduled tasks for a question in Russian, with other endings', () => {
    const hits = helpForModel('как создать задачу по расписанию')
    // the Core page has a section about tasks the model makes, which fits as well: both are given
    expect(hits.map((h) => h.page)).toContain('tasks')
    expect(['tasks', 'core']).toContain(hits[0].page)
    expect(hits[0].text.length).toBeGreaterThan(50)
  })

  it('answers in the language of the question', () => {
    expect(questionLanguage('как включить API')).toBe('ru')
    expect(questionLanguage('how to enable the API')).toBe('en')
    expect(helpForModel('local api token')[0].text).toMatch(/token/i)
  })

  it('returns at most three sections, each clipped, and nothing for nonsense', () => {
    const hits = helpForModel('files folders shell tools')
    expect(hits.length).toBeLessThanOrEqual(3)
    for (const h of hits) expect(h.text.length).toBeLessThanOrEqual(2200)
    expect(helpForModel('zzqqxx vvwwyy')).toEqual([])
    expect(helpForModel('the a how')).toEqual([])
  })

  it('finds a Latin name from its Russian spelling', () => {
    expect(helpForModel('как подключить телеграм')[0].page).toBe('telegram')
    expect(helpForModel('как включить апи')[0].page).toBe('local-api')
  })

  it('stems long words and drops filler words', () => {
    expect(queryStems('how do I make the tasks')).toEqual(['task'])
    expect(queryStems('задачу задачи')).toEqual(['задач'])
  })

  it('lists the pages for a question that found nothing', () => {
    expect(manualContents()).toContain('Telegram')
    expect(manualContents(undefined, 'ru')).toContain('Задачи по расписанию')
  })
})
