import { describe, it, expect, beforeAll } from 'vitest'
import { execFileSync, execSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const pkgRoot = join(new URL('.', import.meta.url).pathname, '..')
const cliJs = join(pkgRoot, 'dist', 'cli.js')

interface RunResult {
  status: number
  stdout: string
  stderr: string
}

function esk(cwd: string, env: Record<string, string>, ...args: string[]): RunResult {
  try {
    const stdout = execFileSync('node', [cliJs, ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, ...env }
    })
    return { status: 0, stdout, stderr: '' }
  } catch (err) {
    const e = err as { status: number; stdout: string; stderr: string }
    return { status: e.status, stdout: String(e.stdout), stderr: String(e.stderr) }
  }
}

function makeRepo(): { root: string; env: Record<string, string> } {
  const base = mkdtempSync(join(tmpdir(), 'esk-e2e-'))
  const root = join(base, 'acme')
  mkdirSync(join(root, '.git'), { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'acme', scripts: { test: 'vitest run' } }))
  writeFileSync(join(root, 'pnpm-lock.yaml'), '')
  return { root, env: { ESK_HOME: join(base, 'eskhome'), ESK_CLAUDE_HOME: join(base, 'claudehome') } }
}

function treeHash(root: string): string {
  return execSync(`find . -type f | sort | xargs shasum -a 256 | shasum -a 256`, {
    cwd: root,
    encoding: 'utf8'
  })
}

describe('cli surface', () => {
  beforeAll(() => {
    execFileSync('npx', ['tsc', '-p', 'tsconfig.json'], { cwd: pkgRoot, encoding: 'utf8' })
  }, 120000)

  it('rejects an unknown command with usage on stderr and exit 1', () => {
    const { root, env } = makeRepo()
    const res = esk(root, env, 'frobnicate')
    expect(res.status).toBe(1)
    expect(res.stderr).toContain('usage: esk')
  })

  it('rejects a colliding add with exit code 2', () => {
    const { root, env } = makeRepo()
    esk(root, env, 'init')
    esk(root, env, 'add', 'dup')
    const res = esk(root, env, 'add', 'dup')
    expect(res.status).toBe(2)
    expect(res.stderr).toContain('already exists')
  })

  it('specialize --dry-run leaves the repository byte-identical', () => {
    const { root, env } = makeRepo()
    esk(root, env, 'init')
    esk(root, env, 'plan')
    esk(root, env, 'approve', '--all')
    const before = treeHash(root)
    const res = esk(root, env, 'specialize', '--dry-run')
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('would write')
    expect(treeHash(root)).toBe(before)
  })

  it('status --json emits machine-readable state', () => {
    const { root, env } = makeRepo()
    esk(root, env, 'init')
    esk(root, env, 'plan')
    esk(root, env, 'approve', '--all')
    esk(root, env, 'specialize')
    const res = esk(root, env, 'status', '--json')
    const parsed = JSON.parse(res.stdout) as { files: { state: string }[] }
    expect(parsed.files.length).toBeGreaterThan(0)
    expect(parsed.files.every((f) => f.state === 'ok')).toBe(true)
  })
})
