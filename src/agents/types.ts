import type { HookDef } from '../hooks.js'
import type { Manifest } from '../manifest.js'

export interface ProjectResult {
  wrote: boolean
  path: string
}

export interface ProjectOpts {
  dryRun: boolean
  force?: boolean
}

export interface AgentAdapter {
  id: string
  detect(root: string): boolean
  skillRelPath(name: string): string
  projectSkill(root: string, manifest: Manifest, name: string, content: string, opts: ProjectOpts): ProjectResult
  removeSkill(root: string, manifest: Manifest, name: string, opts: ProjectOpts): void
  projectHooks(root: string, hooks: HookDef[], opts: ProjectOpts): ProjectResult
  discoverSkills(root: string): { name: string; path: string }[]
}
