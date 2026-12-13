import { CORE_SERVER_ID } from '@shared/artifacts'

/** Whether the Core server's tools are on for a chat: on in the settings, and not left out by a copilot's profile */
export function coreEnabled(enabledBuiltinServers: string[] | undefined, chatServers: string[] | undefined): boolean {
  if (!enabledBuiltinServers?.includes(CORE_SERVER_ID)) return false
  return !chatServers || chatServers.includes(CORE_SERVER_ID)
}
