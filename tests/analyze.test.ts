import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readText, writeText, writeJson } from '../src/fsx.js'
import { analyzeRepo, proposeSet } from '../src/analyze.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'esk-analyze-'))

function nodeRepo(): string {
  const root = tmp()
  writeJson(join(root, 'package.json'), {
    name: 'acme',
    scripts: { build: 'tsc -b', test: 'vitest run', dev: 'vite' }
  })
  writeText(join(root, 'pnpm-lock.yaml'), '')
  writeText(join(root, 'vitest.config.ts'), 'export default {}')
  writeText(join(root, 'README.md'), '# acme')
  return root
}

describe('analyzeRepo', () => {
  it('detects package manager, scripts, test configs, and guidance', () => {
    const root = nodeRepo()
    const ev = analyzeRepo(root)
    expect(ev.packageManager).toBe('pnpm')
    expect(ev.scripts.build).toBe('tsc -b')
    expect(ev.testConfigs).toContain('vitest.config.ts')
    expect(ev.guidanceFiles).toContain('README.md')
  })

  it('detects release, migration, generated, and CI signals', () => {
    const root = tmp()
    writeText(join(root, 'CHANGELOG.md'), '')
    writeText(join(root, '.github', 'workflows', 'release.yml'), '')
    writeText(join(root, '.github', 'workflows', 'ci.yml'), '')
    mkdirSync(join(root, 'prisma', 'migrations'), { recursive: true })
    mkdirSync(join(root, 'src', 'generated'), { recursive: true })
    const ev = analyzeRepo(root)
    expect(ev.releaseSignals).toContain('CHANGELOG.md')
    expect(ev.releaseSignals).toContain(join('.github', 'workflows', 'release.yml'))
    expect(ev.ciWorkflows).toContain(join('.github', 'workflows', 'ci.yml'))
    expect(ev.migrationDirs).toContain(join('prisma', 'migrations'))
    expect(ev.generatedDirs).toContain(join('src', 'generated'))
  })

  it('produces empty evidence for an empty repo', () => {
    const ev = analyzeRepo(tmp())
    expect(ev.packageManager).toBeUndefined()
    expect(ev.scripts).toEqual({})
    expect(ev.testConfigs).toEqual([])
  })

  it('never imports process-spawning modules', () => {
    const src = readText(new URL('../src/analyze.ts', import.meta.url).pathname)
    expect(src).not.toMatch(/child_process|execSync|spawn/)
  })
})

describe('proposeSet', () => {
  it('proposes the evidence-backed set for a node repo', () => {
    const root = nodeRepo()
    const proposals = proposeSet(analyzeRepo(root), 'acme')
    const names = proposals.map((p) => p.name)
    expect(names).toContain('acme-build-and-run')
    expect(names).toContain('acme-test-selection')
    expect(names).toContain('completion-gate')
    expect(names).not.toContain('acme-release-process')
    expect(names).not.toContain('protect-generated')
    for (const p of proposals) {
      expect(p.approved).toBe(false)
      expect(p.evidence.length).toBeGreaterThan(0)
    }
    const build = proposals.find((p) => p.name === 'acme-build-and-run')
    expect(build?.kind).toBe('skill')
    expect(build?.body).toContain('pnpm')
  })

  it('proposes protect-generated as a disabled pre-tool hook when generated dirs exist', () => {
    const root = tmp()
    mkdirSync(join(root, 'src', 'generated'), { recursive: true })
    const proposals = proposeSet(analyzeRepo(root), 'acme')
    const guard = proposals.find((p) => p.name === 'protect-generated')
    expect(guard?.kind).toBe('hook')
    expect(guard?.hook?.event).toBe('pre-tool')
    expect(guard?.hook?.enabled).toBe(false)
    expect(guard?.hook?.command).toContain('src/generated')
  })

  it('proposes nothing for an empty repo', () => {
    expect(proposeSet(analyzeRepo(tmp()), 'x')).toEqual([])
  })
})
