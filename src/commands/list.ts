import { adapters } from '../agents/index.js'
import { exists } from '../fsx.js'
import { loadHooks } from '../hooks.js'
import { findEntry, loadManifest } from '../manifest.js'
import { globalPaths, projectPaths } from '../paths.js'
import { loadProject } from './init.js'

export interface ListResult {
  global: { managerInstalled: boolean }
  project: {
    skills: { name: string; managed: boolean }[]
    hooks: { name: string; enabled: boolean }[]
  }
}

export function listCmd(root: string, env: Record<string, string | undefined>): ListResult {
  const project = loadProject(root)
  const manifest = loadManifest(projectPaths(root).manifestJson)
  const skills: { name: string; managed: boolean }[] = []
  for (const adapter of adapters()) {
    if (!project.agents.includes(adapter.id)) continue
    for (const s of adapter.discoverSkills(root)) {
      skills.push({ name: s.name, managed: findEntry(manifest, adapter.skillRelPath(s.name)) !== undefined })
    }
  }
  return {
    global: { managerInstalled: exists(globalPaths(env).managerSkillFile) },
    project: {
      skills,
      hooks: loadHooks(root).map((h) => ({ name: h.name, enabled: h.enabled }))
    }
  }
}
