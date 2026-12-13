import { describe, expect, it } from 'vitest'
import {
  ARTIFACT_CONTENT_MAX,
  ARTIFACT_VERSIONS_MAX,
  applyArtifactEdits,
  artifactFile,
  artifactSummary,
  currentVersion,
  makeArtifact,
  withNewVersion,
} from './artifacts'

function made() {
  const r = makeArtifact({ title: '  Plan\n page ', kind: 'html', content: '<h1>Hi</h1>' }, 1, 'a1')
  if (!r.ok) throw new Error(r.message)
  return r.value
}

describe('making an artifact', () => {
  it('starts at version 1 with a tidy title', () => {
    const a = made()
    expect(a.title).toBe('Plan page')
    expect(a.versions).toEqual([{ n: 1, content: '<h1>Hi</h1>', createdAt: 1 }])
  })
  it('refuses empty, too long and unknown kinds', () => {
    expect(makeArtifact({ title: 't', kind: 'html', content: '  ' }, 1, 'x').ok).toBe(false)
    expect(makeArtifact({ title: 't', kind: 'html', content: 'x'.repeat(ARTIFACT_CONTENT_MAX + 1) }, 1, 'x').ok).toBe(
      false
    )
    expect(makeArtifact({ title: 't', kind: 'pdf' as never, content: 'x' }, 1, 'x').ok).toBe(false)
  })
})

describe('editing', () => {
  it('replaces each text that occurs exactly once, in order', () => {
    const r = applyArtifactEdits('a b c', [
      { old_text: 'a', new_text: 'x' },
      { old_text: 'x b', new_text: 'y' },
    ])
    expect(r).toEqual({ ok: true, value: 'y c' })
  })
  it('changes nothing when one edit cannot be applied', () => {
    const missing = applyArtifactEdits('a b', [{ old_text: 'zz', new_text: '1' }])
    expect(missing.ok).toBe(false)
    const twice = applyArtifactEdits('a a', [{ old_text: 'a', new_text: '1' }])
    expect(twice.ok).toBe(false)
    expect(!twice.ok && twice.message).toContain('more than once')
    expect(applyArtifactEdits('a', []).ok).toBe(false)
    expect(applyArtifactEdits('a', [{ old_text: 'a', new_text: '' }]).ok).toBe(false)
  })
})

describe('versions', () => {
  it('numbers on and drops the oldest past the limit, keeping numbers', () => {
    let a = made()
    for (let i = 0; i < ARTIFACT_VERSIONS_MAX + 4; i++) a = withNewVersion(a, `v${i}`, 2 + i)
    expect(a.versions).toHaveLength(ARTIFACT_VERSIONS_MAX)
    expect(currentVersion(a).n).toBe(ARTIFACT_VERSIONS_MAX + 5)
    expect(a.versions[0].n).toBe(6)
  })
  it('keeps a note, shortened', () => {
    const a = withNewVersion(made(), 'x', 2, 'n'.repeat(500))
    expect(currentVersion(a).note).toHaveLength(200)
  })
})

describe('listing and saving', () => {
  it('a summary has no content', () => {
    const s = artifactSummary(made())
    expect(s).toEqual({ id: 'a1', title: 'Plan page', kind: 'html', version: 1, chars: 11, updatedAt: 1 })
  })
  it('gives a safe file name and type', () => {
    const a = { ...made(), title: 'a/b: c?', kind: 'markdown' as const }
    expect(artifactFile(a)).toEqual({ name: 'a b c.md', mime: 'text/markdown' })
  })
})
