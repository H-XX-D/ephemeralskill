import { join } from 'node:path'
import { adapterById } from '../agents/index.js'
import { exists, readText } from '../fsx.js'
import { loadHooks } from '../hooks.js'
import { loadManifest, recordEntry, saveManifest, verifyEntry } from '../manifest.js'
import { projectPaths } from '../paths.js'
import { canonicalSkillRelPath, listCanonicalSkills } from '../skills.js'
import { loadProject } from './init.js'

export interface SyncResult {
  repaired: string[]
  needsApproval: { path: string; diff: string }[]
}

function labeledDiff(canonical: string, onDisk: string): string {
  return `--- canonical\n${canonical}\n+++ on disk\n${onDisk}\n`
}

export function syncCmd(
  root: string,
  env: Record<string, string | undefined>,
  opts: { yes: boolean; dryRun: boolean }
): SyncResult {
  void env
  const project = loadProject(root)
  const manifest = loadManifest(projectPaths(root).manifestJson)
  const repaired: string[] = []
  const needsApproval: { path: string; diff: string }[] = []

  for (const name of listCanonicalSkills(root)) {
    const canonicalRel = canonicalSkillRelPath(name)
    const canonicalAbs = join(root, canonicalRel)
    if (!exists(canonicalAbs)) continue
    const content = readText(canonicalAbs)
    if (!opts.dryRun) recordEntry(manifest, root, canonicalRel, 'canonical', name)

    for (const id of project.agents) {
      const adapter = adapterById(id)
      const rel = adapter.skillRelPath(name)
      const abs = join(root, rel)
      const state = verifyEntry(root, manifest, rel)
      if (state === 'unmanaged' && exists(abs)) continue
      if (state === 'ok' && readText(abs) === content) continue
      if (state === 'modified' && !opts.yes) {
        needsApproval.push({ path: rel, diff: labeledDiff(content, readText(abs)) })
        continue
      }
      if (!opts.dryRun) {
        adapter.projectSkill(root, manifest, name, content, { dryRun: false, force: true })
      }
      repaired.push(rel)
    }
  }

  if (!opts.dryRun) {
    for (const id of project.agents) {
      adapterById(id).projectHooks(root, loadHooks(root), { dryRun: false })
    }
    saveManifest(projectPaths(root).manifestJson, manifest)
  }
  return { repaired, needsApproval }
}
