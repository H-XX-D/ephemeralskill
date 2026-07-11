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

  it('detects yaml workflows, changesets, yarn, and tracks evidence files', () => {
    const root = tmp()
    writeJson(join(root, 'package.json'), { name: 'y', scripts: { build: 'rollup -c' } })
    writeText(join(root, 'yarn.lock'), '')
    writeText(join(root, '.github', 'workflows', 'ci.yaml'), '')
    mkdirSync(join(root, '.changeset'), { recursive: true })
    const ev = analyzeRepo(root)
    expect(ev.packageManager).toBe('yarn')
    expect(ev.ciWorkflows).toContain(join('.github', 'workflows', 'ci.yaml'))
    expect(ev.releaseSignals).toContain('.changeset')
    expect(ev.files).toContain('package.json')
    expect(ev.files).toContain('yarn.lock')
    expect(analyzeRepo(tmp()).files).toEqual([])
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

  it('synthesizes commands with the detected package manager', () => {
    const yarnRepo = tmp()
    writeJson(join(yarnRepo, 'package.json'), { name: 'y', scripts: { build: 'rollup -c', test: 'jest' } })
    writeText(join(yarnRepo, 'yarn.lock'), '')
    const yarnProps = proposeSet(analyzeRepo(yarnRepo), 'y')
    expect(yarnProps.find((p) => p.name === 'y-build-and-run')?.body).toContain('yarn build')
    expect(yarnProps.find((p) => p.name === 'completion-gate')?.hook?.command).toBe('yarn test')

    const bareRepo = tmp()
    writeJson(join(bareRepo, 'package.json'), { name: 'b', scripts: { build: 'make', test: 'make test' } })
    const bareProps = proposeSet(analyzeRepo(bareRepo), 'b')
    expect(bareProps.find((p) => p.name === 'b-build-and-run')?.body).toContain('npm run build')
    expect(bareProps.find((p) => p.name === 'b-build-and-run')?.body).toContain('unknown')
  })

  it('describes release and migration workflows from their evidence', () => {
    const root = tmp()
    writeText(join(root, 'CHANGELOG.md'), '')
    mkdirSync(join(root, 'db', 'migrations'), { recursive: true })
    const props = proposeSet(analyzeRepo(root), 'acme')
    const release = props.find((p) => p.name === 'acme-release-process')
    expect(release?.body).toContain('CHANGELOG.md')
    expect(release?.description).toContain('release')
    const migrations = props.find((p) => p.name === 'acme-database-migrations')
    expect(migrations?.body).toContain(join('db', 'migrations'))
    expect(migrations?.body).toContain('Never edit an already-applied migration.')
  })

  it('proposes nothing for an empty repo', () => {
    expect(proposeSet(analyzeRepo(tmp()), 'x')).toEqual([])
  })
})
