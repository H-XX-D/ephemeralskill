import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exists, readText, writeJson, writeText } from '../src/fsx.js'
import { globalPaths } from '../src/paths.js'
import { installCmd, uninstallCmd } from '../src/commands/install.js'
import { sanitizeCmd } from '../src/commands/sanitize.js'
import { initCmd } from '../src/commands/init.js'
import { planCmd, approveCmd } from '../src/commands/plan.js'
import { specializeCmd } from '../src/commands/specialize.js'
import { addCmd } from '../src/commands/add.js'
import { attach, loadRegistry, saveRegistry } from '../src/registry.js'
import { BlockedError, CollisionError, ModifiedError } from '../src/errors.js'

function makeEnv(): { base: string; env: Record<string, string> } {
  const base = mkdtempSync(join(tmpdir(), 'esk-global-'))
  return { base, env: { ESK_HOME: join(base, 'eskhome'), ESK_CLAUDE_HOME: join(base, 'claudehome') } }
}

function makeRepo(base: string, name: string): string {
  const root = join(base, name)
  mkdirSync(join(root, '.git'), { recursive: true })
  writeJson(join(root, 'package.json'), { name, scripts: { build: 'tsc -b', test: 'vitest run' } })
  writeText(join(root, 'pnpm-lock.yaml'), '')
  return root
}

describe('install', () => {
  it('writes the manager skill once, idempotently, with ownership', () => {
    const { env } = makeEnv()
    installCmd(env, { yes: false, dryRun: false })
    const gp = globalPaths(env)
    const content = readText(gp.managerSkillFile)
    expect(content).toContain('name: esk-manager')
    expect(content).toContain('esk plan')
    installCmd(env, { yes: false, dryRun: false })
    expect(readText(gp.managerSkillFile)).toBe(content)
  })

  it('fails on a pre-existing unmanaged manager file', () => {
    const { env } = makeEnv()
    const gp = globalPaths(env)
    writeText(gp.managerSkillFile, 'someone elses manager')
    expect(() => installCmd(env, { yes: false, dryRun: false })).toThrow(CollisionError)
    expect(readText(gp.managerSkillFile)).toBe('someone elses manager')
  })

  it('requires approval to reinstall over a modified manager', () => {
    const { env } = makeEnv()
    installCmd(env, { yes: false, dryRun: false })
    const gp = globalPaths(env)
    writeText(gp.managerSkillFile, 'hand edited')
    expect(() => installCmd(env, { yes: false, dryRun: false })).toThrow(ModifiedError)
    installCmd(env, { yes: true, dryRun: false })
    expect(readText(gp.managerSkillFile)).toContain('name: esk-manager')
  })
})

describe('uninstall', () => {
  it('removes only esk-owned global files', () => {
    const { env } = makeEnv()
    installCmd(env, { yes: false, dryRun: false })
    const gp = globalPaths(env)
    const neighbor = join(gp.claudeSkillsDir, 'users-own', 'SKILL.md')
    writeText(neighbor, 'mine')
    uninstallCmd(env, { yes: false, dryRun: false })
    expect(exists(gp.managerSkillFile)).toBe(false)
    expect(exists(gp.registryJson)).toBe(false)
    expect(readText(neighbor)).toBe('mine')
  })

  it('requires approval when the manager was hand-modified', () => {
    const { env } = makeEnv()
    installCmd(env, { yes: false, dryRun: false })
    const gp = globalPaths(env)
    writeText(gp.managerSkillFile, 'hand edited')
    expect(() => uninstallCmd(env, { yes: false, dryRun: false })).toThrow(ModifiedError)
    uninstallCmd(env, { yes: true, dryRun: false })
    expect(exists(gp.managerSkillFile)).toBe(false)
  })
})

describe('sanitize', () => {
  function twoRepos() {
    const { base, env } = makeEnv()
    const repoA = makeRepo(base, 'repo-a')
    initCmd(repoA)
    planCmd(repoA)
    approveCmd(repoA, ['repo-a-build-and-run'])
    specializeCmd(repoA, env, { dryRun: false })
    const repoB = makeRepo(base, 'repo-b')
    initCmd(repoB)
    addCmd(repoB, env, 'repo-b-conventions', { dryRun: false })
    return { base, env, repoA, repoB }
  }

  it('detaches the source set, attaches the destination set, keeps files', () => {
    const { env, repoA, repoB } = twoRepos()
    const res = sanitizeCmd(env, { from: repoA, to: repoB, dryRun: false })
    expect(res.freshSessionRecommended).toBe(true)
    const registry = loadRegistry(globalPaths(env).registryJson)
    expect(registry.entries.filter((e) => e.repo === repoA)).toEqual([])
    expect(registry.entries.some((e) => e.repo === repoB && e.name === 'repo-b-conventions')).toBe(true)
    expect(exists(join(repoA, '.esk', 'skills', 'repo-a-build-and-run', 'SKILL.md'))).toBe(true)
    expect(exists(join(repoA, '.claude', 'skills', 'repo-a-build-and-run', 'SKILL.md'))).toBe(true)
  })

  it('preserves user-authored destination skills without taking ownership', () => {
    const { env, repoA, repoB } = twoRepos()
    writeText(join(repoB, '.claude', 'skills', 'their-skill', 'SKILL.md'), 'theirs')
    sanitizeCmd(env, { from: repoA, to: repoB, dryRun: false })
    const registry = loadRegistry(globalPaths(env).registryJson)
    expect(registry.entries.some((e) => e.repo === repoB && e.name === 'their-skill')).toBe(true)
    expect(readText(join(repoB, '.claude', 'skills', 'their-skill', 'SKILL.md'))).toBe('theirs')
  })

  it('works when the destination was never initialized', () => {
    const { base, env, repoA } = twoRepos()
    const repoC = makeRepo(base, 'repo-c')
    const res = sanitizeCmd(env, { from: repoA, to: repoC, dryRun: false })
    expect(res.attached).toBe(0)
    expect(loadRegistry(globalPaths(env).registryJson).entries.filter((e) => e.repo === repoA)).toEqual([])
  })

  it('blocks when a source path would remain active', () => {
    const { env, repoA, repoB } = twoRepos()
    const gp = globalPaths(env)
    const registry = loadRegistry(gp.registryJson)
    attach(registry, {
      repo: '/somewhere-else',
      agent: 'claude-code',
      kind: 'skill',
      name: 'leak',
      path: join(repoA, '.claude', 'skills', 'leak', 'SKILL.md')
    })
    saveRegistry(gp.registryJson, registry)
    expect(() => sanitizeCmd(env, { from: repoA, to: repoB, dryRun: false })).toThrow(BlockedError)
  })
})
