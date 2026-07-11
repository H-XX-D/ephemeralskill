import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readText, writeText, readJson, exists } from '../src/fsx.js'
import { type Manifest } from '../src/manifest.js'
import { makeHook } from '../src/hooks.js'
import { claudeAdapter } from '../src/agents/claude.js'
import { CollisionError, ModifiedError } from '../src/errors.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'esk-claude-'))
const empty = (): Manifest => ({ version: 1, entries: [] })
const A = claudeAdapter
const SKILL = '---\nname: acme-build\ndescription: Use when building.\n---\nbody\n'

describe('projectSkill', () => {
  it('writes the projection and records projection ownership', () => {
    const root = tmp()
    const m = empty()
    A.projectSkill(root, m, 'acme-build', SKILL, { dryRun: false })
    const target = join(root, '.claude', 'skills', 'acme-build', 'SKILL.md')
    expect(readText(target)).toBe(SKILL)
    const entry = m.entries.find((e) => e.path === join('.claude', 'skills', 'acme-build', 'SKILL.md'))
    expect(entry?.role).toBe('projection')
    expect(entry?.agent).toBe('claude-code')
  })

  it('fails on collision with an unmanaged existing file and leaves it untouched', () => {
    const root = tmp()
    const target = join(root, '.claude', 'skills', 'acme-build', 'SKILL.md')
    writeText(target, 'user authored')
    expect(() => A.projectSkill(root, empty(), 'acme-build', SKILL, { dryRun: false })).toThrow(CollisionError)
    expect(readText(target)).toBe('user authored')
  })

  it('re-projects over its own unmodified file', () => {
    const root = tmp()
    const m = empty()
    A.projectSkill(root, m, 'acme-build', SKILL, { dryRun: false })
    A.projectSkill(root, m, 'acme-build', SKILL + 'v2\n', { dryRun: false })
    expect(readText(join(root, '.claude', 'skills', 'acme-build', 'SKILL.md'))).toBe(SKILL + 'v2\n')
  })

  it('refuses to overwrite a user-modified managed file unless forced', () => {
    const root = tmp()
    const m = empty()
    A.projectSkill(root, m, 'acme-build', SKILL, { dryRun: false })
    const target = join(root, '.claude', 'skills', 'acme-build', 'SKILL.md')
    writeText(target, 'user tweak')
    expect(() => A.projectSkill(root, m, 'acme-build', SKILL, { dryRun: false })).toThrow(ModifiedError)
    expect(readText(target)).toBe('user tweak')
    A.projectSkill(root, m, 'acme-build', SKILL, { dryRun: false, force: true })
    expect(readText(target)).toBe(SKILL)
  })

  it('does not write in dry-run mode', () => {
    const root = tmp()
    const m = empty()
    const res = A.projectSkill(root, m, 'acme-build', SKILL, { dryRun: true })
    expect(res.wrote).toBe(false)
    expect(exists(join(root, '.claude'))).toBe(false)
    expect(m.entries).toEqual([])
  })
})

describe('removeSkill', () => {
  it('removes its own projection and ownership record', () => {
    const root = tmp()
    const m = empty()
    A.projectSkill(root, m, 'acme-build', SKILL, { dryRun: false })
    A.removeSkill(root, m, 'acme-build', { dryRun: false })
    expect(exists(join(root, '.claude', 'skills', 'acme-build'))).toBe(false)
    expect(m.entries).toEqual([])
  })

  it('refuses to remove an unmanaged skill', () => {
    const root = tmp()
    writeText(join(root, '.claude', 'skills', 'theirs', 'SKILL.md'), 'user authored')
    expect(() => A.removeSkill(root, empty(), 'theirs', { dryRun: false })).toThrow(CollisionError)
  })
})

describe('projectHooks', () => {
  const enabledHook = () =>
    makeHook({
      name: 'protect-generated',
      event: 'pre-tool',
      matcher: 'Write|Edit',
      command: 'esk-guard src/generated',
      description: 'Block writes under src/generated/',
      enabled: true
    })

  it('writes nothing when every hook is disabled', () => {
    const root = tmp()
    A.projectHooks(root, [makeHook({ name: 'x', event: 'pre-tool', command: 'c', description: 'd' })], { dryRun: false })
    expect(exists(join(root, '.claude', 'settings.json'))).toBe(false)
  })

  it('merges an enabled hook into settings.json preserving user content', () => {
    const root = tmp()
    const settings = join(root, '.claude', 'settings.json')
    writeText(
      settings,
      JSON.stringify({
        theme: 'dark',
        hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'user-hook' }] }] }
      })
    )
    A.projectHooks(root, [enabledHook()], { dryRun: false })
    const out = readJson<Record<string, unknown>>(settings)
    expect(out.theme).toBe('dark')
    const pre = (out.hooks as Record<string, unknown[]>).PreToolUse
    expect(pre.length).toBe(2)
    const eskEntry = pre.find((e) => (e as Record<string, unknown>).eskManaged === true) as Record<string, unknown>
    expect(eskEntry.eskName).toBe('protect-generated')
    expect(eskEntry.matcher).toBe('Write|Edit')
  })

  it('removes stale esk entries when a hook is later disabled', () => {
    const root = tmp()
    A.projectHooks(root, [enabledHook()], { dryRun: false })
    const disabled = { ...enabledHook(), enabled: false }
    A.projectHooks(root, [disabled], { dryRun: false })
    const out = readJson<{ hooks?: Record<string, unknown[]> }>(join(root, '.claude', 'settings.json'))
    expect(out.hooks?.PreToolUse ?? []).toEqual([])
  })
})

describe('discoverSkills', () => {
  it('lists managed and unmanaged skills alike', () => {
    const root = tmp()
    const m = empty()
    A.projectSkill(root, m, 'managed-one', SKILL, { dryRun: false })
    writeText(join(root, '.claude', 'skills', 'user-one', 'SKILL.md'), 'theirs')
    expect(A.discoverSkills(root).map((s) => s.name).sort()).toEqual(['managed-one', 'user-one'])
  })
})
