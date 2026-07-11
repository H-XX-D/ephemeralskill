import { adapterById } from '../agents/index.js'
import { UsageError } from '../errors.js'
import { loadHooks, saveHook } from '../hooks.js'
import { loadManifest, saveManifest } from '../manifest.js'
import { projectPaths } from '../paths.js'
import { loadProject } from './init.js'

function toggle(root: string, name: string, enabled: boolean): void {
  const project = loadProject(root)
  const manifest = loadManifest(projectPaths(root).manifestJson)
  const hooks = loadHooks(root)
  const hook = hooks.find((h) => h.name === name)
  if (!hook) throw new UsageError(`no hook named ${name}`)
  hook.enabled = enabled
  saveHook(root, manifest, hook)
  for (const id of project.agents) {
    adapterById(id).projectHooks(root, hooks, { dryRun: false })
  }
  saveManifest(projectPaths(root).manifestJson, manifest)
}

export function enableCmd(root: string, env: Record<string, string | undefined>, name: string): void {
  void env
  toggle(root, name, true)
}

export function disableCmd(root: string, env: Record<string, string | undefined>, name: string): void {
  void env
  toggle(root, name, false)
}
