import { makeTask, MODEL_TASKS_MAX, type ScheduledTask, type TaskInput } from '@shared/tasks'
import { TOOL_RESULT_UI_KEY } from '@shared/tool-result-ui'
import { describe, expect, it, vi } from 'vitest'
import { APP_HELP_TOOL, getAppHelpToolSet } from './app-help'
import { getTasksToolSet, TASK_CREATE_TOOL, TASK_LIST_TOOL, type TasksAccess } from './tasks'

// biome-ignore lint/suspicious/noExplicitAny: tool() executes are typed loosely
const run = (set: { tools: any }, name: string, input: unknown, signal?: AbortSignal): Promise<any> =>
  set.tools[name].execute(input, { toolCallId: 't', messages: [], abortSignal: signal })

const NOW = new Date(2026, 11, 13, 10, 0).getTime()
const daily = { name: 'Digest', prompt: 'Summarise the news in Russian', repeat: 'daily', time: '08:00' }

function memoryTasks(options: { answer?: boolean; autopilot?: boolean; existing?: ScheduledTask[] } = {}) {
  let list = options.existing ?? []
  const confirm = vi.fn(async () => options.answer !== false)
  const access: TasksAccess = {
    list: async () => list,
    create: async (input: TaskInput) => {
      const task = makeTask(input, `t${list.length + 1}`, NOW)
      if (task) list = [...list, task]
      return task
    },
    confirm,
    autopilot: () => options.autopilot === true,
    now: () => NOW,
  }
  return { access, confirm, get: () => list }
}

describe('app_help', () => {
  it('returns the sections that were found, and the pages when nothing was', async () => {
    const set = getAppHelpToolSet({
      search: (q) =>
        q === 'tg' ? [{ page: 'telegram', title: 'Telegram', section: 'Linking', text: 'Open Settings…' }] : [],
      contents: () => ['Telegram', 'Tasks'],
    })
    expect(await run(set, APP_HELP_TOOL, { query: 'tg' })).toEqual({
      sections: [{ page: 'Telegram', section: 'Linking', text: 'Open Settings…' }],
    })
    expect(await run(set, APP_HELP_TOOL, { query: 'zz' })).toMatchObject({ sections: [], pages: ['Telegram', 'Tasks'] })
    expect(set.description).toContain('app_help')
  })
})

describe('task_create', () => {
  it("asks, makes the task marked as the model's, and tells the card how to undo it", async () => {
    const m = memoryTasks()
    const set = getTasksToolSet(m.access)
    const out = await run(set, TASK_CREATE_TOOL, daily)
    expect(m.confirm).toHaveBeenCalledWith(
      { name: 'Digest', prompt: 'Summarise the news in Russian', when: 'every day at 08:00', telegram: false },
      undefined
    )
    expect(m.get()).toHaveLength(1)
    expect(m.get()[0].createdBy).toBe('model')
    expect(out).toMatchObject({ id: 't1', schedule: 'every day at 08:00', nextRun: '2026-12-14 08:00' })
    expect(out[TOOL_RESULT_UI_KEY]).toMatchObject({ task: { id: 't1' }, autopilot: false })
  })

  it('makes nothing when the user says no, and tells the model not to retry', async () => {
    const m = memoryTasks({ answer: false })
    const out = await run(getTasksToolSet(m.access), TASK_CREATE_TOOL, daily)
    expect(out.error).toContain('did not allow')
    expect(m.get()).toHaveLength(0)
  })

  it('on the autopilot never sends to Telegram, and says so', async () => {
    const m = memoryTasks({ autopilot: true })
    const out = await run(getTasksToolSet(m.access), TASK_CREATE_TOOL, { ...daily, telegram: true })
    expect(m.get()[0].telegram).toBe(false)
    expect(out.note).toContain('Telegram')
    expect(out[TOOL_RESULT_UI_KEY].autopilot).toBe(true)
  })

  it('with the user asked, Telegram stays as the model asked', async () => {
    const m = memoryTasks()
    await run(getTasksToolSet(m.access), TASK_CREATE_TOOL, { ...daily, telegram: true })
    expect(m.get()[0].telegram).toBe(true)
  })

  it('refuses a bad schedule before asking anyone', async () => {
    const m = memoryTasks()
    const out = await run(getTasksToolSet(m.access), TASK_CREATE_TOOL, { ...daily, time: undefined })
    expect(out.error).toContain('HH:MM')
    expect(m.confirm).not.toHaveBeenCalled()
  })

  it('stops at the number of tasks the model may have', async () => {
    const mine = Array.from(
      { length: MODEL_TASKS_MAX },
      (_, i) =>
        makeTask(
          {
            name: `m${i}`,
            prompt: 'p',
            schedule: { kind: 'daily', time: '08:00' },
            telegram: false,
            createdBy: 'model',
          },
          `m${i}`,
          NOW
        ) as ScheduledTask
    )
    const m = memoryTasks({ existing: mine })
    const out = await run(getTasksToolSet(m.access), TASK_CREATE_TOOL, daily)
    expect(out.error).toContain('already made')
    expect(m.confirm).not.toHaveBeenCalled()
  })
})

describe('task_list', () => {
  it("lists with who made each, the prompt shortened, and no ids of the model's own invention", async () => {
    const yours = makeTask(
      { name: 'Yours', prompt: 'x'.repeat(300), schedule: { kind: 'interval', hours: 6 }, telegram: false },
      'y1',
      NOW
    ) as ScheduledTask
    const m = memoryTasks({ existing: [yours] })
    const out = await run(getTasksToolSet(m.access), TASK_LIST_TOOL, {})
    expect(out.tasks[0]).toMatchObject({ id: 'y1', schedule: 'every 6 h', madeBy: 'user', enabled: true })
    expect(out.tasks[0].prompt.length).toBeLessThan(170)
  })

  it('keeps its instruction and schemas static', () => {
    const a = getTasksToolSet(memoryTasks().access)
    const b = getTasksToolSet(memoryTasks({ autopilot: true }).access)
    expect(a.description).toBe(b.description)
    expect(JSON.stringify(Object.values(a.tools).map((t) => t.description))).toBe(
      JSON.stringify(Object.values(b.tools).map((t) => t.description))
    )
  })
})
