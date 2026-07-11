// Regression: on macOS, tmp paths have two spellings because /var is a
// symlink to /private/var. Registry entries store the spelling the command
// ran under; sanitize --from may receive the other spelling. Sanitize must
// treat both as the same repository or the source set silently stays active.

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, realpathSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { writeJson, writeText } from '../src/fsx.js'
import { globalPaths } from '../src/paths.js'
import { initCmd } from '../src/commands/init.js'
import { planCmd, approveCmd } from '../src/commands/plan.js'
import { specializeCmd } from '../src/commands/specialize.js'
import { sanitizeCmd } from '../src/commands/sanitize.js'
import { loadRegistry } from '../src/registry.js'

describe('sanitize under path aliasing', () => {
  it('detaches the source set even when --from uses another spelling of the same directory', () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'esk-alias-')))
    const env = { ESK_HOME: join(base, 'eskhome'), ESK_CLAUDE_HOME: join(base, 'claudehome') }

    const root = join(base, 'repo-a')
    mkdirSync(join(root, '.git'), { recursive: true })
    writeJson(join(root, 'package.json'), { name: 'repo-a', scripts: { build: 'tsc -b' } })
    writeText(join(root, 'pnpm-lock.yaml'), '')
    initCmd(root)
    planCmd(root)
    approveCmd(root, ['repo-a-build-and-run'])
    specializeCmd(root, env, { dryRun: false })

    const repoB = join(base, 'repo-b')
    mkdirSync(join(repoB, '.git'), { recursive: true })
    initCmd(repoB)

    // Another spelling of the same repo directory, via a symlinked parent.
    const aliasParent = join(base, 'alias')
    symlinkSync(base, aliasParent)
    const aliasFrom = join(aliasParent, 'repo-a')

    const res = sanitizeCmd(env, { from: aliasFrom, to: repoB, dryRun: false })
    expect(res.detached).toBeGreaterThan(0)

    const registry = loadRegistry(globalPaths(env).registryJson)
    const stale = registry.entries.filter((e) => e.repo === root || e.path.startsWith(root + sep))
    expect(stale).toEqual([])
  })
})
