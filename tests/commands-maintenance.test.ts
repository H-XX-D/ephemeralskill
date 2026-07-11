import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson, readText, writeJson, writeText, exists } from '../src/fsx.js'
import { initCmd } from '../src/commands/init.js'
import { planCmd, approveCmd } from '../src/commands/plan.js'
import { specializeCmd } from '../src/commands/specialize.js'
import { addCmd } from '../src/commands/add.js'
import { listCmd } from '../src/commands/list.js'
import { statusCmd } from '../src/commands/status.js'
import { syncCmd } from '../src/commands/sync.js'
import { doctorCmd } from '../src/commands/doctor.js'
import { enableCmd, disableCmd } from '../src/commands/hooks-toggle.js'
import { globalPaths } from '../src/paths.js'

function makeRepo(name = 'acme'): { root: string; env: Record<string, string> } {
  const base = mkdtempSync(join(tmpdir(), 'esk-maint-'))
  const root = join(base, name)
  mkdirSync(join(root, '.git'), { recursive: true })
  writeJson(join(root, 'package.json'), { name, scripts: { build: 'tsc -b', test: 'vitest run' } })
  writeText(join(root, 'pnpm-lock.yaml'), '')
  const env = { ESK_HOME: join(base, 'eskhome'), ESK_CLAUDE_HOME: join(base, 'claudehome') }
  return { root, env }
}

function specializedRepo(): { root: string; env: Record<string, string> } {
  const fixture = makeRepo()
  initCmd(fixture.root)
  planCmd(fixture.root)
  approveCmd(fixture.root, ['acme-build-and-run', 'completion-gate'])
  specializeCmd(fixture.root, fixture.env, { dryRun: false })
  return fixture
}

describe('list', () => {
  it('separates global manager state from the project set', () => {
    const { root, env } = specializedRepo()
    writeText(join(root, '.claude', 'skills', 'user-skill', 'SKILL.md'), 'theirs')
    let res = listCmd(root, env)
    expect(res.global.managerInstalled).toBe(false)
    expect(res.project.skills).toContainEqual({ name: 'acme-build-and-run', managed: true })
    expect(res.project.skills).toContainEqual({ name: 'user-skill', managed: false })
    expect(res.project.hooks).toContainEqual({ name: 'completion-gate', enabled: false })
    writeText(globalPaths(env).managerSkillFile, 'manager')
    res = listCmd(root, env)
    expect(res.global.managerInstalled).toBe(true)
  })
})

describe('status', () => {
  it('reports ok for a fresh specialize and flags drift and collisions', () => {
    const { root, env } = specializedRepo()
    expect(statusCmd(root).files.every((f) => f.state === 'ok')).toBe(true)

    const projection = join(root, '.claude', 'skills', 'acme-build-and-run', 'SKILL.md')
    writeText(projection, 'hand edit')
    rmSync(join(root, '.esk', 'hooks', 'completion-gate.hook.json'))
    writeText(join(root, '.claude', 'skills', 'squatter', 'SKILL.md'), 'unmanaged')
    addCmd(root, env, 'squatter-canonical-only', { dryRun: true })

    const res = statusCmd(root)
    const byPath = Object.fromEntries(res.files.map((f) => [f.path, f.state]))
    expect(byPath[join('.claude', 'skills', 'acme-build-and-run', 'SKILL.md')]).toBe('modified')
    expect(byPath[join('.esk', 'hooks', 'completion-gate.hook.json')]).toBe('missing')
  })

  it('flags an unmanaged file sitting at a managed projection target', () => {
    const { root } = specializedRepo()
    const target = join('.claude', 'skills', 'acme-build-and-run', 'SKILL.md')
    rmSync(join(root, target))
    writeText(join(root, target), 'squatted')
    const res = statusCmd(root)
    expect(res.files.find((f) => f.path === target)?.state).toBe('modified')
  })
})

describe('sync', () => {
  it('propagates canonical edits to projections', () => {
    const { root, env } = specializedRepo()
    const canonical = join(root, '.esk', 'skills', 'acme-build-and-run', 'SKILL.md')
    writeText(canonical, readText(canonical).replace('Never substitute', 'NEVER substitute'))
    syncCmd(root, env, { yes: false, dryRun: false })
    expect(readText(join(root, '.claude', 'skills', 'acme-build-and-run', 'SKILL.md'))).toContain('NEVER substitute')
    expect(statusCmd(root).files.every((f) => f.state === 'ok')).toBe(true)
  })

  it('recreates a deleted projection', () => {
    const { root, env } = specializedRepo()
    const projection = join(root, '.claude', 'skills', 'acme-build-and-run', 'SKILL.md')
    rmSync(projection)
    syncCmd(root, env, { yes: false, dryRun: false })
    expect(exists(projection)).toBe(true)
  })

  it('refuses to clobber a user-modified projection without approval', () => {
    const { root, env } = specializedRepo()
    const projection = join(root, '.claude', 'skills', 'acme-build-and-run', 'SKILL.md')
    writeText(projection, 'user tweak')
    const res = syncCmd(root, env, { yes: false, dryRun: false })
    expect(readText(projection)).toBe('user tweak')
    expect(res.needsApproval.length).toBe(1)
    expect(res.needsApproval[0]?.diff).toContain('user tweak')
    syncCmd(root, env, { yes: true, dryRun: false })
    expect(readText(projection)).toContain('name: acme-build-and-run')
  })
})

describe('hook enable and disable', () => {
  it('projects a hook only while enabled', () => {
    const { root, env } = specializedRepo()
    expect(exists(join(root, '.claude', 'settings.json'))).toBe(false)
    enableCmd(root, env, 'completion-gate')
    const settings = readJson<{ hooks: Record<string, unknown[]> }>(join(root, '.claude', 'settings.json'))
    expect(settings.hooks.Stop?.length).toBe(1)
    disableCmd(root, env, 'completion-gate')
    const after = readJson<{ hooks: Record<string, unknown[]> }>(join(root, '.claude', 'settings.json'))
    expect(after.hooks.Stop ?? []).toEqual([])
  })
})

describe('doctor', () => {
  it('finds nothing wrong with a healthy project', () => {
    const { root, env } = specializedRepo()
    expect(doctorCmd(root, env).findings).toEqual([])
  })

  it('reports unreadable registry and missing managed files', () => {
    const { root, env } = specializedRepo()
    writeText(globalPaths(env).registryJson, 'not json {')
    rmSync(join(root, '.claude', 'skills', 'acme-build-and-run', 'SKILL.md'))
    const kinds = doctorCmd(root, env).findings.map((f) => f.kind)
    expect(kinds).toContain('registry')
    expect(kinds).toContain('manifest')
  })
})
