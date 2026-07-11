// FIXED POINT: this file is the definition of done for esk v1.
// It was written from SPEC section 12 before the CLI existed.
// Do not edit it to make it pass. Any change to this file is a product
// decision and must be approved by a human. The pinned hash lives in
// .fixed-point.sha and is checked by: npm run check:fixed-point
//
// Given a developer machine with esk installed globally,
// and repository A with build and test evidence,
// and repository B with its own local set from an earlier session,
// when the developer initializes A, plans, approves, and specializes,
// then A's skill is discoverable by the agent in A's agent directory,
// and when the developer sanitizes from A to B,
// then the active registry holds no A capability, holds B's set,
// A's saved set remains on disk in A for the next return,
// and the developer is told a fresh agent session is required.
// Switching back from B to A restores A's set without recreating it.

import { describe, it, expect, beforeAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const pkgRoot = join(new URL('.', import.meta.url).pathname, '..', '..')
const cliJs = join(pkgRoot, 'dist', 'cli.js')

let HOME_ENV: Record<string, string>

function esk(cwd: string, ...args: string[]): string {
  return execFileSync('node', [cliJs, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...HOME_ENV }
  })
}

function makeRepo(base: string, name: string): string {
  const root = join(base, name)
  mkdirSync(root, { recursive: true })
  execFileSync('git', ['init', '-q', root], { encoding: 'utf8' })
  return root
}

describe('fixed point: the spec success condition', () => {
  beforeAll(() => {
    execFileSync('npx', ['tsc', '-p', 'tsconfig.json'], { cwd: pkgRoot, encoding: 'utf8' })
  }, 120000)

  it('teaches an agent per repository and switches repositories cleanly', () => {
    const base = mkdtempSync(join(tmpdir(), 'esk-fixed-'))
    HOME_ENV = {
      ESK_HOME: join(base, 'eskhome'),
      ESK_CLAUDE_HOME: join(base, 'claudehome')
    }

    // Global install: the manager skill exists once, globally.
    esk(base, 'install')
    const manager = join(HOME_ENV.ESK_CLAUDE_HOME, 'skills', 'esk-manager', 'SKILL.md')
    expect(existsSync(manager)).toBe(true)

    // Repository A has real build and test evidence.
    const repoA = makeRepo(base, 'repo-a')
    const pkg = { name: 'repo-a', scripts: { build: 'tsc -b', test: 'vitest run' } }
    writeFileSync(join(repoA, 'package.json'), JSON.stringify(pkg))
    writeFileSync(join(repoA, 'pnpm-lock.yaml'), '')

    // Repository B already has its own local set from an earlier session.
    const repoB = makeRepo(base, 'repo-b')
    esk(repoB, 'init')
    esk(repoB, 'add', 'repo-b-conventions')
    expect(existsSync(join(repoB, '.claude', 'skills', 'repo-b-conventions', 'SKILL.md'))).toBe(true)

    // The developer teaches A: init, plan, approve, specialize.
    esk(repoA, 'init')
    esk(repoA, 'plan')
    esk(repoA, 'approve', 'repo-a-build-and-run')
    esk(repoA, 'specialize')

    // The agent working in A now receives A's skill: a real SKILL.md
    // with the frontmatter contract, mentioning the canonical command.
    const skillA = join(repoA, '.claude', 'skills', 'repo-a-build-and-run', 'SKILL.md')
    expect(existsSync(skillA)).toBe(true)
    const content = readFileSync(skillA, 'utf8')
    expect(content.startsWith('---\n')).toBe(true)
    expect(content).toContain('name: repo-a-build-and-run')
    expect(content).toContain('pnpm')

    // Switching repositories sanitizes the active set.
    const out = esk(base, 'sanitize', '--from', repoA, '--to', repoB)
    expect(out.toLowerCase()).toContain('fresh')

    // No A capability remains active; B's set is active.
    const registry = JSON.parse(
      readFileSync(join(HOME_ENV.ESK_HOME, 'registry.json'), 'utf8')
    ) as { entries: { repo: string; name: string }[] }
    expect(registry.entries.filter((e) => e.repo === repoA)).toEqual([])
    expect(registry.entries.some((e) => e.repo === repoB && e.name === 'repo-b-conventions')).toBe(true)

    // A's saved set is not deleted by leaving.
    expect(existsSync(join(repoA, '.esk', 'skills', 'repo-a-build-and-run', 'SKILL.md'))).toBe(true)
    expect(existsSync(skillA)).toBe(true)

    // Returning to A restores its set without recreating anything.
    esk(base, 'sanitize', '--from', repoB, '--to', repoA)
    const back = JSON.parse(
      readFileSync(join(HOME_ENV.ESK_HOME, 'registry.json'), 'utf8')
    ) as { entries: { repo: string; name: string }[] }
    expect(back.entries.some((e) => e.repo === repoA && e.name === 'repo-a-build-and-run')).toBe(true)
    expect(back.entries.filter((e) => e.repo === repoB)).toEqual([])
  }, 120000)
})
