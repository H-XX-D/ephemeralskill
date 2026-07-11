import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readText, writeText } from '../src/fsx.js'
import { loadManifest } from '../src/manifest.js'
import { parseSkill, serializeSkill, writeCanonicalSkill, listCanonicalSkills } from '../src/skills.js'
import { projectPaths } from '../src/paths.js'
import { verifyEntry, type Manifest } from '../src/manifest.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'esk-skills-'))
const empty = (): Manifest => ({ version: 1, entries: [] })

describe('skill frontmatter', () => {
  it('serializes name, description, and body', () => {
    const md = serializeSkill({ name: 'acme-test-selection', description: 'Use when verifying Acme changes.', body: 'Run the smallest test first.\n' })
    expect(md).toContain('name: acme-test-selection')
    expect(md.startsWith('---\n')).toBe(true)
    expect(md).toContain('Run the smallest test first.')
  })

  it('roundtrips arbitrary strings through serialize and parse', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), fc.string(), fc.string(), (name, description, body) => {
        const parsed = parseSkill(serializeSkill({ name, description, body }))
        return parsed.name === name && parsed.description === description && parsed.body === body
      })
    )
  })

  it('roundtrips values that must be quoted to survive the frontmatter line format', () => {
    const awkward = ['a\nb', '"starts with a quote', 'ends with space ', 'has: colon', '---', '']
    for (const value of awkward) {
      const parsed = parseSkill(serializeSkill({ name: 'n', description: value, body: 'b' }))
      expect(parsed.description).toBe(value)
    }
    const parsedName = parseSkill(serializeSkill({ name: 'multi\nline', description: 'd', body: '' }))
    expect(parsedName.name).toBe('multi\nline')
  })

  it('rejects a document without a name', () => {
    expect(() => parseSkill('---\ndescription: x\n---\nbody')).toThrow(/name/)
  })

  it('rejects a document without frontmatter', () => {
    expect(() => parseSkill('just some text')).toThrow(/frontmatter/)
  })
})

describe('canonical skill storage', () => {
  it('writes SKILL.md under .esk/skills and records ownership', () => {
    const root = tmp()
    const m = empty()
    writeCanonicalSkill(root, m, { name: 'acme-build', description: 'Use when building.', body: 'npm run build\n' })
    const p = join(projectPaths(root).skillsDir, 'acme-build', 'SKILL.md')
    expect(readText(p)).toContain('name: acme-build')
    expect(verifyEntry(root, m, join('.esk', 'skills', 'acme-build', 'SKILL.md'))).toBe('ok')
  })

  it('refuses to overwrite an unmanaged canonical file', () => {
    const root = tmp()
    const m = empty()
    const rel = join('.esk', 'skills', 'mine', 'SKILL.md')
    writeText(join(root, rel), 'user authored')
    expect(() => writeCanonicalSkill(root, m, { name: 'mine', description: 'd', body: '' })).toThrow(/unmanaged/)
    expect(readText(join(root, rel))).toBe('user authored')
  })

  it('refuses to overwrite a hand-modified managed canonical without force', () => {
    const root = tmp()
    const m = empty()
    writeCanonicalSkill(root, m, { name: 'mine', description: 'd', body: 'v1' })
    const rel = join('.esk', 'skills', 'mine', 'SKILL.md')
    writeText(join(root, rel), 'hand edit')
    expect(() => writeCanonicalSkill(root, m, { name: 'mine', description: 'd', body: 'v2' })).toThrow(/modified/)
    writeCanonicalSkill(root, m, { name: 'mine', description: 'd', body: 'v2' }, { force: true })
    expect(readText(join(root, rel))).toContain('v2')
  })

  it('lists written canonical skills by name', () => {
    const root = tmp()
    const m = empty()
    writeCanonicalSkill(root, m, { name: 'b-skill', description: 'd', body: '' })
    writeCanonicalSkill(root, m, { name: 'a-skill', description: 'd', body: '' })
    expect(listCanonicalSkills(root)).toEqual(['a-skill', 'b-skill'])
    expect(loadManifest(join(root, 'nope.json')).entries).toEqual([])
  })
})
