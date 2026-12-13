import { requestToolApproval } from '@/packages/mcp/approval'
import { addTaskNow, getTasks, patchTask, removeTaskNow } from '@/hooks/useTasks'
import { settingsStore } from '@/stores/settingsStore'
import { CORE_SERVER_ID } from '@shared/artifacts'
import { nextRunAfter } from '@shared/tasks'
import type { TasksAccess } from '../model-calls/toolsets/tasks'

/** When the model's tasks were made in this run of the app, for the autopilot's hourly limit */
const madeAt: number[] = []

/** Core's task tools over the app's task store, asking the user in the approval dialog unless the autopilot is on */
export function tasksAccess(): TasksAccess {
  const autopilot = () => settingsStore.getState().mcp.coreAutopilot === true
  return {
    list: getTasks,
    create: async (input) => {
      const task = await addTaskNow(input)
      if (task) madeAt.push(Date.now())
      return task
    },
    setEnabled: (id, enabled) =>
      patchTask(id, (t) => ({
        ...t,
        enabled,
        nextRunAt: enabled ? nextRunAfter(t.schedule, Date.now()) : t.nextRunAt,
      })),
    remove: removeTaskNow,
    madeLastHour: () => madeAt.filter((at) => at > Date.now() - 3_600_000).length,
    autopilot,
    now: () => Date.now(),
    confirm: async (task, signal) => {
      if (autopilot()) return true
      const decision = await requestToolApproval({
        serverId: CORE_SERVER_ID,
        serverName: 'Core',
        toolName: 'task_create',
        toolTitle: 'Make a scheduled task',
        args: {
          name: task.name,
          when: task.when,
          'send to Telegram': task.telegram ? 'yes' : 'no',
          prompt: task.prompt,
        },
        readOnly: false,
        noAlways: true,
        abortSignal: signal,
      })
      return decision === 'allow'
    },
  }
}
