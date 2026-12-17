import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir() } }))
vi.mock('../store-node', () => ({ getSettings: () => ({}) }))

const { cosine, float16ToFloat32, float32ToFloat16, normalizeForModel, spPrefix, StaticModel } = await import(
  './model2vec'
)
const { convertSafetensorsToF16, extractScores, extractVocab } = await import('./index')

/** Concatenates into a plain Uint8Array: the pinned @types/node 20 Buffer doesn't type-check as one on TS 5.9 */
function bytes(...parts: Buffer[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

describe('spPrefix', () => {
  it('collapses whitespace into ▁ like sentencepiece', () => {
    expect(spPrefix('hello world')).toBe('▁hello▁world')
    expect(spPrefix('  hello  \t\n world  ')).toBe('▁hello▁world▁')
    expect(spPrefix('дневник памяти')).toBe('▁дневник▁памяти')
    expect(spPrefix('')).toBe('')
    expect(spPrefix('a﻿b')).toBe('▁a﻿b') // Go does not treat U+FEFF as space
  })
})

describe('float16', () => {
  it('round-trips representable values and rounds to nearest even', () => {
    for (const v of [0, 1, -1, 0.5, 2, 65504, -65504, 0.000061035156]) {
      expect(float16ToFloat32(float32ToFloat16(v))).toBe(Math.fround(v))
    }
    expect(float32ToFloat16(1e6)).toBe(0x7c00) // overflow → +Inf
    expect(float16ToFloat32(float32ToFloat16(0.1))).toBeCloseTo(0.1, 3)
    expect(float32ToFloat16(1 + 2 ** -11)).toBe(float32ToFloat16(1)) // tie → even
  })
})

function tinyModel(dtype: 'f16' | 'f32') {
  const vocab = new Map([
    ['▁hello', 0],
    ['▁hel', 1],
    ['lo', 2],
    ['▁world', 3],
  ])
  const dim = 2
  const rows = [
    [1, 0],
    [0, 1],
    [0, 1],
    [1, 1],
  ]
  const head = Buffer.alloc(16)
  head.set([0x4d, 0x32, 0x56, 0x00, 1, dtype === 'f16' ? 1 : 0, 0, 0])
  head.writeUInt32LE(rows.length, 8)
  head.writeUInt32LE(dim, 12)
  const body = Buffer.alloc(rows.length * dim * (dtype === 'f16' ? 2 : 4))
  rows.flat().forEach((v, i) => {
    if (dtype === 'f16') body.writeUInt16LE(float32ToFloat16(v), i * 2)
    else body.writeFloatLE(v, i * 4)
  })
  return StaticModel.fromBuffers(vocab, Buffer.from(bytes(head, body).buffer))
}

/** A model with the given vocabulary (token → row) and a 2-d embedding per row (content irrelevant here). */
function vocabModel(tokens: string[]) {
  const vocab = new Map(tokens.map((t, i) => [t, i]))
  const head = Buffer.alloc(16)
  head.set([0x4d, 0x32, 0x56, 0x00, 1, 0, 0, 0]) // f32
  head.writeUInt32LE(tokens.length, 8)
  head.writeUInt32LE(2, 12)
  const body = Buffer.alloc(tokens.length * 2 * 4)
  tokens.forEach((_, i) => {
    body.writeFloatLE(i + 1, i * 8)
    body.writeFloatLE(1, i * 8 + 4)
  })
  return StaticModel.fromBuffers(vocab, Buffer.from(bytes(head, body).buffer))
}

describe('tokenize: word cache', () => {
  // Words are independent here: every token holds ▁ only at its start.
  const tokens = [
    '▁',
    '▁hel',
    '▁hello',
    '▁world',
    '▁wor',
    'ld',
    'lo',
    'h',
    'e',
    'l',
    'o',
    'w',
    'r',
    'd',
    ',',
    '.',
    '▁а',
    'б',
    'в',
  ]

  it('gives exactly the plain greedy result, on random texts too', () => {
    const m = vocabModel(tokens)
    // a seeded generator: the same texts on every run
    let seed = 12345
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed / 0x7fffffff
    }
    const alphabet = ['▁', 'h', 'e', 'l', 'o', 'w', 'r', 'd', ',', '.', 'а', 'б', 'в', 'x', 'ё']
    for (let n = 0; n < 500; n++) {
      const len = Math.floor(rand() * 40)
      let text = ''
      for (let i = 0; i < len; i++) text += alphabet[Math.floor(rand() * alphabet.length)]
      expect(m.tokenize(text)).toEqual(m.tokenizeGreedy(text))
    }
    expect(m.tokenize('▁hello▁world▁hello')).toEqual(m.tokenizeGreedy('▁hello▁world▁hello'))
    expect(m.tokenize('')).toEqual([])
  })

  it('does not change what encode returns', () => {
    const m = vocabModel(tokens)
    const first = Array.from(m.encode('hello world, hello'))
    expect(Array.from(m.encode('hello world, hello'))).toEqual(first) // second call is served from the cache
  })

  it('falls back to the plain walk when a token has ▁ inside (a word boundary can be crossed)', () => {
    const m = vocabModel(['▁a', '▁a▁b', '▁b'])
    // whole-string greedy prefers the token that spans the boundary; a per-word split would not
    expect(m.tokenizeGreedy('▁a▁b')).toEqual([1])
    expect(m.tokenize('▁a▁b')).toEqual([1])
  })
})

describe('normalizeForModel', () => {
  it('does what the model tokenizer does before Unigram', () => {
    expect(normalizeForModel('Привет, мир! Это тест.')).toBe('Привет , мир ! Это тест .')
    expect(normalizeForModel('  a   b\t\nc  ')).toBe('a b c')
    expect(normalizeForModel('ＦＵＬＬ ｔｅｘｔ １２３')).toBe('FULL text 123') // NFKC
    expect(normalizeForModel('ﬁnancial ﬂow')).toBe('financial flow')
    // a decomposed "й" (what macOS file names can hold) equals the composed one
    expect(normalizeForModel('Йога'.normalize('NFD'))).toBe(normalizeForModel('Йога'))
    expect(normalizeForModel('a/b?c=d')).toBe('a / b ? c = d')
    expect(normalizeForModel('   ')).toBe('')
  })
})

/** A model with token scores, 2-d embeddings whose rows are given */
function scoredModel(tokens: [string, number][]) {
  const vocab = new Map(tokens.map(([t], i) => [t, i]))
  const head = Buffer.alloc(16)
  head.set([0x4d, 0x32, 0x56, 0x00, 1, 0, 0, 0])
  head.writeUInt32LE(tokens.length, 8)
  head.writeUInt32LE(2, 12)
  const body = Buffer.alloc(tokens.length * 2 * 4)
  tokens.forEach((_, i) => {
    body.writeFloatLE(i + 1, i * 8)
    body.writeFloatLE(1, i * 8 + 4)
  })
  return StaticModel.fromBuffers(
    vocab,
    Buffer.from(bytes(head, body).buffer),
    Float32Array.from(tokens.map(([, s]) => s))
  )
}

describe('Unigram tokenizer (with scores)', () => {
  const tokens: [string, number][] = [
    ['<unk>', 0],
    ['▁ab', -5],
    ['▁a', -1],
    ['b', -1],
    ['▁c', -2],
    ['▁', -3],
  ]

  it('takes the best-scoring segmentation, not the longest match', () => {
    const m = scoredModel(tokens)
    // "▁ab" would be the longest match; ▁a + b scores -2 against -5
    expect(m.tokenizeText('ab')).toEqual([2, 3])
    // the same vocabulary without scores keeps the old greedy result
    const greedy = StaticModel.fromBuffers(
      new Map(tokens.map(([t], i) => [t, i])),
      (() => {
        const head = Buffer.alloc(16)
        head.set([0x4d, 0x32, 0x56, 0x00, 1, 0, 0, 0])
        head.writeUInt32LE(tokens.length, 8)
        head.writeUInt32LE(2, 12)
        return Buffer.from(bytes(head, Buffer.alloc(tokens.length * 8)).buffer)
      })()
    )
    expect(greedy.exactTokenizer).toBe(false)
    expect(greedy.tokenizeText('ab')).toEqual([1])
    expect(m.exactTokenizer).toBe(true)
  })

  it('reads only the first 512 tokens, unknown ones counted, like the reference model', () => {
    const m = scoredModel(tokens)
    // "▁c" is 1 token per word: 600 words give 600 tokens, 512 are kept
    expect(m.tokenizeText(Array(600).fill('c').join(' '))).toHaveLength(512)
    expect(m.tokenizeText(Array(512).fill('c').join(' '))).toHaveLength(512)
    expect(m.tokenizeText(Array(511).fill('c').join(' '))).toHaveLength(511)
    // an unknown character takes a place among the 512 (the reference cuts first and drops the unknown after)
    expect(m.tokenizeText(`ёё ${Array(600).fill('c').join(' ')}`)).toHaveLength(510)
    // the tail beyond the limit does not change the vector
    const head = Array(512).fill('c').join(' ')
    expect(Array.from(m.encode(`${head} ab ab ab`))).toEqual(Array.from(m.encode(head)))
  })

  it('drops characters the vocabulary does not cover, and normalizes first', () => {
    const m = scoredModel(tokens)
    expect(m.tokenizeText('ab ёё c')).toEqual([2, 3, 5, 4]) // ёё → unknown, dropped; the lone ▁ stays a token
    expect(m.tokenizeText('')).toEqual([])
    expect(Array.from(m.encode('')).every((x) => x === 0)).toBe(true)
  })

  it('rejects a scores file that does not fit the vocabulary', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'm2v-scores-'))
    try {
      await writeFile(path.join(dir, 'vocab.json'), JSON.stringify({ '▁a': 0, b: 1 }))
      const head = Buffer.alloc(16)
      head.set([0x4d, 0x32, 0x56, 0x00, 1, 0, 0, 0])
      head.writeUInt32LE(2, 8)
      head.writeUInt32LE(2, 12)
      await writeFile(path.join(dir, 'embeddings.bin'), bytes(head, Buffer.alloc(16)))
      await writeFile(path.join(dir, 'scores.bin'), new Uint8Array(4)) // one score for two tokens
      await expect(StaticModel.load(dir)).rejects.toThrow(/scores/)
      await writeFile(path.join(dir, 'scores.bin'), new Uint8Array(8))
      expect((await StaticModel.load(dir)).exactTokenizer).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('reads the scores out of tokenizer.json in vocabulary order', () => {
    const json = JSON.stringify({
      model: {
        vocab: [
          ['<unk>', 0],
          ['▁a', -1.5],
          ['b', -2.25],
        ],
      },
    })
    expect(Array.from(new Float32Array(extractScores(json).buffer))).toEqual([0, -1.5, -2.25])
    expect(() => extractScores(JSON.stringify({ model: { vocab: { a: 0 } } }))).toThrow(/scores/)
  })
})

describe('StaticModel', () => {
  it('tokenizes greedily by longest match and skips unknown characters', () => {
    const m = tinyModel('f16')
    expect(m.tokenize('▁hello')).toEqual([0])
    expect(m.tokenize('▁hellx')).toEqual([1]) // "▁hel", then "l" and "x" unknown
    expect(m.tokenize('▁hello▁world')).toEqual([0, 3])
  })

  it('mean-pools and normalizes; f16 and f32 files agree', () => {
    for (const dtype of ['f16', 'f32'] as const) {
      const v = tinyModel(dtype).encode('hello world') // [1,0] + [1,1] → [1, 0.5] / norm
      expect(v[0]).toBeCloseTo(2 / Math.sqrt(5), 6)
      expect(v[1]).toBeCloseTo(1 / Math.sqrt(5), 6)
    }
    expect(Array.from(tinyModel('f16').encode('???'))).toEqual([0, 0])
    expect(cosine([1, 0], [0, 1])).toBe(0)
  })

  it('rejects a vocabulary that does not match the matrix', () => {
    const data = Buffer.alloc(16)
    data.set([0x4d, 0x32, 0x56, 0x00, 1, 1, 0, 0])
    data.writeUInt32LE(5, 8)
    data.writeUInt32LE(2, 12)
    expect(() => StaticModel.fromBuffers(new Map([['a', 0]]), data)).toThrow(/vocab size mismatch/)
  })
})

describe('model download conversion', () => {
  it('extracts Unigram and WordPiece vocabularies', () => {
    expect(
      extractVocab(
        JSON.stringify({
          model: {
            vocab: [
              ['▁a', -1],
              ['b', -2],
            ],
          },
        })
      )
    ).toEqual({ '▁a': 0, b: 1 })
    expect(extractVocab(JSON.stringify({ model: { vocab: { a: 0, b: 1 } } }))).toEqual({ a: 0, b: 1 })
    expect(() => extractVocab('{}')).toThrow()
  })

  it('converts the safetensors F32 matrix into a loadable f16 embeddings.bin', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'm2v-'))
    try {
      const rows = 3
      const dim = 2
      const values = [0.5, -0.25, 1, 0, -1, 0.125]
      const header = Buffer.from(
        JSON.stringify({ embeddings: { dtype: 'F32', shape: [rows, dim], data_offsets: [0, rows * dim * 4] } })
      )
      const len = Buffer.alloc(8)
      len.writeBigUInt64LE(BigInt(header.length))
      const data = Buffer.alloc(rows * dim * 4)
      values.forEach((v, i) => data.writeFloatLE(v, i * 4))
      await writeFile(path.join(dir, 'model.safetensors'), bytes(len, header, data))
      await convertSafetensorsToF16(path.join(dir, 'model.safetensors'), path.join(dir, 'embeddings.bin'), rows)
      const out = await readFile(path.join(dir, 'embeddings.bin'))
      expect(out.length).toBe(16 + rows * dim * 2)
      const model = StaticModel.fromBuffers(
        new Map([
          ['▁a', 0],
          ['▁b', 1],
          ['▁c', 2],
        ]),
        out
      )
      expect(model.dim).toBe(2)
      const v = model.encode('a')
      expect(v[0]).toBeCloseTo(0.5 / Math.hypot(0.5, 0.25), 3)
      await expect(
        convertSafetensorsToF16(path.join(dir, 'model.safetensors'), path.join(dir, 'x.bin'), rows + 1)
      ).rejects.toThrow(/rows/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('verifyDownload', () => {
  it('accepts the expected file and rejects anything else', async () => {
    const { verifyDownload } = await import('./index')
    const file = path.join(os.tmpdir(), `rebox-sha-${process.pid}.bin`)
    await writeFile(file, 'hello')
    const sha = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'
    await expect(verifyDownload(file, sha)).resolves.toBeUndefined()
    await expect(verifyDownload(file, sha.replace('2', '3'))).rejects.toThrow(/checksum mismatch/)
    await rm(file)
  })
})
