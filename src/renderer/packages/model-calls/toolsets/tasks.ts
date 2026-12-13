import {
  AUTOPILOT_TASKS_PER_HOUR,
  MODEL_TASK_REPEATS,
  MODEL_TASKS_MAX,
  type ModelTaskArgs,
  modelTaskCount,
  modelTaskInput,
  type ScheduledTask,
  scheduleText,
  TASKS_MAX,
  type TaskInput,
} from '@shared/tasks'
import { TOOL_RESULT_UI_KEY } from '@shared/tool-result-ui'
import { tool } from 'ai'
import { z } from 'zod'

/**
 * Scheduled tasks for the model (Core): look at them and make one when the user asks for something that repeats ("every
 * morning…", "on Friday remind me…"). A task makes the model run on its own later, so making one needs the user's
 * yes (a dialog that shows the whole prompt) unless they turned the autopilot on, and the model may have only a few at
 * a time, never with Telegram on the autopilot, and never from a message that came from a task, Telegram or the API.
 */

export const TASK_LIST_TOOL = 'task_list'
export const TASK_CREATE_TOOL = 'task_create'
export const TASK_UPDATE_TOOL = 'task_update'
export const TASK_TOOLS = [TASK_LIST_TOOL, TASK_CREATE_TOOL, TASK_UPDATE_TOOL]

export const TASKS_INSTRUCTION = `

## Scheduled tasks
When the user asks for something to be done on a schedule or repeatedly ("every morning", "remind me on Friday at 9"), make a task with ${TASK_CREATE_TOOL}; look at ${TASK_LIST_TOOL} first so as not to repeat one that exists. The task runs later in a new chat that does not have this conversation, so its prompt must say everything it needs, and name the language of the answer. The user is asked to confirm. Times are the computer's local time. You can pause, resume or delete the tasks you made yourself with ${TASK_UPDATE_TOOL}, never the user's.`

export interface TasksAccess {
  list: () => Promise<ScheduledTask[]>
  create: (input: TaskInput) => Promise<ScheduledTask | null>
  /** asks the user (a dialog with the whole task); resolves true at once when the autopilot is on */
  confirm: (
    task: { name: string; prompt: string; when: string; telegram: boolean },
    signal?: AbortSignal
  ) => Promise<boolean>
  autopilot: () => boolean
  /** pauses or resumes a task (a resumed one counts its next time from now) */
  setEnabled: (id: string, enabled: boolean) => Promise<void>
  remove: (id: string) => Promise<boolean>
  /** how many tasks the model made in the last hour (this run of the app) */
  madeLastHour: () => number
  now: () => number
}

/** What the tool card shows (the model never gets it) */
export interface TaskCardUi {
  task: { id: string; name: string; when: string; nextRunAt: number | null }
  autopilot: boolean
}

const localTime = (at: number | null): string | null => {
  if (at === null) return null
  const d = new Date(at)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function getTasksToolSet(access: TasksAccess) {
  return {
    description: TASKS_INSTRUCTION,
    tools: {
      [TASK_LIST_TOOL]: tool({
        description: "List the user's scheduled tasks: name, schedule, next run, and the start of the prompt.",
        inputSchema: z.object({}),
        execute: async () => {
          const tasks = await access.list()
          return {
            tasks: tasks.map((t) => ({
              id: t.id,
              name: t.name,
              schedule: scheduleText(t.schedule),
              enabled: t.enabled,
              nextRun: localTime(t.nextRunAt),
              madeBy: t.createdBy === 'model' ? 'model' : 'user',
              prompt: t.prompt.length > 160 ? `${t.prompt.slice(0, 160)}…` : t.prompt,
            })),
          }
        },
      }),
      [TASK_UPDATE_TOOL]: tool({
        description: "Pause, resume or delete a task that you made yourself (never one of the user's).",
        inputSchema: z.object({
          id: z.string().describe('The task id from task_list or task_create'),
          action: z.enum(['pause', 'resume', 'delete']),
        }),
        execute: async ({ id, action }: { id: string; action: 'pause' | 'resume' | 'delete' }) => {
          const found = (await access.list()).find((t) => t.id === id)
          if (!found) return { error: `No task with id ${id}. Use task_list to see them.` }
          if (found.createdBy !== 'model') {
            return { error: "That task is the user's own: only they can change it (the Tasks page)." }
          }
          if (action === 'delete') {
            await access.remove(id)
            return { id, name: found.name, deleted: true }
          }
          if (
            action === 'resume' &&
            found.schedule.kind === 'once' &&
            (found.nextRunAt === null || found.nextRunAt < access.now())
          ) {
            return { error: 'That task was to run once and its time has passed: make a new one.' }
          }
          await access.setEnabled(id, action === 'resume')
          return { id, name: found.name, enabled: action === 'resume' }
        },
      }),
      [TASK_CREATE_TOOL]: tool({
        description:
          'Make a scheduled task that runs a prompt in a new chat at the given times. The user confirms it first.',
        inputSchema: z.object({
          name: z.string().describe('A short name'),
          prompt: z.string().describe('What to do each time; complete on its own, with the answer language'),
          repeat: z.enum(MODEL_TASK_REPEATS).describe('once, daily, weekdays, weekly or every_hours'),
          time: z.string().optional().describe('HH:MM, 24 hours (daily, weekdays, weekly)'),
          days: z.array(z.number().int().min(0).max(6)).optional().describe('Weekly: 0 is Sunday … 6 is Saturday'),
          hours: z.number().int().optional().describe('every_hours: how many hours between runs'),
          at: z.string().optional().describe('once: local date and time, "YYYY-MM-DD HH:MM"'),
          telegram: z.boolean().optional().describe("Send the answer to the user's Telegram too"),
        }),
        execute: async (args: ModelTaskArgs, options?: { abortSignal?: AbortSignal }) => {
          const tasks = await access.list()
          if (tasks.length >= TASKS_MAX) return { error: `There are already ${TASKS_MAX} tasks.` }
          if (modelTaskCount(tasks) >= MODEL_TASKS_MAX) {
            return {
              error: `You have already made ${MODEL_TASKS_MAX} tasks. Ask the user to remove some on the Tasks page first.`,
            }
          }
          if (access.autopilot() && access.madeLastHour() >= AUTOPILOT_TASKS_PER_HOUR) {
            return {
              error: `On the autopilot at most ${AUTOPILOT_TASKS_PER_HOUR} tasks an hour can be made. Wait, or ask the user to confirm the rest.`,
            }
          }
          const parsed = modelTaskInput(args, access.now())
          if (!parsed.ok) return { error: parsed.message }
          const autopilot = access.autopilot()
          // on the autopilot nobody sees the task before it exists: it does not send anything out
          const note =
            autopilot && parsed.input.telegram ? 'On the autopilot a task does not send to Telegram.' : undefined
          const input = autopilot ? { ...parsed.input, telegram: false } : parsed.input
          const when = scheduleText(input.schedule)
          const allowed = await access.confirm(
            { name: input.name, prompt: input.prompt, when, telegram: input.telegram },
            options?.abortSignal
          )
          if (!allowed) return { error: 'The user did not allow this task. Do not retry it.' }
          const created = await access.create(input)
          if (!created) return { error: 'The task could not be saved.' }
          const card: TaskCardUi = {
            task: { id: created.id, name: created.name, when, nextRunAt: created.nextRunAt },
            autopilot,
          }
          return {
            id: created.id,
            name: created.name,
            schedule: when,
            nextRun: localTime(created.nextRunAt),
            ...(note ? { note } : {}),
            [TOOL_RESULT_UI_KEY]: card,
          }
        },
      }),
    },
  }
}
