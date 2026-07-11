import { join, sep } from 'node:path'
import { adapters } from '../agents/index.js'
import { BlockedError } from '../errors.js'
import { realpathIfExists } from '../fsx.js'
import { loadHooks } from '../hooks.js'
import { globalPaths } from '../paths.js'
import { attach, detachRepo, loadRegistry, saveRegistry } from '../registry.js'

function spellings(path: string): string[] {
  return [...new Set([path, realpathIfExists(path)])]
}

export interface SanitizeResult {
  detached: number
  attached: number
  freshSessionRecommended: true
  message: string
}

export function sanitizeCmd(
  env: Record<string, string | undefined>,
  opts: { from: string; to: string; dryRun: boolean }
): SanitizeResult {
  const gp = globalPaths(env)
  const registry = loadRegistry(gp.registryJson)
  const from = spellings(opts.from)
  const before = registry.entries.length
  for (const spelling of from) detachRepo(registry, spelling)
  const detached = before - registry.entries.length

  let attached = 0
  for (const adapter of adapters()) {
    for (const skill of adapter.discoverSkills(opts.to)) {
      attach(registry, { repo: opts.to, agent: adapter.id, kind: 'skill', name: skill.name, path: skill.path })
      attached++
    }
  }
  for (const hook of loadHooks(opts.to)) {
    attach(registry, {
      repo: opts.to,
      agent: 'claude-code',
      kind: 'hook',
      name: hook.name,
      path: join(opts.to, '.esk', 'hooks', `${hook.name}.hook.json`)
    })
    attached++
  }

  const leaks = registry.entries.filter((e) =>
    from.some((spelling) => e.repo === spelling || e.path === spelling || e.path.startsWith(spelling + sep))
  )
  if (leaks.length > 0) {
    throw new BlockedError(
      `sanitize verification failed, source capability still active: ${leaks.map((l) => l.path).join(', ')}`
    )
  }

  if (!opts.dryRun) saveRegistry(gp.registryJson, registry)
  return {
    detached,
    attached,
    freshSessionRecommended: true,
    message:
      'Switched active set. Registry cleanup does not erase already-loaded conversation context: start a fresh agent session.'
  }
}
