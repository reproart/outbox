import type { Client } from '@libsql/client'
import { LOCAL_EMBEDDING_MODEL_STRING, LOCAL_EMBEDDING_SPACE } from '../../shared/local-embeddings'
import { getLogger } from '../util'
import { deleteFileVectors, deleteStaged, type VectorDb } from './vector-swap'

const log = getLogger('knowledge-base:embedding-space')

/**
 * Knowledge bases made by the built-in model keep vectors of one "embedding space" (LOCAL_EMBEDDING_SPACE).
 * When the model starts giving other vectors for the same text, every file of those bases is indexed again:
 * a searchable file keeps its old vectors until the new ones are ready (the swap of a re-index), the rest start from nothing.
 * The version lives in the database's `user_version`, which nothing else here uses. Returns the number of files queued.
 */
export async function reindexForNewEmbeddingSpace(db: Client): Promise<number> {
  const version = Number((await db.execute('PRAGMA user_version')).rows[0]?.user_version ?? 0)
  if (version >= LOCAL_EMBEDDING_SPACE) return 0
  const files = await db.execute({
    sql: `SELECT f.id, f.kb_id, f.status FROM kb_file f JOIN knowledge_base kb ON kb.id = f.kb_id WHERE kb.embedding_model = ?`,
    args: [LOCAL_EMBEDDING_MODEL_STRING],
  })
  let queued = 0
  for (const file of files.rows) {
    const id = Number(file.id)
    const kbId = Number(file.kb_id)
    const status = String(file.status)
    const searchable = status === 'done' || status === 'paused'
    if (searchable) await deleteStaged(db as VectorDb, kbId, id)
    else await deleteFileVectors(db as VectorDb, kbId, id)
    await db.execute({
      sql: `UPDATE kb_file SET status = ?, error = NULL, chunk_count = 0, total_chunks = 0, processing_started_at = NULL, reindexing = ?
            WHERE id = ?`,
      // a paused file stays paused: the user stopped it on purpose
      args: [status === 'paused' ? 'paused' : 'pending', searchable ? 1 : 0, id],
    })
    queued++
  }
  // PRAGMA can't bind the value; it is this file's own integer constant
  await db.execute(`PRAGMA user_version = ${LOCAL_EMBEDDING_SPACE}`)
  if (queued > 0)
    log.info(`[KB] embedding space ${version} → ${LOCAL_EMBEDDING_SPACE}: ${queued} files queued for re-indexing`)
  return queued
}
