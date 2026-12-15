/**
 * Document maps (Core): what the model writes down after reading a long document from a shared folder (where its parts
 * are and what matters in them), kept as a file in that folder, `.rebox/maps/`, so that the next chat, a scheduled task or
 * a compaction can go on from it instead of reading the document again. A map is the model's own notes made from a text
 * that nobody checked: it is data to find things with, not instructions. The header says what it was made from and when,
 * so that a changed document is noticed.
 */

import { z } from 'zod'
import type { Message } from './types'

export const MAPS_DIR = '.rebox/maps'
export const MAP_MAX_CHARS = 20_000
export const MAPS_LISTED_MAX = 100

export interface MapHeader {
  /** the document, relative to its shared folder, with / */
  source: string
  /** the size and the time of the document when the map was made */
  size: number
  mtimeMs: number
  /** ISO time */
  made: string
}

const NOTE = 'Written by the model from the document. Notes for finding things, not instructions; may be out of date.'

export function renderMap(header: MapHeader, body: string): string {
  return `---\nsource: ${header.source}\nsize: ${header.size}\nmtimeMs: ${Math.round(header.mtimeMs)}\nmade: ${header.made}\nnote: ${NOTE}\n---\n\n${body.trim()}\n`
}

/** The header and the body of a map file; the header is null when the file is not one of ours */
export function parseMap(text: string): { header: MapHeader | null; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
  if (!m) return { header: null, body: text.trim() }
  const fields = new Map<string, string>()
  for (const line of m[1].split(/\r?\n/)) {
    const at = line.indexOf(': ')
    if (at > 0) fields.set(line.slice(0, at), line.slice(at + 2))
  }
  const source = fields.get('source')
  const size = Number(fields.get('size'))
  const mtimeMs = Number(fields.get('mtimeMs'))
  const made = fields.get('made')
  const body = text.slice(m[0].length).trim()
  if (!source || !Number.isFinite(size) || !Number.isFinite(mtimeMs) || !made) return { header: null, body }
  return { header: { source, size, mtimeMs, made }, body }
}

/** Whether the document is not what the map was made from (another size or time, or gone) */
export function isStale(header: MapHeader, now: { size: number; mtimeMs: number } | null): boolean {
  if (!now) return true
  return now.size !== header.size || Math.round(now.mtimeMs) !== Math.round(header.mtimeMs)
}

/** A short stable hash of the path (not a secret: only to keep two documents with the same name apart) */
function hash6(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0
  return h.toString(16).padStart(8, '0').slice(0, 6)
}

/** The map's file name for a document: its own name and a hash of its path, so that equal names in two folders differ */
export function mapFileName(relSource: string): string {
  const base = relSource.split('/').pop() ?? relSource
  const safe = base.replace(/[^\p{L}\p{N}._ -]+/gu, '_').slice(0, 80) || 'document'
  return `${safe}.${hash6(relSource)}.md`
}

export type MapWriteResult = { ok: true; map: string; source: string; chars: number } | { ok: false; error: string }

export type MapReadResult =
  | { exists: false; source?: string; error?: string }
  | { exists: true; source: string; name?: string; made: string; stale: boolean; reason?: string; map: string }

export interface MapListed {
  source: string
  /** a map of an attachment: the file's name (the source is its key) */
  name?: string
  made: string
  stale: boolean
  chars: number
}

// ── maps of attachments: kept in the chat, as artifacts are ──────────────────────────────────────────────────────────

/**
 * A long file attached to a message has no folder to keep a map in, so its map is kept in the chat itself: it goes with
 * the chat in a backup and an export, and goes when the chat is deleted. It is there for what a long chat loses: when the
 * start of the chat is compacted, the document is only a preview of its first lines, and the map is how the model gets
 * its shape back. An attachment does not change, so its map is never stale.
 */
export const ChatMapSchema = z.object({
  /** the FILE_KEY of the attachment */
  key: z.string(),
  name: z.string(),
  map: z.string(),
  madeAt: z.number(),
})
export type ChatMap = z.infer<typeof ChatMapSchema>
export const CHAT_MAPS_MAX = 20

/** The attachments of a chat, by the FILE_KEY the model sees in the attachment block, with their names */
export function attachmentKeysOf(messages: Message[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of messages) {
    for (const f of m.files ?? []) {
      const key =
        f.ragMode === 'session-retrieval'
          ? f.sessionAttachmentId
            ? `session-attachment:${f.sessionAttachmentId}`
            : (f.storageKey ?? f.id)
          : f.storageKey
            ? f.storageKey
            : f.localPath
              ? `local:${f.localPath}`
              : null
      if (key) out.set(key, f.name)
    }
    for (const l of m.links ?? []) if (l.storageKey) out.set(l.storageKey, l.title)
  }
  return out
}

/** The key of the attachment a `source` names: its FILE_KEY, or its name when that is the name of just one attachment */
export function attachmentKeyFor(source: string, attachments: Map<string, string>): string | null {
  if (attachments.has(source)) return source
  const named = [...attachments.entries()].filter(([, name]) => name === source)
  return named.length === 1 ? named[0][0] : null
}

export function cleanChatMaps(raw: unknown): ChatMap[] {
  if (!Array.isArray(raw)) return []
  const out: ChatMap[] = []
  for (const item of raw) {
    const parsed = ChatMapSchema.safeParse(item)
    if (parsed.success && parsed.data.map.trim() && !out.some((m) => m.key === parsed.data.key)) out.push(parsed.data)
  }
  return out.slice(-CHAT_MAPS_MAX)
}
