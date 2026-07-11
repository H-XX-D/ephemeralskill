import { join } from 'node:path'
import { adapterById } from '../agents/index.js'
import { CollisionError } from '../errors.js'
import { exists } from '../fsx.js'
import { loadManifest, saveManifest } from '../manifest.js'
import { globalPaths, projectPaths } from '../paths.js'
import { attach, loadRegistry, saveRegistry } from '../registry.js'
import { canonicalSkillRelPath, serializeSkill, writeCanonicalSkill, type Skill } from '../skills.js'
import { loadProject } from './init.js'

export interface AddResult {
  name: string
  paths: string[]
  wouldWrite: string[]
}

export function addCmd(
  root: string,
  env: Record<string, string | undefined>,
  name: string,
  opts: { dryRun: boolean }
): AddResult {
  const project = loadProject(root)
  const manifest = loadManifest(projectPaths(root).manifestJson)
  if (exists(join(root, canonicalSkillRelPath(name)))) {
    throw new CollisionError(`skill already exists: ${name}`)
  }
  const skill: Skill = {
    name,
    description: `Use when working on ${name.replace(/-/g, ' ')} in ${project.name}.`,
    body: 'Describe the repository-specific workflow, canonical commands, and verification steps here.\n'
  }
  if (opts.dryRun) {
    const wouldWrite = [canonicalSkillRelPath(name), ...project.agents.map((id) => adapterById(id).skillRelPath(name))]
    return { name, paths: [], wouldWrite }
  }
  const paths = [writeCanonicalSkill(root, manifest, skill)]
  for (const id of project.agents) {
    paths.push(adapterById(id).projectSkill(root, manifest, name, serializeSkill(skill), { dryRun: false }).path)
  }
  saveManifest(projectPaths(root).manifestJson, manifest)
  const gp = globalPaths(env)
  const registry = loadRegistry(gp.registryJson)
  attach(registry, {
    repo: root,
    agent: project.agents[0] ?? 'claude-code',
    kind: 'skill',
    name,
    path: join(root, paths[paths.length - 1] ?? '')
  })
  saveRegistry(gp.registryJson, registry)
  return { name, paths, wouldWrite: [] }
}
