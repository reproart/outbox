import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../util', () => ({
  getLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}))

const { FolderSandbox } = await import('./files-server')
const { listDocMaps, readDocMap, writeDocMap } = await import('./doc-maps')

let tmp: string
let shared: string
let outside: string
let sandbox: Awaited<ReturnType<typeof FolderSandbox.create>>
const allowed = () => true

beforeEach(async () => {
  tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rebox-maps-')))
  shared = path.join(tmp, 'shared')
  outside = path.join(tmp, 'outside')
  await fs.mkdir(path.join(shared, 'reports'), { recursive: true })
  await fs.mkdir(outside)
  await fs.writeFile(path.join(shared, 'reports', 'q1.txt'), 'quarter one\n'.repeat(50))
  await fs.writeFile(path.join(outside, 'secret.txt'), 'not shared')
  sandbox = await FolderSandbox.create([shared])
})
afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true })
})

describe('writing a map', () => {
  it('puts it in .rebox/maps of the shared folder, with the document it was made from', async () => {
    const res = await writeDocMap(sandbox, allowed, 'reports/q1.txt', '# Parts\n- Intro: line 1')
    expect(res).toMatchObject({ ok: true, source: 'reports/q1.txt' })
    const files = await fs.readdir(path.join(shared, '.rebox', 'maps'))
    expect(files).toHaveLength(1)
    const text = await fs.readFile(path.join(shared, '.rebox', 'maps', files[0]), 'utf8')
    expect(text).toContain('source: reports/q1.txt')
    expect(text).toContain('size: 600')
    expect(text).toContain('# Parts')
    // no temporary file is left
    expect(files.every((f) => f.endsWith('.md'))).toBe(true)
  })

  it('takes an absolute path of the document too, and replaces the map of the same document', async () => {
    await writeDocMap(sandbox, allowed, path.join(shared, 'reports', 'q1.txt'), 'first')
    await writeDocMap(sandbox, allowed, 'reports/q1.txt', 'second')
    expect(await fs.readdir(path.join(shared, '.rebox', 'maps'))).toHaveLength(1)
    const read = await readDocMap(sandbox, 'reports/q1.txt')
    expect(read).toMatchObject({ exists: true, map: 'second', stale: false })
  })

  it('does not write where the user has not allowed changes, and writes nothing then', async () => {
    const res = await writeDocMap(sandbox, () => false, 'reports/q1.txt', 'x')
    expect(res).toMatchObject({ ok: false })
    await expect(fs.stat(path.join(shared, '.rebox'))).rejects.toThrow()
  })

  it('refuses an empty map, a map that is a copy of the document, a path outside and a map as a document', async () => {
    expect(await writeDocMap(sandbox, allowed, 'reports/q1.txt', '   ')).toMatchObject({ ok: false })
    const long = await writeDocMap(sandbox, allowed, 'reports/q1.txt', 'x'.repeat(20_001))
    expect(long).toMatchObject({ ok: false })
    expect(long.ok === false && long.error).toContain('too long')
    expect(await writeDocMap(sandbox, allowed, path.join(outside, 'secret.txt'), 'x')).toMatchObject({ ok: false })
    expect(await writeDocMap(sandbox, allowed, '../outside/secret.txt', 'x')).toMatchObject({ ok: false })
    await writeDocMap(sandbox, allowed, 'reports/q1.txt', 'ok')
    const [name] = await fs.readdir(path.join(shared, '.rebox', 'maps'))
    expect(await writeDocMap(sandbox, allowed, `.rebox/maps/${name}`, 'x')).toMatchObject({ ok: false })
    expect(await writeDocMap(sandbox, allowed, 'reports', 'x')).toMatchObject({ ok: false })
  })

  it('takes two writes of the same document at once, leaving no temporary file behind', async () => {
    const both = await Promise.all([
      writeDocMap(sandbox, allowed, 'reports/q1.txt', 'first'),
      writeDocMap(sandbox, allowed, 'reports/q1.txt', 'second'),
    ])
    expect(both.map((r) => r.ok)).toEqual([true, true])
    const files = await fs.readdir(path.join(shared, '.rebox', 'maps'))
    expect(files).toHaveLength(1)
    expect(files[0].endsWith('.md')).toBe(true)
  })

  it('does not follow a link of .rebox that leads out of the shared folder', async () => {
    await fs.symlink(outside, path.join(shared, '.rebox'))
    const res = await writeDocMap(sandbox, allowed, 'reports/q1.txt', 'x')
    expect(res).toMatchObject({ ok: false })
    expect(await fs.readdir(outside)).toEqual(['secret.txt'])
  })
})

describe('reading a map', () => {
  it('says there is none, and finds the one that is', async () => {
    expect(await readDocMap(sandbox, 'reports/q1.txt')).toMatchObject({ exists: false })
    await writeDocMap(sandbox, allowed, 'reports/q1.txt', 'Parts of q1')
    const read = await readDocMap(sandbox, 'reports/q1.txt')
    expect(read).toMatchObject({ exists: true, source: 'reports/q1.txt', stale: false, map: 'Parts of q1' })
  })

  it('marks it stale when the document changed, and when it is gone', async () => {
    await writeDocMap(sandbox, allowed, 'reports/q1.txt', 'Parts of q1')
    await fs.appendFile(path.join(shared, 'reports', 'q1.txt'), 'one more line\n')
    const changed = await readDocMap(sandbox, 'reports/q1.txt')
    expect(changed).toMatchObject({ exists: true, stale: true })
    expect(changed.exists && changed.reason).toContain('changed')
    await fs.rm(path.join(shared, 'reports', 'q1.txt'))
    const gone = await readDocMap(sandbox, 'reports/q1.txt')
    expect(gone).toMatchObject({ exists: true, stale: true })
    expect(gone.exists && gone.reason).toContain('gone')
  })

  it('refuses a path outside the shared folders', async () => {
    const res = await readDocMap(sandbox, path.join(outside, 'secret.txt'))
    expect(res).toMatchObject({ exists: false })
    expect(res.exists === false && res.error).toBeTruthy()
  })

  it('does not take a file that is not a map for one', async () => {
    await writeDocMap(sandbox, allowed, 'reports/q1.txt', 'x')
    const [name] = await fs.readdir(path.join(shared, '.rebox', 'maps'))
    await fs.writeFile(path.join(shared, '.rebox', 'maps', name), 'edited by hand, no header')
    expect(await readDocMap(sandbox, 'reports/q1.txt')).toMatchObject({ exists: false })
  })
})

describe('listing maps', () => {
  it('lists each map with its document, when it was made and whether it is stale', async () => {
    await fs.writeFile(path.join(shared, 'reports', 'q2.txt'), 'quarter two\n')
    await writeDocMap(sandbox, allowed, 'reports/q1.txt', 'a', Date.parse('2026-12-01T10:00:00Z'))
    await writeDocMap(sandbox, allowed, 'reports/q2.txt', 'bb', Date.parse('2026-12-02T10:00:00Z'))
    await fs.appendFile(path.join(shared, 'reports', 'q1.txt'), 'x')
    const list = await listDocMaps(sandbox)
    expect(list.map((m) => [m.source, m.stale, m.chars])).toEqual([
      ['reports/q2.txt', false, 2],
      ['reports/q1.txt', true, 1],
    ])
    expect(await listDocMaps(await FolderSandbox.create([outside]))).toEqual([])
  })

  it('leaves out a map that names a document outside its shared folder', async () => {
    // a map edited by hand can name any path: it must not be looked at (even a stat says a file is there)
    const dir = path.join(shared, '.rebox', 'maps')
    await fs.mkdir(dir, { recursive: true })
    const header = (source: string) =>
      `---\nsource: ${source}\nsize: 10\nmtimeMs: 1\nmade: 2026-12-01T10:00:00.000Z\nnote: x\n---\n\nbody\n`
    await fs.writeFile(path.join(dir, 'up.111111.md'), header('../../outside/secret.txt'))
    await fs.writeFile(path.join(dir, 'abs.222222.md'), header(path.join(outside, 'secret.txt')))
    await writeDocMap(sandbox, allowed, 'reports/q1.txt', 'a')
    expect((await listDocMaps(sandbox)).map((m) => m.source)).toEqual(['reports/q1.txt'])
  })
})
