import { join } from 'node:path'
import { exists, readJsonOr, sha256File, writeJson } from './fsx.js'

export type Role = 'canonical' | 'projection' | 'global'

export interface ManifestEntry {
  path: string
  sha256: string
  role: Role
  name: string
  agent?: string
}

export interface Manifest {
  version: 1
  entries: ManifestEntry[]
}

export type VerifyResult = 'ok' | 'modified' | 'missing' | 'unmanaged'

export function loadManifest(path: string): Manifest {
  return readJsonOr<Manifest>(path, { version: 1, entries: [] })
}

export function saveManifest(path: string, manifest: Manifest): void {
  writeJson(path, manifest)
}

export function findEntry(manifest: Manifest, relPath: string): ManifestEntry | undefined {
  return manifest.entries.find((e) => e.path === relPath)
}

export function recordEntry(
  manifest: Manifest,
  root: string,
  relPath: string,
  role: Role,
  name: string,
  agent?: string
): ManifestEntry {
  const hash = sha256File(join(root, relPath))
  const existing = findEntry(manifest, relPath)
  if (existing) {
    existing.sha256 = hash
    existing.role = role
    existing.name = name
    if (agent !== undefined) existing.agent = agent
    return existing
  }
  const entry: ManifestEntry = agent === undefined
    ? { path: relPath, sha256: hash, role, name }
    : { path: relPath, sha256: hash, role, name, agent }
  manifest.entries.push(entry)
  return entry
}

export function forgetEntry(manifest: Manifest, relPath: string): void {
  manifest.entries = manifest.entries.filter((e) => e.path !== relPath)
}

export function verifyEntry(root: string, manifest: Manifest, relPath: string): VerifyResult {
  const entry = findEntry(manifest, relPath)
  if (!entry) return 'unmanaged'
  const abs = join(root, relPath)
  if (!exists(abs)) return 'missing'
  return sha256File(abs) === entry.sha256 ? 'ok' : 'modified'
}
