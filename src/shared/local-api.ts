/**
 * The local API: an HTTP interface on 127.0.0.1 through which a program on the same computer can put a message
 * into a chat (and have it answered), add a note, and, for development, see the last request that was sent to the
 * model. It is off by default. The server lives in the main process (src/main/local-api); chats and notes live in the
 * window, so every request is handed to the window and answered from there. The reference is docs/local-api.md.
 */

export const LOCAL_API_DEFAULT_PORT = 47831

export interface LocalApiSettings {
  enabled: boolean
  port: number
  /** every request must carry it: `Authorization: Bearer <token>` */
  token: string
  /** the endpoint that shows the last requests sent to the model (for development) */
  debug: boolean
}

export interface LocalApiStatus {
  enabled: boolean
  running: boolean
  port: number
  token: string
  debug: boolean
  error?: string
  /** where programs on this computer find the address and the token */
  discoveryFile?: string
  /** the settings were forced by environment variables (REBOX_API, REBOX_API_DEBUG, REBOX_API_PORT) */
  forcedByEnvironment?: boolean
}

export type LocalApiOp =
  | 'status'
  | 'chats.list'
  | 'chats.create'
  | 'chats.chapter'
  | 'chats.delete'
  | 'messages.list'
  | 'messages.post'
  | 'messages.edit'
  | 'messages.regenerate'
  | 'notes.list'
  | 'notes.add'
  | 'notes.delete'
  | 'settings.get'
  | 'settings.set'
  | 'artifacts.list'
  | 'artifacts.get'
  | 'tasks.list'
  | 'tasks.run'
  | 'debug.lastRequest'

/** A request that the server hands to the window */
export interface BridgeRequest {
  id: string
  op: LocalApiOp
  params: Record<string, unknown>
}

export interface LocalApiFailure {
  status: number
  code: string
  message: string
}

/** What the window answers */
export interface BridgeResponse {
  id: string
  ok: boolean
  result?: unknown
  error?: LocalApiFailure
}

export const LOCAL_API_MAX_BODY_BYTES = 1024 * 1024
/** A message that asks for an answer: at most this many a minute, so that a program in a loop cannot spend all tokens */
export const LOCAL_API_GENERATIONS_PER_MINUTE = 20
export const LOCAL_API_DEFAULT_WAIT_SECONDS = 120
export const LOCAL_API_MAX_WAIT_SECONDS = 600
export const LOCAL_API_MAX_TEXT = 100_000

/**
 * The settings a program may read and change through the API: how the model is prompted and what it may look up. Never a
 * key, a folder, a provider or anything that opens the computer further. Each key: its allowed values.
 */
export const LOCAL_API_SETTINGS: Record<string, readonly string[] | 'boolean' | 'boolean-or-null'> = {
  chatMemory: ['off', 'chat', 'all'],
  notesForModel: 'boolean',
  // null: "not chosen yet" (what GET shows until it is chosen), so that a program can put it back as it was
  newChatsWebSearch: 'boolean-or-null',
  workingRules: 'boolean',
  visualHints: 'boolean',
  injectDefaultMetadata: 'boolean',
  toolResultsInHistory: ['turn', 'always'],
}

export type LocalApiSettingsPatch = Record<string, string | boolean | null>

/** The patch if every key is allowed and its value fits; the reason otherwise. An empty patch is refused. */
export function cleanApiSettings(
  input: unknown
): { ok: true; patch: LocalApiSettingsPatch } | { ok: false; message: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return { ok: false, message: 'Send an object of settings.' }
  const patch: LocalApiSettingsPatch = {}
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const allowed = LOCAL_API_SETTINGS[key]
    if (allowed === undefined) {
      return {
        ok: false,
        message: `"${key}" cannot be changed through the API. Allowed: ${Object.keys(LOCAL_API_SETTINGS).join(', ')}.`,
      }
    }
    if (allowed === 'boolean') {
      if (typeof value !== 'boolean') return { ok: false, message: `"${key}" must be true or false.` }
    } else if (allowed === 'boolean-or-null') {
      if (typeof value !== 'boolean' && value !== null) {
        return { ok: false, message: `"${key}" must be true, false or null (not chosen).` }
      }
    } else if (typeof value !== 'string' || !allowed.includes(value)) {
      return { ok: false, message: `"${key}" must be one of: ${allowed.join(', ')}.` }
    }
    patch[key] = value as string | boolean | null
  }
  if (Object.keys(patch).length === 0) return { ok: false, message: 'Nothing to change.' }
  return { ok: true, patch }
}
