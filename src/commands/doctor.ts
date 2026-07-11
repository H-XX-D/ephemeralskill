import { exists, readJson } from '../fsx.js'
import { loadManifest, verifyEntry } from '../manifest.js'
import { globalPaths, projectPaths } from '../paths.js'

export interface Finding {
  kind: 'registry' | 'manifest' | 'plan' | 'project'
  detail: string
}

export function doctorCmd(root: string, env: Record<string, string | undefined>): { findings: Finding[] } {
  const findings: Finding[] = []
  const gp = globalPaths(env)
  const pp = projectPaths(root)

  if (exists(gp.registryJson)) {
    try {
      readJson(gp.registryJson)
    } catch (err) {
      findings.push({ kind: 'registry', detail: `registry is unreadable: ${String(err)}` })
    }
  }

  let manifest
  try {
    manifest = loadManifest(pp.manifestJson)
  } catch (err) {
    findings.push({ kind: 'manifest', detail: `manifest is unreadable: ${String(err)}` })
  }
  if (manifest) {
    for (const entry of manifest.entries) {
      if (verifyEntry(root, manifest, entry.path) === 'missing') {
        findings.push({ kind: 'manifest', detail: `managed file is missing: ${entry.path}` })
      }
    }
  }

  if (exists(pp.planJson)) {
    try {
      readJson(pp.planJson)
    } catch (err) {
      findings.push({ kind: 'plan', detail: `plan is unreadable: ${String(err)}` })
    }
  }
  if (exists(pp.eskDir) && !exists(pp.projectJson)) {
    findings.push({ kind: 'project', detail: '.esk exists but project.json is missing, run: esk init' })
  }

  return { findings }
}
