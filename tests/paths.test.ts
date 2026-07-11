import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { findRepoRoot, projectPaths, globalPaths } from '../src/paths.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'esk-paths-'))

describe('findRepoRoot', () => {
  it('walks up to the directory containing .git', () => {
    const root = tmp()
    mkdirSync(join(root, '.git'))
    const deep = join(root, 'a', 'b', 'c')
    mkdirSync(deep, { recursive: true })
    expect(findRepoRoot(deep)).toBe(root)
  })

  it('throws when no .git exists on the path to the filesystem root', () => {
    const loose = tmp()
    expect(() => findRepoRoot(loose)).toThrow(/git repository/i)
  })
})

describe('projectPaths', () => {
  it('derives every project-local path from the root', () => {
    const p = projectPaths('/repo')
    expect(p.eskDir).toBe(join('/repo', '.esk'))
    expect(p.projectJson).toBe(join('/repo', '.esk', 'project.json'))
    expect(p.planJson).toBe(join('/repo', '.esk', 'plan.json'))
    expect(p.manifestJson).toBe(join('/repo', '.esk', 'manifest.json'))
    expect(p.skillsDir).toBe(join('/repo', '.esk', 'skills'))
    expect(p.hooksDir).toBe(join('/repo', '.esk', 'hooks'))
    expect(p.claudeSkillsDir).toBe(join('/repo', '.claude', 'skills'))
    expect(p.claudeSettings).toBe(join('/repo', '.claude', 'settings.json'))
  })
})

describe('globalPaths', () => {
  it('honors ESK_HOME and ESK_CLAUDE_HOME', () => {
    const g = globalPaths({ ESK_HOME: '/x', ESK_CLAUDE_HOME: '/y' })
    expect(g.registryJson).toBe(join('/x', 'registry.json'))
    expect(g.globalManifestJson).toBe(join('/x', 'global-manifest.json'))
    expect(g.managerSkillFile).toBe(join('/y', 'skills', 'esk-manager', 'SKILL.md'))
  })

  it('defaults to the home directory', () => {
    const g = globalPaths({})
    expect(g.eskHome).toBe(join(homedir(), '.esk'))
    expect(g.claudeHome).toBe(join(homedir(), '.claude'))
  })
})
