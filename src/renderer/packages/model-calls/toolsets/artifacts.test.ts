import { type Artifact, applyArtifactEdits, currentVersion, makeArtifact, withNewVersion } from '@shared/artifacts'
import { TOOL_RESULT_UI_KEY } from '@shared/tool-result-ui'
import { describe, expect, it, vi } from 'vitest'
import { coreEnabled } from '../../artifacts/enabled'
import {
  ARTIFACT_CREATE_TOOL,
  ARTIFACT_EDIT_TOOL,
  ARTIFACT_READ_TOOL,
  type ArtifactsAccess,
  getArtifactsToolSet,
} from './artifacts'

/** the same rules as the chat store, over a list in memory */
function memoryAccess() {
  let list: Artifact[] = []
  const shown = vi.fn()
  const access: ArtifactsAccess = {
    list: async () => list,
    create: async (input) => {
      const made = makeArtifact(input, 1, `id${list.length + 1}`)
      if (made.ok) list = [...list, made.value]
      return made
    },
    change: async (id, change) => {
      const found = list.find((a) => a.id === id)
      if (!found) return { ok: false, message: `No artifact with id ${id}.` }
      const next = change.edits ? applyArtifactEdits(currentVersion(found).content, change.edits) : null
      if (!next || !next.ok) return next ?? { ok: false, message: 'no edits' }
      const updated = withNewVersion(found, next.value, 2, change.note)
      list = list.map((a) => (a.id === id ? updated : a))
      return { ok: true, value: updated }
    },
    shown,
  }
  return { access, shown, get: () => list }
}

// biome-ignore lint/suspicious/noExplicitAny: tool() executes are typed loosely
const run = (set: ReturnType<typeof getArtifactsToolSet>, name: string, input: unknown): Promise<any> =>
  // biome-ignore lint/suspicious/noExplicitAny: same
  (set.tools as any)[name].execute(input, { toolCallId: 't', messages: [] })

describe('the Core artifact tools', () => {
  it('create opens the panel and tells the card, not the model, which artifact it is', async () => {
    const m = memoryAccess()
    const set = getArtifactsToolSet(m.access)
    const out = await run(set, ARTIFACT_CREATE_TOOL, { title: 'Page', kind: 'html', content: '<p>a</p>' })
    expect(out).toMatchObject({ id: 'id1', version: 1, kind: 'html' })
    expect(out[TOOL_RESULT_UI_KEY].artifact).toMatchObject({ id: 'id1', title: 'Page', version: 1 })
    expect(JSON.stringify(out)).not.toContain('<p>a</p>')
    expect(m.shown).toHaveBeenCalledTimes(1)
  })

  it('edit makes a new version and does not reopen the panel', async () => {
    const m = memoryAccess()
    const set = getArtifactsToolSet(m.access)
    await run(set, ARTIFACT_CREATE_TOOL, { title: 'Page', kind: 'html', content: '<p>a</p><p>b</p>' })
    const out = await run(set, ARTIFACT_EDIT_TOOL, {
      id: 'id1',
      edits: [{ old_text: '<p>a</p>', new_text: '<p>A</p>' }],
      note: 'capital',
    })
    expect(out.version).toBe(2)
    expect(currentVersion(m.get()[0]).content).toBe('<p>A</p><p>b</p>')
    expect(m.shown).toHaveBeenCalledTimes(1)
  })

  it('a failed edit says why and changes nothing', async () => {
    const m = memoryAccess()
    const set = getArtifactsToolSet(m.access)
    await run(set, ARTIFACT_CREATE_TOOL, { title: 'P', kind: 'markdown', content: 'x x' })
    const out = await run(set, ARTIFACT_EDIT_TOOL, { id: 'id1', edits: [{ old_text: 'x', new_text: 'y' }] })
    expect(out.error).toContain('more than once')
    expect(currentVersion(m.get()[0]).n).toBe(1)
    expect((await run(set, ARTIFACT_EDIT_TOOL, { id: 'zz', edits: [] })).error).toContain('No artifact')
  })

  it('read lists without an id and gives the text with one', async () => {
    const m = memoryAccess()
    const set = getArtifactsToolSet(m.access)
    expect((await run(set, ARTIFACT_READ_TOOL, {})).note).toBe('No artifacts yet.')
    await run(set, ARTIFACT_CREATE_TOOL, { title: 'P', kind: 'mermaid', content: 'graph TD; A-->B' })
    expect((await run(set, ARTIFACT_READ_TOOL, {})).artifacts).toHaveLength(1)
    expect((await run(set, ARTIFACT_READ_TOOL, { id: 'id1' })).content).toBe('graph TD; A-->B')
    expect((await run(set, ARTIFACT_READ_TOOL, { id: 'nope' })).error).toContain('No artifact')
  })

  it('keeps its instruction and schemas static (the prompt cache)', () => {
    const a = getArtifactsToolSet(memoryAccess().access)
    const b = getArtifactsToolSet(memoryAccess().access)
    expect(a.description).toBe(b.description)
    expect(JSON.stringify(Object.values(a.tools).map((t) => t.description))).toBe(
      JSON.stringify(Object.values(b.tools).map((t) => t.description))
    )
    expect(a.description).toContain(ARTIFACT_EDIT_TOOL)
  })
})

describe('whether Core is on for a chat', () => {
  it('needs the switch, and respects a copilot profile', () => {
    expect(coreEnabled(['core'], undefined)).toBe(true)
    expect(coreEnabled([], undefined)).toBe(false)
    expect(coreEnabled(undefined, undefined)).toBe(false)
    expect(coreEnabled(['core'], ['files'])).toBe(false)
    expect(coreEnabled(['core'], ['files', 'core'])).toBe(true)
  })
})
