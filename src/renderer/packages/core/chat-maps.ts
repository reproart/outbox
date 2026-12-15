import { CHAT_MAPS_MAX, type ChatMap, cleanChatMaps, MAP_MAX_CHARS } from '@shared/doc-maps'
import { getSession, updateSession } from '@/stores/chatStore'

/** The maps of the attachments of a chat, kept in the chat (see shared/doc-maps.ts) */

export async function getChatMaps(sessionId: string): Promise<ChatMap[]> {
  return cleanChatMaps((await getSession(sessionId))?.docMaps)
}

export async function putChatMap(
  sessionId: string,
  key: string,
  name: string,
  map: string,
  now = Date.now()
): Promise<{ ok: true; chars: number } | { ok: false; error: string }> {
  const text = map.trim()
  if (!text) return { ok: false, error: 'The map is empty.' }
  if (text.length > MAP_MAX_CHARS) {
    return {
      ok: false,
      error: `The map is too long (${text.length} characters; at most ${MAP_MAX_CHARS}). A map is a few lines for each part, not a copy of the document.`,
    }
  }
  let result: { ok: true; chars: number } | { ok: false; error: string } = {
    ok: false,
    error: 'The chat was not found.',
  }
  await updateSession(sessionId, (session) => {
    if (!session) return session as never
    const others = cleanChatMaps(session.docMaps).filter((m) => m.key !== key)
    result = { ok: true, chars: text.length }
    return { ...session, docMaps: [...others, { key, name, map: text, madeAt: now }].slice(-CHAT_MAPS_MAX) }
  })
  return result
}
