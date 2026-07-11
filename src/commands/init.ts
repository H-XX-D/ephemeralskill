import { basename } from 'node:path'
import { adapters, detectAgents } from '../agents/index.js'
import { UsageError } from '../errors.js'
import { exists, readJson, writeJson } from '../fsx.js'
import { findRepoRoot, projectPaths } from '../paths.js'

export interface ProjectRecord {
  version: 1
  name: string
  agents: string[]
  canonicalDir: string
  discovered: Record<string, string[]>
}

export interface InitResult {
  root: string
  created: boolean
  project: ProjectRecord
}

export function initCmd(cwd: string): InitResult {
  const root = findRepoRoot(cwd)
  const paths = projectPaths(root)
  if (exists(paths.projectJson)) {
    return { root, created: false, project: readJson<ProjectRecord>(paths.projectJson) }
  }
  const detected = detectAgents(root)
  const agents = detected.length > 0 ? detected : ['claude-code']
  const discovered: Record<string, string[]> = {}
  for (const adapter of adapters()) {
    if (!agents.includes(adapter.id)) continue
    discovered[adapter.id] = adapter.discoverSkills(root).map((s) => s.name)
  }
  const project: ProjectRecord = {
    version: 1,
    name: basename(root),
    agents,
    canonicalDir: '.esk/skills',
    discovered
  }
  writeJson(paths.projectJson, project)
  return { root, created: true, project }
}

export function loadProject(root: string): ProjectRecord {
  const path = projectPaths(root).projectJson
  if (!exists(path)) throw new UsageError('not initialized, run: esk init')
  return readJson<ProjectRecord>(path)
}
