import { join } from 'node:path'
import { exists, readJson, writeJson } from './fsx.js'
import { recordEntry, type Manifest } from './manifest.js'
import { projectPaths } from './paths.js'
import { readdirSync } from 'node:fs'

export const HOOK_EVENTS = ['session-start', 'pre-tool', 'post-edit', 'pre-completion'] as const
export type HookEvent = (typeof HOOK_EVENTS)[number]

export interface HookDef {
  name: string
  event: HookEvent
  matcher?: string
  command: string
  timeoutMs: number
  blocking: boolean
  requiresApproval: boolean
  enabled: boolean
  description: string
}

export function makeHook(
  partial: Pick<HookDef, 'name' | 'event' | 'command' | 'description'> & Partial<HookDef>
): HookDef {
  return {
    matcher: partial.matcher,
    timeoutMs: partial.timeoutMs ?? 30000,
    blocking: partial.blocking ?? false,
    requiresApproval: partial.requiresApproval ?? true,
    enabled: partial.enabled ?? false,
    ...{
      name: partial.name,
      event: partial.event,
      command: partial.command,
      description: partial.description
    }
  }
}

export function validateHook(hook: HookDef): void {
  if (!hook.name) throw new Error('hook is missing a name')
  if (!hook.command) throw new Error('hook is missing a command')
  if (!(HOOK_EVENTS as readonly string[]).includes(hook.event)) {
    throw new Error(`hook has an unknown lifecycle event: ${hook.event}`)
  }
  if (!(hook.timeoutMs > 0)) throw new Error('hook timeout must be positive')
}

export function hookRelPath(name: string): string {
  return join('.esk', 'hooks', `${name}.hook.json`)
}

export function saveHook(root: string, manifest: Manifest, hook: HookDef): string {
  validateHook(hook)
  const rel = hookRelPath(hook.name)
  writeJson(join(root, rel), hook)
  recordEntry(manifest, root, rel, 'canonical', hook.name)
  return rel
}

export function loadHooks(root: string): HookDef[] {
  const dir = projectPaths(root).hooksDir
  if (!exists(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.hook.json'))
    .sort()
    .map((f) => readJson<HookDef>(join(dir, f)))
}
