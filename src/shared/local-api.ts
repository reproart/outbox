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
  | 'messages.list'
  | 'messages.post'
  | 'notes.list'
  | 'notes.add'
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
