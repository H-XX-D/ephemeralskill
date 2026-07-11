import { rmSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { CollisionError, ModifiedError } from '../errors.js'
import { exists, writeText } from '../fsx.js'
import { MANAGER_SKILL } from '../manager-skill.js'
import { forgetEntry, loadManifest, recordEntry, saveManifest, verifyEntry } from '../manifest.js'
import { globalPaths } from '../paths.js'

export function installCmd(
  env: Record<string, string | undefined>,
  opts: { yes: boolean; dryRun: boolean }
): { installed: string } {
  const gp = globalPaths(env)
  const manifest = loadManifest(gp.globalManifestJson)
  const rel = relative(gp.claudeHome, gp.managerSkillFile)
  const state = verifyEntry(gp.claudeHome, manifest, rel)
  if (exists(gp.managerSkillFile) && state === 'unmanaged') {
    throw new CollisionError(`refusing to overwrite unmanaged file: ${gp.managerSkillFile}`)
  }
  if (state === 'modified' && !opts.yes) {
    throw new ModifiedError(`manager skill was modified by hand, rerun with --yes to overwrite: ${gp.managerSkillFile}`)
  }
  if (opts.dryRun) return { installed: gp.managerSkillFile }
  writeText(gp.managerSkillFile, MANAGER_SKILL)
  recordEntry(manifest, gp.claudeHome, rel, 'global', 'esk-manager')
  saveManifest(gp.globalManifestJson, manifest)
  return { installed: gp.managerSkillFile }
}

export function uninstallCmd(
  env: Record<string, string | undefined>,
  opts: { yes: boolean; dryRun: boolean }
): { removed: string[] } {
  const gp = globalPaths(env)
  const manifest = loadManifest(gp.globalManifestJson)
  const removed: string[] = []
  for (const entry of [...manifest.entries]) {
    const state = verifyEntry(gp.claudeHome, manifest, entry.path)
    if (state === 'modified' && !opts.yes) {
      throw new ModifiedError(`esk-owned file was modified by hand, rerun with --yes to remove: ${entry.path}`)
    }
    if (opts.dryRun) continue
    if (state !== 'missing') {
      rmSync(dirname(join(gp.claudeHome, entry.path)), { recursive: true })
    }
    forgetEntry(manifest, entry.path)
    removed.push(entry.path)
  }
  if (!opts.dryRun) {
    for (const owned of [gp.registryJson, gp.globalManifestJson]) {
      if (exists(owned)) {
        rmSync(owned)
        removed.push(owned)
      }
    }
  }
  return { removed }
}
