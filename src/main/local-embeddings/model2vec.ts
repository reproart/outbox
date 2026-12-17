import { readFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * model2vec static embeddings in pure TypeScript — no neural network, no provider:
 *
 *   encode(text) = sentencepiece-prefix(text) → greedy longest-match tokens
 *                  → lookup(token → vector) → mean pool → L2 normalize
 *
 * Port of go_proxy_min's internal/semantic (model.go, trie.go, spprefix.go) and the
 * same on-disk format, so a model folder prepared for the proxy works here as is:
 *   vocab.json      — {"token": rowIndex}
 *   embeddings.bin  — "M2V\0" v1 header (version, dtype 0=f32/1=f16, vocab, dim) + row-major matrix
 *                     (legacy: uint32 vocab, uint32 dim, raw f32)
 *
 * The matrix is kept as float16 (Uint16Array, ~256 MB for potion-multilingual-128M)
 * and widened per lookup through a 64K table, instead of the 512 MB a float32 copy takes.
 */

const MAGIC = [0x4d, 0x32, 0x56, 0x00] // "M2V\0"
const DTYPE_F32 = 0
const DTYPE_F16 = 1

export const VOCAB_FILE = 'vocab.json'
export const EMBEDDINGS_FILE = 'embeddings.bin'
/**
 * Optional: the Unigram log-probability of every token (float32, little-endian, one per vocab row, from
 * tokenizer.json). With it the model tokenizes exactly like model2vec's reference implementation
 * (NFKC + spaced punctuation + Viterbi over these scores, unknown characters dropped), so its vectors
 * match the Python library's. Without it (a folder from go_proxy_min, or an install from before this
 * file existed) the model keeps the greedy longest-match walk and its old vectors.
 */
export const SCORES_FILE = 'scores.bin'
/** The reference model reads only the first 512 tokens of a text (`max_length` in its config) */
export const MAX_TOKENS = 512
const UNK_TOKEN = '<unk>'
/** HF Unigram: tokens missing from the vocabulary get this much below the lowest score */
const UNK_PENALTY = 10
const PUNCTUATION = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g

/** Distinct words remembered by the tokenizer; natural text repeats a small set of words, so this stays small. */
const WORD_CACHE_LIMIT = 100_000

let f16Table: Float32Array | null = null

/** All 65536 half-precision values as float32 (IEEE 754), built once. */
function getF16Table(): Float32Array {
  if (f16Table) return f16Table
  const table = new Float32Array(65536)
  for (let h = 0; h < 65536; h++) table[h] = float16ToFloat32(h)
  f16Table = table
  return table
}

export function float16ToFloat32(h: number): number {
  const sign = h & 0x8000 ? -1 : 1
  const exp = (h >> 10) & 0x1f
  const frac = h & 0x3ff
  if (exp === 0) return sign * 2 ** -14 * (frac / 1024)
  if (exp === 0x1f) return frac ? Number.NaN : sign * Number.POSITIVE_INFINITY
  return sign * 2 ** (exp - 15) * (1 + frac / 1024)
}

const convF32 = new Float32Array(1)
const convU32 = new Uint32Array(convF32.buffer)

/** Rounds to nearest even, like the proxy's float32to16. */
export function float32ToFloat16(value: number): number {
  convF32[0] = value
  return float32BitsToFloat16(convU32[0])
}

/** Same, from the raw IEEE 754 bits of a float32 (no allocation — used for bulk conversion). */
export function float32BitsToFloat16(bits: number): number {
  const sign = (bits >>> 16) & 0x8000
  const exp = (bits >>> 23) & 0xff
  let frac = bits & 0x7fffff
  if (exp === 0xff) return sign | 0x7c00 | (frac ? 0x200 : 0) // Inf / NaN
  const e = exp - 127 + 15
  if (e >= 0x1f) return sign | 0x7c00 // overflow → Inf
  if (e <= 0) {
    if (e < -10) return sign // underflow → ±0
    frac |= 0x800000
    const shift = 14 - e
    let half = frac >> shift
    const rem = frac & ((1 << shift) - 1)
    const mid = 1 << (shift - 1)
    if (rem > mid || (rem === mid && half & 1)) half++
    return sign | half
  }
  let half = (e << 10) | (frac >> 13)
  const rem = frac & 0x1fff
  if (rem > 0x1000 || (rem === 0x1000 && half & 1)) half++ // may carry into the exponent: still correct
  return sign | half
}

/** "hello  world" → "▁hello▁world": collapse whitespace runs into ▁, prepend ▁. */
export function spPrefix(text: string): string {
  if (!text) return ''
  const trimmed = text.replace(/^[ \t\n\r]+/, '')
  let out = '▁'
  let inSpace = false
  for (const ch of trimmed) {
    if (isGoSpace(ch)) {
      if (!inSpace) {
        out += '▁'
        inSpace = true
      }
    } else {
      out += ch
      inSpace = false
    }
  }
  return out
}

/** Go's unicode.IsSpace: JS \s minus U+FEFF, plus U+0085 — keeps tokens identical to the proxy. */
function isGoSpace(ch: string): boolean {
  return ch === '\u0085' || (ch !== '\ufeff' && /\s/u.test(ch))
}

/**
 * What the model's own tokenizer does to a text before Unigram: NFKC, ASCII punctuation set off with
 * spaces, whitespace collapsed and trimmed (the normalizer in its tokenizer.json).
 */
export function normalizeForModel(text: string): string {
  return text.normalize('NFKC').replace(PUNCTUATION, ' $& ').replace(/\s+/gu, ' ').trim()
}

export class StaticModel {
  readonly dim: number
  readonly vocabSize: number
  private readonly vocab: Map<string, number>
  /** longest token (in code points) for each first code point — bounds the greedy search */
  private readonly maxLenByFirst: Map<string, number>
  private readonly f16?: Uint16Array
  private readonly f32?: Float32Array
  /**
   * True when no token holds ▁ after its first character. Then greedy matching never crosses a word
   * boundary, so a text can be tokenized word by word with the same result as in one go (and the
   * words cached). Checked per model: a vocabulary with tokens like "a▁b" falls back to the plain walk.
   */
  private readonly wordsAreIndependent: boolean
  private readonly wordCache = new Map<string, number[]>()
  /** the same for the Unigram path: a word has different tokens there, so it gets its own cache */
  private readonly unigramWordCache = new Map<string, number[]>()
  /** Unigram scores per token row; when present the model tokenizes like the reference (see SCORES_FILE) */
  private readonly scores?: Float32Array
  private readonly unkId: number
  private readonly unkScore: number

  private constructor(
    vocab: Map<string, number>,
    dim: number,
    matrix: { f16?: Uint16Array; f32?: Float32Array },
    scores?: Float32Array
  ) {
    this.vocab = vocab
    this.vocabSize = vocab.size
    this.dim = dim
    this.f16 = matrix.f16
    this.f32 = matrix.f32
    this.scores = scores
    this.unkId = vocab.get(UNK_TOKEN) ?? -1
    let lowest = 0
    if (scores) for (let i = 0; i < scores.length; i++) if (scores[i] < lowest) lowest = scores[i]
    this.unkScore = lowest - UNK_PENALTY
    this.maxLenByFirst = new Map()
    let independent = true
    for (const token of vocab.keys()) {
      const chars = Array.from(token)
      const first = chars[0]
      if (first === undefined) continue
      if ((this.maxLenByFirst.get(first) ?? 0) < chars.length) this.maxLenByFirst.set(first, chars.length)
      if (independent && token.indexOf('▁', first.length) !== -1) independent = false
    }
    this.wordsAreIndependent = independent
  }

  static async load(dir: string): Promise<StaticModel> {
    const vocabJson = JSON.parse(await readFile(path.join(dir, VOCAB_FILE), 'utf8')) as Record<string, number>
    const vocab = new Map(Object.entries(vocabJson))
    const data = await readFile(path.join(dir, EMBEDDINGS_FILE))
    const scoresFile = await readFile(path.join(dir, SCORES_FILE)).catch(() => null)
    return StaticModel.fromBuffers(vocab, data, scoresFile ? parseScores(scoresFile, vocab.size) : undefined)
  }

  /** True when this model tokenizes like the reference implementation (it has Unigram scores). */
  get exactTokenizer(): boolean {
    return this.scores !== undefined
  }

  static fromBuffers(vocab: Map<string, number>, data: Buffer, scores?: Float32Array): StaticModel {
    if (data.length < 8) throw new Error(`embeddings file too small: ${data.length} bytes`)
    const isV1 = MAGIC.every((b, i) => data[i] === b)
    if (!isV1) {
      // legacy: uint32 vocab, uint32 dim, raw float32
      const storedVocab = data.readUInt32LE(0)
      const dim = data.readUInt32LE(4)
      checkVocab(storedVocab, vocab.size)
      const expected = 8 + storedVocab * dim * 4
      if (data.length !== expected)
        throw new Error(`embeddings size mismatch: expected ${expected}, got ${data.length}`)
      return new StaticModel(vocab, dim, { f32: copyFloat32(data, 8, storedVocab * dim) }, scores)
    }
    if (data.length < 16) throw new Error('v1 embeddings file too small')
    const version = data[4]
    const dtype = data[5]
    const storedVocab = data.readUInt32LE(8)
    const dim = data.readUInt32LE(12)
    if (version !== 1) throw new Error(`unsupported embeddings version ${version}`)
    checkVocab(storedVocab, vocab.size)
    if (dtype === DTYPE_F16) {
      const expected = 16 + storedVocab * dim * 2
      if (data.length !== expected)
        throw new Error(`f16 embeddings size mismatch: expected ${expected}, got ${data.length}`)
      return new StaticModel(vocab, dim, { f16: viewUint16(data, 16, storedVocab * dim) }, scores)
    }
    if (dtype === DTYPE_F32) {
      const expected = 16 + storedVocab * dim * 4
      if (data.length !== expected)
        throw new Error(`f32 embeddings size mismatch: expected ${expected}, got ${data.length}`)
      return new StaticModel(vocab, dim, { f32: copyFloat32(data, 16, storedVocab * dim) }, scores)
    }
    throw new Error(`unsupported embeddings dtype ${dtype} (0=f32, 1=f16)`)
  }

  /**
   * Greedy longest-match tokenization over the vocabulary (same as the proxy's trie).
   * Works word by word with a cache when the vocabulary allows it (see wordsAreIndependent):
   * the result is the same as tokenizeGreedy, but a long text costs one lookup per distinct word
   * instead of a substring walk at every character (367k characters: 16 s before, 44 ms now).
   */
  tokenize(text: string): number[] {
    if (!this.wordsAreIndependent) return this.tokenizeGreedy(text)
    const ids: number[] = []
    for (const word of text.split(/(?=▁)/u)) {
      let wordIds = this.wordCache.get(word)
      if (!wordIds) {
        wordIds = this.tokenizeGreedy(word)
        if (this.wordCache.size >= WORD_CACHE_LIMIT) this.wordCache.clear()
        this.wordCache.set(word, wordIds)
      }
      for (const id of wordIds) ids.push(id)
    }
    return ids
  }

  /** The plain walk over the whole string, without the word cache. */
  tokenizeGreedy(text: string): number[] {
    const chars = Array.from(text)
    const ids: number[] = []
    let pos = 0
    while (pos < chars.length) {
      const maxLen = Math.min(this.maxLenByFirst.get(chars[pos]) ?? 0, chars.length - pos)
      let matched = 0
      for (let len = maxLen; len >= 1; len--) {
        const id = this.vocab.get(chars.slice(pos, pos + len).join(''))
        if (id !== undefined) {
          ids.push(id)
          matched = len
          break
        }
      }
      pos += matched || 1 // unknown character: skip it
    }
    return ids
  }

  /**
   * Tokens of a text the way this model reads it: with Unigram scores, the reference pipeline
   * (normalize, ▁ for spaces, Viterbi per word, unknown characters dropped); without them, the greedy walk.
   */
  tokenizeText(text: string): number[] {
    if (!this.scores) return this.tokenize(spPrefix(text))
    const normalized = normalizeForModel(text)
    if (!normalized) return []
    const ids: number[] = []
    // the reference keeps the first MAX_TOKENS tokens, unknown ones included, and drops the unknown ones after
    let seen = 0
    for (const word of `▁${normalized.replace(/ /g, '▁')}`.split(/(?=▁)/u)) {
      if (seen >= MAX_TOKENS) break
      let wordIds = this.unigramWordCache.get(word)
      if (!wordIds) {
        wordIds = this.viterbi(word)
        if (this.unigramWordCache.size >= WORD_CACHE_LIMIT) this.unigramWordCache.clear()
        this.unigramWordCache.set(word, wordIds)
      }
      for (const id of wordIds) {
        if (seen++ >= MAX_TOKENS) break
        if (id !== this.unkId) ids.push(id)
      }
    }
    return ids
  }

  /** Best segmentation of one word by total Unigram score; a character no token covers becomes the unknown token. */
  private viterbi(word: string): number[] {
    const scores = this.scores as Float32Array
    const chars = Array.from(word)
    const n = chars.length
    const best = new Float64Array(n + 1).fill(Number.NEGATIVE_INFINITY)
    const from = new Int32Array(n + 1)
    const via = new Int32Array(n + 1)
    best[0] = 0
    for (let i = 0; i < n; i++) {
      if (best[i] === Number.NEGATIVE_INFINITY) continue
      const maxLen = Math.min(this.maxLenByFirst.get(chars[i]) ?? 0, n - i)
      for (let len = 1; len <= maxLen; len++) {
        const id = this.vocab.get(chars.slice(i, i + len).join(''))
        if (id === undefined) continue
        const total = best[i] + scores[id]
        if (total > best[i + len]) {
          best[i + len] = total
          from[i + len] = i
          via[i + len] = id
        }
      }
      const unk = best[i] + this.unkScore
      if (unk > best[i + 1]) {
        best[i + 1] = unk
        from[i + 1] = i
        via[i + 1] = this.unkId
      }
    }
    const ids: number[] = []
    for (let at = n; at > 0; at = from[at]) ids.push(via[at])
    return ids.reverse()
  }

  /** Unit-length embedding; a zero vector when no token is known. */
  encode(text: string): Float32Array {
    const ids = this.tokenizeText(text)
    const sum = new Float32Array(this.dim)
    if (ids.length === 0) return sum
    const dim = this.dim
    if (this.f16) {
      const table = getF16Table()
      for (const id of ids) {
        const row = id * dim
        for (let j = 0; j < dim; j++) sum[j] += table[this.f16[row + j]]
      }
    } else if (this.f32) {
      for (const id of ids) {
        const row = id * dim
        for (let j = 0; j < dim; j++) sum[j] += this.f32[row + j]
      }
    }
    // mean pool then L2-normalize (the mean's scale cancels out, kept for parity)
    let norm = 0
    for (let j = 0; j < dim; j++) {
      sum[j] /= ids.length
      norm += sum[j] * sum[j]
    }
    norm = Math.sqrt(norm)
    if (norm > 0) for (let j = 0; j < dim; j++) sum[j] /= norm
    return sum
  }
}

function parseScores(file: Buffer, vocabSize: number): Float32Array {
  if (file.length !== vocabSize * 4) {
    throw new Error(`${SCORES_FILE} has ${file.length / 4} scores, vocab.json has ${vocabSize} tokens`)
  }
  return copyFloat32(file, 0, vocabSize)
}

function checkVocab(stored: number, actual: number) {
  if (stored !== actual) throw new Error(`vocab size mismatch: embeddings has ${stored}, vocab.json has ${actual}`)
}

// x64 and arm64 are little-endian, like the file: view the bytes in place when aligned,
// otherwise copy once (Buffer slices from a pool may be unaligned).
function viewUint16(data: Buffer, offset: number, count: number): Uint16Array {
  const start = data.byteOffset + offset
  if (start % 2 === 0) return new Uint16Array(data.buffer, start, count)
  const out = new Uint16Array(count)
  for (let i = 0; i < count; i++) out[i] = data.readUInt16LE(offset + i * 2)
  return out
}

function copyFloat32(data: Buffer, offset: number, count: number): Float32Array {
  const start = data.byteOffset + offset
  if (start % 4 === 0) return new Float32Array(data.buffer, start, count)
  const out = new Float32Array(count)
  for (let i = 0; i < count; i++) out[i] = data.readFloatLE(offset + i * 4)
  return out
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}
