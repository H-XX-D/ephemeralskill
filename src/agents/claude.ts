import { rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { CollisionError, ModifiedError } from '../errors.js'
import { exists, listDirs, readJsonOr, writeJson, writeText } from '../fsx.js'
import type { HookDef, HookEvent } from '../hooks.js'
import { forgetEntry, recordEntry, verifyEntry, type Manifest } from '../manifest.js'
import { projectPaths } from '../paths.js'
import type { AgentAdapter, ProjectOpts, ProjectResult } from './types.js'

const EVENT_MAP: Record<HookEvent, string> = {
  'session-start': 'SessionStart',
  'pre-tool': 'PreToolUse',
  'post-edit': 'PostToolUse',
  'pre-completion': 'Stop'
}

interface SettingsHookEntry {
  matcher?: string
  hooks: { type: 'command'; command: string; timeout?: number }[]
  eskManaged?: boolean
  eskName?: string
}

type Settings = Record<string, unknown> & { hooks?: Record<string, SettingsHookEntry[]> }

function skillRelPath(name: string): string {
  return join('.claude', 'skills', name, 'SKILL.md')
}

function projectSkill(
  root: string,
  manifest: Manifest,
  name: string,
  content: string,
  opts: ProjectOpts
): ProjectResult {
  const rel = skillRelPath(name)
  const abs = join(root, rel)
  const state = verifyEntry(root, manifest, rel)
  if (exists(abs) && state === 'unmanaged') {
    throw new CollisionError(`refusing to overwrite unmanaged file: ${rel}`)
  }
  if (state === 'modified' && !opts.force) {
    throw new ModifiedError(`managed file was modified by hand, use force to overwrite: ${rel}`)
  }
  if (opts.dryRun) return { wrote: false, path: rel }
  writeText(abs, content)
  recordEntry(manifest, root, rel, 'projection', name, 'claude-code')
  return { wrote: true, path: rel }
}

function removeSkill(root: string, manifest: Manifest, name: string, opts: ProjectOpts): void {
  const rel = skillRelPath(name)
  const state = verifyEntry(root, manifest, rel)
  if (state === 'unmanaged') {
    throw new CollisionError(`not managed by esk, refusing to remove: ${rel}`)
  }
  if (opts.dryRun) return
  const abs = join(root, rel)
  if (exists(abs)) rmSync(dirname(abs), { recursive: true })
  forgetEntry(manifest, rel)
}

function projectHooks(root: string, hooks: HookDef[], opts: ProjectOpts): ProjectResult {
  const settingsPath = projectPaths(root).claudeSettings
  const rel = join('.claude', 'settings.json')
  const enabled = hooks.filter((h) => h.enabled)
  if (enabled.length === 0 && !exists(settingsPath)) return { wrote: false, path: rel }

  const settings = readJsonOr<Settings>(settingsPath, {})
  const table: Record<string, SettingsHookEntry[]> = {}
  for (const [event, entries] of Object.entries(settings.hooks ?? {})) {
    table[event] = entries.filter((e) => e.eskManaged !== true)
  }
  for (const hook of enabled) {
    const event = EVENT_MAP[hook.event]
    const entry: SettingsHookEntry = {
      hooks: [{ type: 'command', command: hook.command, timeout: Math.ceil(hook.timeoutMs / 1000) }],
      eskManaged: true,
      eskName: hook.name
    }
    if (hook.matcher !== undefined) entry.matcher = hook.matcher
    table[event] = [...(table[event] ?? []), entry]
  }
  if (opts.dryRun) return { wrote: false, path: rel }
  settings.hooks = table
  writeJson(settingsPath, settings)
  return { wrote: true, path: rel }
}

function discoverSkills(root: string): { name: string; path: string }[] {
  const dir = projectPaths(root).claudeSkillsDir
  return listDirs(dir)
    .filter((name) => exists(join(dir, name, 'SKILL.md')))
    .map((name) => ({ name, path: join(dir, name, 'SKILL.md') }))
}

export const claudeAdapter: AgentAdapter = {
  id: 'claude-code',
  detect: (root) => exists(join(root, '.claude')),
  skillRelPath,
  projectSkill,
  removeSkill,
  projectHooks,
  discoverSkills
}
