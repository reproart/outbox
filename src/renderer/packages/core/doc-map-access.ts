import type { MapListed, MapReadResult, MapWriteResult } from '@shared/doc-maps'
import { CORE_SERVER_ID } from '@shared/artifacts'
import { FILES_SERVER_ID } from '@shared/mcp-files'
import type { DocMapAccess } from '../model-calls/toolsets/doc-map'

const invoke = (channel: string, ...args: unknown[]) => window.electronAPI.invoke(channel, ...args)

/**
 * Whether document maps are on for a chat: Core and the Files server are on (and not left out by the chat's profile),
 * there is a shared folder, and this is the desktop app. `canWrite`: the folders may be changed, and nobody is absent
 * from the message (a task, Telegram or the API reads maps but does not write them).
 */
export function docMapAccessFor(options: {
  enabledBuiltinServers: string[] | undefined
  chatServers: string[] | undefined
  folders: string[] | undefined
  allowWrite: boolean | undefined
  restricted: boolean
  desktop: boolean
}): DocMapAccess | undefined {
  const on = (id: string) =>
    options.enabledBuiltinServers?.includes(id) && (!options.chatServers || options.chatServers.includes(id))
  if (!options.desktop || !on(CORE_SERVER_ID) || !on(FILES_SERVER_ID) || !options.folders?.length) return undefined
  return {
    read: (source) => invoke('doc-map:read', source) as Promise<MapReadResult>,
    list: () => invoke('doc-map:list') as Promise<MapListed[]>,
    ...(options.allowWrite === true && !options.restricted
      ? { write: (source: string, map: string) => invoke('doc-map:write', source, map) as Promise<MapWriteResult> }
      : {}),
  }
}
