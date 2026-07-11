import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { exists, readJsonOr } from './fsx.js'
import { makeHook, type HookDef } from './hooks.js'

export interface Evidence {
  files: string[]
  packageManager?: 'npm' | 'pnpm' | 'yarn' | 'bun'
  scripts: Record<string, string>
  testConfigs: string[]
  ciWorkflows: string[]
  releaseSignals: string[]
  migrationDirs: string[]
  generatedDirs: string[]
  guidanceFiles: string[]
}

export interface Proposal {
  kind: 'skill' | 'hook'
  name: string
  evidence: string[]
  approved: boolean
  description?: string
  body?: string
  hook?: HookDef
}

const LOCKFILES: [string, Evidence['packageManager']][] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm']
]

const TEST_CONFIGS = [
  'vitest.config.ts',
  'vitest.config.js',
  'jest.config.ts',
  'jest.config.js',
  'playwright.config.ts',
  'playwright.config.js',
  'pytest.ini',
  'pyproject.toml'
]

const GUIDANCE = ['README.md', 'CONTRIBUTING.md', 'CLAUDE.md', 'AGENTS.md']

const MIGRATION_DIRS = ['migrations', join('db', 'migrations'), join('prisma', 'migrations')]

const GENERATED_DIRS = [join('src', 'generated'), 'generated', '__generated__', 'vendor']

export function analyzeRepo(root: string): Evidence {
  const files: string[] = []
  const has = (rel: string): boolean => {
    if (!exists(join(root, rel))) return false
    files.push(rel)
    return true
  }

  const pkg = readJsonOr<{ scripts?: Record<string, string> }>(join(root, 'package.json'), {})
  const scripts = pkg.scripts ?? {}
  if (Object.keys(scripts).length > 0) files.push('package.json')

  let packageManager: Evidence['packageManager']
  for (const [lock, pm] of LOCKFILES) {
    if (has(lock)) {
      packageManager = pm
      break
    }
  }

  const workflowDir = join(root, '.github', 'workflows')
  const ciWorkflows = exists(workflowDir)
    ? readdirSync(workflowDir)
        .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
        .sort()
        .map((f) => join('.github', 'workflows', f))
    : []

  const releaseSignals = [
    ...['CHANGELOG.md'].filter((f) => has(f)),
    ...ciWorkflows.filter((w) => /release/.test(w)),
    ...(exists(join(root, '.changeset')) ? ['.changeset'] : [])
  ]

  return {
    files,
    packageManager,
    scripts,
    testConfigs: TEST_CONFIGS.filter((f) => has(f)),
    ciWorkflows,
    releaseSignals,
    migrationDirs: MIGRATION_DIRS.filter((d) => exists(join(root, d))),
    generatedDirs: GENERATED_DIRS.filter((d) => exists(join(root, d))),
    guidanceFiles: GUIDANCE.filter((f) => has(f))
  }
}

function runWith(pm: Evidence['packageManager'], script: string): string {
  const tool = pm ?? 'npm'
  return tool === 'yarn' ? `yarn ${script}` : `${tool} run ${script}`
}

export function proposeSet(evidence: Evidence, repoName: string): Proposal[] {
  const proposals: Proposal[] = []
  const prefix = repoName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

  if (evidence.packageManager || evidence.scripts.build || evidence.scripts.dev) {
    const lines = [
      `Package manager: ${evidence.packageManager ?? 'unknown, check the lockfile before running anything'}.`,
      evidence.scripts.build ? `Build: ${runWith(evidence.packageManager, 'build')} (${evidence.scripts.build})` : '',
      evidence.scripts.dev ? `Run: ${runWith(evidence.packageManager, 'dev')} (${evidence.scripts.dev})` : '',
      'Never substitute another package manager for the one above.'
    ].filter(Boolean)
    proposals.push({
      kind: 'skill',
      name: `${prefix}-build-and-run`,
      evidence: uniq([
        ...(Object.keys(evidence.scripts).length ? ['package.json'] : []),
        ...evidence.files.filter((f) => f.includes('lock')),
        ...evidence.guidanceFiles
      ]),
      approved: false,
      description: `Use when building or running ${repoName}.`,
      body: lines.join('\n') + '\n'
    })
  }

  if (evidence.testConfigs.length > 0 || evidence.scripts.test) {
    const testCmd = evidence.scripts.test
      ? `${runWith(evidence.packageManager, 'test')} (${evidence.scripts.test})`
      : `see ${evidence.testConfigs.join(', ')}`
    proposals.push({
      kind: 'skill',
      name: `${prefix}-test-selection`,
      evidence: uniq([...evidence.testConfigs, ...(evidence.scripts.test ? ['package.json'] : [])]),
      approved: false,
      description: `Use when changes in ${repoName} require test verification.`,
      body: [
        'Identify the affected area and run the smallest relevant test first.',
        `Full gate: ${testCmd}`,
        'Report which commands ran and which did not.',
        'Never claim the full suite passed when only targeted tests ran.'
      ].join('\n') + '\n'
    })
  }

  if (evidence.releaseSignals.length > 0) {
    proposals.push({
      kind: 'skill',
      name: `${prefix}-release-process`,
      evidence: [...evidence.releaseSignals],
      approved: false,
      description: `Use when preparing a release of ${repoName}.`,
      body: [
        `Release evidence: ${evidence.releaseSignals.join(', ')}.`,
        'Update the changelog entry before tagging.',
        'Follow the release workflow file rather than improvising steps.'
      ].join('\n') + '\n'
    })
  }

  if (evidence.migrationDirs.length > 0) {
    proposals.push({
      kind: 'skill',
      name: `${prefix}-database-migrations`,
      evidence: [...evidence.migrationDirs],
      approved: false,
      description: `Use when changing database schema in ${repoName}.`,
      body: [
        `Migrations live in: ${evidence.migrationDirs.join(', ')}.`,
        'Every schema change needs a migration file in that directory.',
        'Never edit an already-applied migration.'
      ].join('\n') + '\n'
    })
  }

  if (evidence.generatedDirs.length > 0) {
    proposals.push({
      kind: 'hook',
      name: 'protect-generated',
      evidence: [...evidence.generatedDirs],
      approved: false,
      hook: makeHook({
        name: 'protect-generated',
        event: 'pre-tool',
        matcher: 'Write|Edit',
        command: `esk-guard --deny ${evidence.generatedDirs.map((d) => d.split('\\').join('/')).join(' ')}`,
        description: `Block writes under generated paths: ${evidence.generatedDirs.join(', ')}`,
        blocking: true
      })
    })
  }

  if (evidence.scripts.test) {
    proposals.push({
      kind: 'hook',
      name: 'completion-gate',
      evidence: ['package.json'],
      approved: false,
      hook: makeHook({
        name: 'completion-gate',
        event: 'pre-completion',
        command: runWith(evidence.packageManager, 'test'),
        description: 'Require the test gate before completion claims',
        blocking: true,
        timeoutMs: 300000
      })
    })
  }

  return proposals
}

function uniq(values: string[]): string[] {
  return [...new Set(values)]
}
