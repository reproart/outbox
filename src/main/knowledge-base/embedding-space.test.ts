// @vitest-environment node
import { type Client, createClient } from '@libsql/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_EMBEDDING_MODEL_STRING, LOCAL_EMBEDDING_SPACE } from '../../shared/local-embeddings'

vi.mock('../util', () => ({ getLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))

import { reindexForNewEmbeddingSpace } from './embedding-space'

let db: Client
const table = (name: string) =>
  `CREATE TABLE ${name} (id INTEGER PRIMARY KEY, vector_id TEXT UNIQUE NOT NULL, embedding BLOB, metadata TEXT DEFAULT '{}')`
const vectors = async (name: string) =>
  (await db.execute(`SELECT metadata FROM ${name}`)).rows.map((r) => JSON.parse(String(r.metadata)).fileId as number)
const file = async (id: number) =>
  (await db.execute({ sql: 'SELECT * FROM kb_file WHERE id = ?', args: [id] })).rows[0] as Record<string, unknown>

beforeEach(async () => {
  db = createClient({ url: ':memory:' })
  await db.batch([
    'CREATE TABLE knowledge_base (id INTEGER PRIMARY KEY, embedding_model TEXT NOT NULL)',
    `CREATE TABLE kb_file (id INTEGER PRIMARY KEY, kb_id INTEGER, status TEXT, error TEXT, chunk_count INTEGER DEFAULT 0,
       total_chunks INTEGER DEFAULT 0, processing_started_at TEXT, reindexing INTEGER DEFAULT 0)`,
    table('kb_1'),
    table('kb_1_stage'),
    table('kb_2'),
    `INSERT INTO knowledge_base VALUES (1, '${LOCAL_EMBEDDING_MODEL_STRING}'), (2, 'openai:text-embedding-3-small')`,
    `INSERT INTO kb_file (id, kb_id, status, chunk_count, total_chunks) VALUES
       (10, 1, 'done', 5, 5), (11, 1, 'paused', 3, 9), (12, 1, 'processing', 2, 9), (13, 1, 'failed', 0, 0), (20, 2, 'done', 4, 4)`,
  ])
  for (const [name, fileId] of [
    ['kb_1', 10],
    ['kb_1', 11],
    ['kb_1', 12],
    ['kb_1_stage', 12],
    ['kb_2', 20],
  ] as const) {
    await db.execute({
      sql: `INSERT INTO ${name} (vector_id, embedding, metadata) VALUES (?, x'00', ?)`,
      args: [`${name}-${fileId}`, JSON.stringify({ fileId })],
    })
  }
})

describe('reindexForNewEmbeddingSpace', () => {
  it('queues every file of the built-in model for a re-index and leaves other providers alone', async () => {
    expect(await reindexForNewEmbeddingSpace(db)).toBe(4)
    expect(await file(10)).toMatchObject({ status: 'pending', reindexing: 1, chunk_count: 0, total_chunks: 0 })
    expect(await file(20)).toMatchObject({ status: 'done', chunk_count: 4 })
    expect((await db.execute('PRAGMA user_version')).rows[0].user_version).toBe(LOCAL_EMBEDDING_SPACE)
  })

  it('keeps old vectors of a searchable file until the new ones swap in, and drops the rest', async () => {
    await reindexForNewEmbeddingSpace(db)
    expect((await vectors('kb_1')).sort()).toEqual([10, 11]) // done + paused keep theirs; 12 (half-indexed) has none
    expect(await vectors('kb_1_stage')).toEqual([])
    expect(await vectors('kb_2')).toEqual([20])
  })

  it('keeps a paused file paused and starts a half-indexed one from nothing', async () => {
    await reindexForNewEmbeddingSpace(db)
    expect(await file(11)).toMatchObject({ status: 'paused', reindexing: 1 })
    expect(await file(12)).toMatchObject({ status: 'pending', reindexing: 0, chunk_count: 0 })
    expect(await file(13)).toMatchObject({ status: 'pending', reindexing: 0 })
  })

  it('does nothing the second time', async () => {
    await reindexForNewEmbeddingSpace(db)
    await db.execute("UPDATE kb_file SET status = 'done', reindexing = 0")
    expect(await reindexForNewEmbeddingSpace(db)).toBe(0)
    expect(await file(10)).toMatchObject({ status: 'done', reindexing: 0 })
  })
})
