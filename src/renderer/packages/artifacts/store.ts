import {
  ARTIFACTS_MAX,
  type Artifact,
  type ArtifactEdit,
  type ArtifactKind,
  type ArtifactResult,
  applyArtifactEdits,
  currentVersion,
  makeArtifact,
  withNewVersion,
} from '@shared/artifacts'
import { getSession, updateSession } from '@/stores/chatStore'

/** The artifacts of a chat, kept in the chat itself (see shared/artifacts.ts) */

export async function listArtifacts(sessionId: string): Promise<Artifact[]> {
  return (await getSession(sessionId))?.artifacts ?? []
}

function newId(taken: Artifact[]): string {
  for (;;) {
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 8)
    if (!taken.some((a) => a.id === id)) return id
  }
}

export async function createArtifact(
  sessionId: string,
  input: { title: string; kind: ArtifactKind; content: string }
): Promise<ArtifactResult<Artifact>> {
  let result: ArtifactResult<Artifact> = { ok: false, message: 'The chat was not found.' }
  await updateSession(sessionId, (session) => {
    if (!session) return session as never
    const list = session.artifacts ?? []
    if (list.length >= ARTIFACTS_MAX) {
      result = { ok: false, message: `This chat already has ${ARTIFACTS_MAX} artifacts: change one of them.` }
      return session
    }
    const made = makeArtifact(input, Date.now(), newId(list))
    result = made
    return made.ok ? { ...session, artifacts: [...list, made.value] } : session
  })
  return result
}

/** `edits` change the current version by replacements; `content` replaces it whole; one of the two */
export async function changeArtifact(
  sessionId: string,
  id: string,
  change: { edits?: ArtifactEdit[]; content?: string; note?: string }
): Promise<ArtifactResult<Artifact>> {
  let result: ArtifactResult<Artifact> = { ok: false, message: 'The chat was not found.' }
  await updateSession(sessionId, (session) => {
    if (!session) return session as never
    const list = session.artifacts ?? []
    const found = list.find((a) => a.id === id)
    if (!found) {
      result = { ok: false, message: `No artifact with id ${id}. Use artifact_read without an id to see the list.` }
      return session
    }
    const base = currentVersion(found).content
    const next = change.edits?.length
      ? applyArtifactEdits(base, change.edits)
      : change.content !== undefined
        ? change.content.trim()
          ? ({ ok: true, value: change.content } as const)
          : ({ ok: false, message: 'The content is empty.' } as const)
        : ({ ok: false, message: 'Give edits (small replacements) or the whole new content.' } as const)
    if (!next.ok) {
      result = next
      return session
    }
    const updated = withNewVersion(found, next.value, Date.now(), change.note)
    result = { ok: true, value: updated }
    return { ...session, artifacts: list.map((a) => (a.id === id ? updated : a)) }
  })
  return result
}
