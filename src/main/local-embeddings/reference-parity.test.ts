import { readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'

/**
 * The built-in model must give the vectors model2vec's own Python library gives (reference-vectors.json,
 * made by scripts/reference-embeddings.py): that is what lets an index built here be searched with the
 * Python library, and the other way round. Needs the model (about 250 MB), like golden-embeddings.test.ts:
 * installed in the app, or in RAG_GOLDEN_MODEL_HOME (a folder with models/<id>/), or RAG_GOLDEN_DOWNLOAD=1.
 * An install from before scores.bin existed keeps the old greedy tokenizer: the test says so and skips.
 */

const home = vi.hoisted(
  () => process.env.RAG_GOLDEN_MODEL_HOME ?? `${process.env.TMPDIR ?? '/tmp'}/rebox-rag-golden-home`
)
vi.mock('electron', () => ({ app: { getPath: () => home } }))
vi.mock('../store-node', () => ({ getSettings: () => ({}) }))

const embeddings = await import('./index')
const { cosine } = await import('./model2vec')

const fixture = JSON.parse(readFileSync(path.join(__dirname, 'reference-vectors.json'), 'utf8')) as {
  text: string
  vector: number[]
}[]

const longFixture = JSON.parse(readFileSync(path.join(__dirname, 'reference-vectors-long.json'), 'utf8')) as {
  text: string
  vector: number[]
}[]

let ready = false
beforeAll(
  async () => {
    ready = await embeddings.isLocalEmbeddingInstalled()
    if (!ready && process.env.RAG_GOLDEN_DOWNLOAD === '1') {
      await embeddings.downloadModel()
      ready = await embeddings.isLocalEmbeddingInstalled()
    }
    if (!ready) console.warn(`reference parity skipped: no model in ${home} (RAG_GOLDEN_DOWNLOAD=1 fetches it)`)
  },
  15 * 60 * 1000
)

describe('reference parity', () => {
  it('matches the Python library on every fixture text', async (ctx) => {
    if (!ready) return ctx.skip()
    const model = await embeddings.getLocalModel()
    if (!model.exactTokenizer) {
      console.warn('reference parity skipped: this install has no scores.bin (reinstall the model to get it)')
      return ctx.skip()
    }
    const worst = fixture
      .map(({ text, vector }) => ({ text, cos: cosine(model.encode(text), vector) }))
      .sort((a, b) => a.cos - b.cos)[0]
    // float16 storage costs a few 1e-7; a different token would cost far more
    expect(worst.cos, `worst: ${JSON.stringify(worst.text)}`).toBeGreaterThan(0.9999)
  }, 120_000)

  it('matches it on long texts too: the reference keeps the first 512 tokens of a text and no more', async (ctx) => {
    if (!ready) return ctx.skip()
    const model = await embeddings.getLocalModel()
    if (!model.exactTokenizer) return ctx.skip()
    const results = longFixture.map(({ text, vector }) => ({
      text: `${text.slice(0, 40)}… (${text.length} characters)`,
      cos: cosine(model.encode(text), vector),
    }))
    const worst = [...results].sort((a, b) => a.cos - b.cos)[0]
    expect(
      worst.cos,
      `worst: ${JSON.stringify(worst)}; all: ${JSON.stringify(results.map((r) => r.cos.toFixed(5)))}`
    ).toBeGreaterThan(0.9999)
  }, 120_000)
})
