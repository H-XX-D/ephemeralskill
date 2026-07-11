import { rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { adapterById } from '../agents/index.js'
import { CollisionError } from '../errors.js'
import { exists } from '../fsx.js'
import { findEntry, forgetEntry, loadManifest, saveManifest } from '../manifest.js'
import { globalPaths, projectPaths } from '../paths.js'
import { loadRegistry, saveRegistry } from '../registry.js'
import { canonicalSkillRelPath } from '../skills.js'
import { loadProject } from './init.js'

export function removeCmd(
  root: string,
  env: Record<string, string | undefined>,
  name: string,
  opts: { dryRun: boolean }
): { removed: string[] } {
  const project = loadProject(root)
  const manifest = loadManifest(projectPaths(root).manifestJson)
  const canonicalRel = canonicalSkillRelPath(name)
  if (!findEntry(manifest, canonicalRel)) {
    throw new CollisionError(`not managed by esk, refusing to remove: ${name}`)
  }
  if (opts.dryRun) return { removed: [] }

  const removed: string[] = []
  for (const id of project.agents) {
    const adapter = adapterById(id)
    if (findEntry(manifest, adapter.skillRelPath(name))) {
      adapter.removeSkill(root, manifest, name, { dryRun: false })
      removed.push(adapter.skillRelPath(name))
    }
  }
  const abs = join(root, canonicalRel)
  if (exists(abs)) rmSync(dirname(abs), { recursive: true })
  forgetEntry(manifest, canonicalRel)
  removed.push(canonicalRel)
  saveManifest(projectPaths(root).manifestJson, manifest)

  const gp = globalPaths(env)
  const registry = loadRegistry(gp.registryJson)
  registry.entries = registry.entries.filter((e) => !(e.repo === root && e.name === name))
  saveRegistry(gp.registryJson, registry)
  return { removed }
}
