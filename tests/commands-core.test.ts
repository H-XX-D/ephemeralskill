import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exists, readJson, readText, writeJson, writeText } from '../src/fsx.js'
import { initCmd } from '../src/commands/init.js'
import { planCmd, approveCmd } from '../src/commands/plan.js'
import { specializeCmd } from '../src/commands/specialize.js'
import { addCmd } from '../src/commands/add.js'
import { removeCmd } from '../src/commands/remove.js'
import { loadPlan } from '../src/plans.js'
import { loadRegistry } from '../src/registry.js'
import { globalPaths } from '../src/paths.js'
import { CollisionError, UsageError } from '../src/errors.js'

function makeRepo(name = 'acme'): { root: string; env: Record<string, string> } {
  const base = mkdtempSync(join(tmpdir(), 'esk-cmd-'))
  const root = join(base, name)
  mkdirSync(join(root, '.git'), { recursive: true })
  writeJson(join(root, 'package.json'), { name, scripts: { build: 'tsc -b', test: 'vitest run' } })
  writeText(join(root, 'pnpm-lock.yaml'), '')
  const env = { ESK_HOME: join(base, 'eskhome'), ESK_CLAUDE_HOME: join(base, 'claudehome') }
  return { root, env }
}

describe('init', () => {
  it('creates the project record and discovers existing skills untouched', () => {
    const { root } = makeRepo()
    writeText(join(root, '.claude', 'skills', 'user-skill', 'SKILL.md'), 'theirs')
    const res = initCmd(root)
    expect(res.created).toBe(true)
    const project = readJson<{ name: string; agents: string[]; discovered: Record<string, string[]> }>(
      join(root, '.esk', 'project.json')
    )
    expect(project.name).toBe('acme')
    expect(project.agents).toContain('claude-code')
    expect(project.discovered['claude-code']).toEqual(['user-skill'])
    expect(readText(join(root, '.claude', 'skills', 'user-skill', 'SKILL.md'))).toBe('theirs')
  })

  it('is a no-op when already initialized', () => {
    const { root } = makeRepo()
    initCmd(root)
    const p = join(root, '.esk', 'project.json')
    const record = readJson<Record<string, unknown>>(p)
    record.marker = 'kept'
    writeJson(p, record)
    const res = initCmd(root)
    expect(res.created).toBe(false)
    expect(readJson<Record<string, unknown>>(p).marker).toBe('kept')
  })

  it('refuses to run outside a git repository', () => {
    const loose = mkdtempSync(join(tmpdir(), 'esk-loose-'))
    expect(() => initCmd(loose)).toThrow(UsageError)
  })
})

describe('plan and approve', () => {
  it('writes an all-unapproved plan backed by evidence', () => {
    const { root } = makeRepo()
    initCmd(root)
    const res = planCmd(root)
    expect(res.plan.proposals.length).toBeGreaterThan(0)
    expect(res.plan.proposals.every((p) => !p.approved)).toBe(true)
    expect(loadPlan(root)).toEqual(res.plan)
  })

  it('requires init first', () => {
    const { root } = makeRepo()
    expect(() => planCmd(root)).toThrow(UsageError)
  })

  it('approve persists the approval', () => {
    const { root } = makeRepo()
    initCmd(root)
    planCmd(root)
    approveCmd(root, ['acme-build-and-run'])
    expect(loadPlan(root).proposals.find((p) => p.name === 'acme-build-and-run')?.approved).toBe(true)
  })
})

describe('specialize', () => {
  it('creates only approved proposals, canonical plus projection', () => {
    const { root, env } = makeRepo()
    initCmd(root)
    planCmd(root)
    approveCmd(root, ['acme-build-and-run', 'completion-gate'])
    const res = specializeCmd(root, env, { dryRun: false })
    expect(res.created.map((c) => c.name).sort()).toEqual(['acme-build-and-run', 'completion-gate'])
    expect(exists(join(root, '.esk', 'skills', 'acme-build-and-run', 'SKILL.md'))).toBe(true)
    expect(exists(join(root, '.claude', 'skills', 'acme-build-and-run', 'SKILL.md'))).toBe(true)
    expect(exists(join(root, '.esk', 'skills', 'acme-test-selection'))).toBe(false)
    const hook = readJson<{ enabled: boolean }>(join(root, '.esk', 'hooks', 'completion-gate.hook.json'))
    expect(hook.enabled).toBe(false)
    expect(exists(join(root, '.claude', 'settings.json'))).toBe(false)
    const registry = loadRegistry(globalPaths(env).registryJson)
    expect(registry.entries.some((e) => e.repo === root && e.name === 'acme-build-and-run')).toBe(true)
  })

  it('dry run reports would-writes and changes nothing', () => {
    const { root, env } = makeRepo()
    initCmd(root)
    planCmd(root)
    approveCmd(root, 'all')
    const res = specializeCmd(root, env, { dryRun: true })
    expect(res.wouldWrite.length).toBeGreaterThan(0)
    expect(exists(join(root, '.esk', 'skills'))).toBe(false)
    expect(exists(join(root, '.claude'))).toBe(false)
  })
})

describe('add and remove', () => {
  it('adds a named skill and removes it cleanly', () => {
    const { root, env } = makeRepo()
    initCmd(root)
    addCmd(root, env, 'acme-debugging', { dryRun: false })
    expect(exists(join(root, '.claude', 'skills', 'acme-debugging', 'SKILL.md'))).toBe(true)
    removeCmd(root, env, 'acme-debugging', { dryRun: false })
    expect(exists(join(root, '.esk', 'skills', 'acme-debugging'))).toBe(false)
    expect(exists(join(root, '.claude', 'skills', 'acme-debugging'))).toBe(false)
    const registry = loadRegistry(globalPaths(env).registryJson)
    expect(registry.entries.filter((e) => e.name === 'acme-debugging')).toEqual([])
  })

  it('refuses duplicate adds and unmanaged removes', () => {
    const { root, env } = makeRepo()
    initCmd(root)
    addCmd(root, env, 'twice', { dryRun: false })
    expect(() => addCmd(root, env, 'twice', { dryRun: false })).toThrow(CollisionError)
    writeText(join(root, '.claude', 'skills', 'theirs', 'SKILL.md'), 'user authored')
    expect(() => removeCmd(root, env, 'theirs', { dryRun: false })).toThrow(CollisionError)
    expect(readText(join(root, '.claude', 'skills', 'theirs', 'SKILL.md'))).toBe('user authored')
  })
})
