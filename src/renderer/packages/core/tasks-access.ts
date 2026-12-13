import { requestToolApproval } from '@/packages/mcp/approval'
import { addTaskNow, getTasks } from '@/hooks/useTasks'
import { settingsStore } from '@/stores/settingsStore'
import { CORE_SERVER_ID } from '@shared/artifacts'
import type { TasksAccess } from '../model-calls/toolsets/tasks'

/** Core's task tools over the app's task store, asking the user in the approval dialog unless the autopilot is on */
export function tasksAccess(): TasksAccess {
  const autopilot = () => settingsStore.getState().mcp.coreAutopilot === true
  return {
    list: getTasks,
    create: addTaskNow,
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
