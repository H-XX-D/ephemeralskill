import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeText } from '../src/fsx.js'
import {
  loadManifest,
  saveManifest,
  recordEntry,
  verifyEntry,
  forgetEntry,
  findEntry,
  type Manifest
} from '../src/manifest.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'esk-manifest-'))
const empty = (): Manifest => ({ version: 1, entries: [] })

describe('recordEntry and verifyEntry', () => {
  it('verifies an untouched recorded file as ok', () => {
    const root = tmp()
    writeText(join(root, 'a/SKILL.md'), 'hello')
    const m = empty()
    recordEntry(m, root, 'a/SKILL.md', 'canonical', 'a')
    expect(verifyEntry(root, m, 'a/SKILL.md')).toBe('ok')
  })

  it('detects an on-disk modification', () => {
    const root = tmp()
    writeText(join(root, 'a/SKILL.md'), 'hello')
    const m = empty()
    recordEntry(m, root, 'a/SKILL.md', 'canonical', 'a')
    writeText(join(root, 'a/SKILL.md'), 'tampered')
    expect(verifyEntry(root, m, 'a/SKILL.md')).toBe('modified')
  })

  it('detects a deleted file', () => {
    const root = tmp()
    writeText(join(root, 'a/SKILL.md'), 'hello')
    const m = empty()
    recordEntry(m, root, 'a/SKILL.md', 'canonical', 'a')
    rmSync(join(root, 'a/SKILL.md'))
    expect(verifyEntry(root, m, 'a/SKILL.md')).toBe('missing')
  })

  it('reports unrecorded paths as unmanaged', () => {
    const root = tmp()
    writeText(join(root, 'user.md'), 'mine')
    expect(verifyEntry(root, empty(), 'user.md')).toBe('unmanaged')
  })

  it('re-recording an existing path updates the hash instead of duplicating', () => {
    const root = tmp()
    writeText(join(root, 'a/SKILL.md'), 'v1')
    const m = empty()
    recordEntry(m, root, 'a/SKILL.md', 'canonical', 'a')
    writeText(join(root, 'a/SKILL.md'), 'v2')
    recordEntry(m, root, 'a/SKILL.md', 'canonical', 'a')
    expect(m.entries.length).toBe(1)
    expect(verifyEntry(root, m, 'a/SKILL.md')).toBe('ok')
  })
})

describe('forgetEntry and findEntry', () => {
  it('forgets a recorded entry so it becomes unmanaged', () => {
    const root = tmp()
    writeText(join(root, 'a/SKILL.md'), 'hello')
    const m = empty()
    recordEntry(m, root, 'a/SKILL.md', 'canonical', 'a')
    forgetEntry(m, 'a/SKILL.md')
    expect(findEntry(m, 'a/SKILL.md')).toBeUndefined()
    expect(verifyEntry(root, m, 'a/SKILL.md')).toBe('unmanaged')
  })
})

describe('persistence', () => {
  it('loads an absent manifest as empty', () => {
    const root = tmp()
    expect(loadManifest(join(root, 'manifest.json'))).toEqual(empty())
  })

  it('roundtrips arbitrary entry sets through save and load', () => {
    const root = tmp()
    const entryArb = fc.record({
      path: fc.stringMatching(/^[a-z]{1,8}\/[a-z]{1,8}\.md$/),
      sha256: fc.hexaString({ minLength: 64, maxLength: 64 }),
      role: fc.constantFrom('canonical' as const, 'projection' as const, 'global' as const),
      name: fc.stringMatching(/^[a-z-]{1,12}$/)
    })
    fc.assert(
      fc.property(fc.array(entryArb, { maxLength: 8 }), (entries) => {
        const p = join(root, 'manifest.json')
        const m: Manifest = { version: 1, entries }
        saveManifest(p, m)
        const back = loadManifest(p)
        return JSON.stringify(back) === JSON.stringify(m)
      })
    )
  })
})
