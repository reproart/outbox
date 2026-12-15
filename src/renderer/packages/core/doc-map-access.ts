import { CORE_SERVER_ID } from '@shared/artifacts'
import {
  attachmentKeyFor,
  attachmentKeysOf,
  type MapListed,
  type MapReadResult,
  type MapWriteResult,
} from '@shared/doc-maps'
import { FILES_SERVER_ID } from '@shared/mcp-files'
import type { Message } from '@shared/types'
import type { DocMapAccess } from '../model-calls/toolsets/doc-map'
import { getChatMaps, putChatMap } from './chat-maps'

const invoke = (channel: string, ...args: unknown[]) => window.electronAPI.invoke(channel, ...args)

/**
 * Whether document maps are on for a chat, and where they can be kept. Core must be on (and not left out by the chat's
 * profile). A map of a file in a shared folder needs the Files server, a shared folder and the desktop app (it is written
 * only where the user let the Files tools change files). A map of an attachment is kept in the chat, and is there
 * when the chat has an attachment. Neither a task, nor Telegram, nor the API writes a map; they read them.
 */
export function docMapAccessFor(options: {
  enabledBuiltinServers: string[] | undefined
  chatServers: string[] | undefined
  folders: string[] | undefined
  allowWrite: boolean | undefined
  restricted: boolean
  desktop: boolean
  sessionId: string
  messages: Message[]
}): DocMapAccess | undefined {
  const on = (id: string) =>
    options.enabledBuiltinServers?.includes(id) && (!options.chatServers || options.chatServers.includes(id))
  if (!on(CORE_SERVER_ID)) return undefined
  const folderMaps = options.desktop && !!on(FILES_SERVER_ID) && !!options.folders?.length
  const attachments = attachmentKeysOf(options.messages)
  if (!folderMaps && attachments.size === 0) return undefined
  const folderWrite = folderMaps && options.allowWrite === true
  const mayWrite = !options.restricted && (attachments.size > 0 || folderWrite)

  const NOT_FOUND = 'Not an attachment of this chat, and no folder is shared with the Files tools.'
  return {
    read: async (source): Promise<MapReadResult> => {
      const key = attachmentKeyFor(source, attachments)
      if (key) {
        const map = (await getChatMaps(options.sessionId)).find((m) => m.key === key)
        return map
          ? {
              exists: true,
              source: key,
              name: map.name,
              made: new Date(map.madeAt).toISOString(),
              stale: false,
              map: map.map,
            }
          : { exists: false, source: key }
      }
      return folderMaps
        ? (invoke('doc-map:read', source) as Promise<MapReadResult>)
        : { exists: false, error: NOT_FOUND }
    },
    list: async (): Promise<MapListed[]> => {
      const own = (await getChatMaps(options.sessionId)).map((m) => ({
        source: m.key,
        name: m.name,
        made: new Date(m.madeAt).toISOString(),
        stale: false,
        chars: m.map.length,
      }))
      const shared = folderMaps ? ((await invoke('doc-map:list')) as MapListed[]) : []
      return [...own, ...shared]
    },
    ...(mayWrite
      ? {
          write: async (source: string, map: string): Promise<MapWriteResult> => {
            const key = attachmentKeyFor(source, attachments)
            if (key) {
              const done = await putChatMap(options.sessionId, key, attachments.get(key) ?? key, map)
              return done.ok ? { ok: true, map: `(kept in this chat) ${key}`, source: key, chars: done.chars } : done
            }
            if (folderWrite) return invoke('doc-map:write', source, map) as Promise<MapWriteResult>
            return { ok: false, error: NOT_FOUND }
          },
        }
      : {}),
  }
}
