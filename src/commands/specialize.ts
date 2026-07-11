import { join } from 'node:path'
import { adapterById } from '../agents/index.js'
import { hookRelPath, loadHooks, saveHook } from '../hooks.js'
import { loadManifest, saveManifest } from '../manifest.js'
import { globalPaths, projectPaths } from '../paths.js'
import { loadPlan } from '../plans.js'
import { attach, loadRegistry, saveRegistry } from '../registry.js'
import { canonicalSkillRelPath, serializeSkill, writeCanonicalSkill, type Skill } from '../skills.js'
import { loadProject } from './init.js'

export interface CreatedItem {
  kind: 'skill' | 'hook'
  name: string
  paths: string[]
}

export interface SpecializeResult {
  created: CreatedItem[]
  skipped: string[]
  wouldWrite: string[]
}

export function specializeCmd(
  root: string,
  env: Record<string, string | undefined>,
  opts: { dryRun: boolean }
): SpecializeResult {
  const project = loadProject(root)
  const plan = loadPlan(root)
  const manifest = loadManifest(projectPaths(root).manifestJson)
  const created: CreatedItem[] = []
  const skipped: string[] = []
  const wouldWrite: string[] = []

  for (const proposal of plan.proposals) {
    if (!proposal.approved) {
      skipped.push(proposal.name)
      continue
    }
    if (proposal.kind === 'skill') {
      const skill: Skill = {
        name: proposal.name,
        description: proposal.description ?? `Use when working in ${project.name}.`,
        body: proposal.body ?? ''
      }
      if (opts.dryRun) {
        wouldWrite.push(canonicalSkillRelPath(proposal.name))
        for (const id of project.agents) wouldWrite.push(adapterById(id).skillRelPath(proposal.name))
        continue
      }
      const paths = [writeCanonicalSkill(root, manifest, skill)]
      for (const id of project.agents) {
        paths.push(adapterById(id).projectSkill(root, manifest, skill.name, serializeSkill(skill), { dryRun: false }).path)
      }
      created.push({ kind: 'skill', name: proposal.name, paths })
    } else if (proposal.hook) {
      if (opts.dryRun) {
        wouldWrite.push(hookRelPath(proposal.name))
        continue
      }
      const rel = saveHook(root, manifest, { ...proposal.hook, enabled: false })
      created.push({ kind: 'hook', name: proposal.name, paths: [rel] })
    }
  }

  if (!opts.dryRun) {
    for (const id of project.agents) {
      adapterById(id).projectHooks(root, loadHooks(root), { dryRun: false })
    }
    saveManifest(projectPaths(root).manifestJson, manifest)
    const gp = globalPaths(env)
    const registry = loadRegistry(gp.registryJson)
    for (const item of created) {
      const last = item.paths[item.paths.length - 1] ?? item.paths[0] ?? ''
      attach(registry, {
        repo: root,
        agent: project.agents[0] ?? 'claude-code',
        kind: item.kind,
        name: item.name,
        path: join(root, last)
      })
    }
    saveRegistry(gp.registryJson, registry)
  }

  return { created, skipped, wouldWrite }
}
