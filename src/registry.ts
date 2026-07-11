import { readJsonOr, writeJson } from './fsx.js'

export interface RegistryEntry {
  repo: string
  agent: string
  kind: 'skill' | 'hook'
  name: string
  path: string
}

export interface Registry {
  version: 1
  entries: RegistryEntry[]
}

export function loadRegistry(path: string): Registry {
  return readJsonOr<Registry>(path, { version: 1, entries: [] })
}

export function saveRegistry(path: string, registry: Registry): void {
  writeJson(path, registry)
}

export function attach(registry: Registry, entry: RegistryEntry): void {
  const existing = registry.entries.find(
    (e) => e.repo === entry.repo && e.agent === entry.agent && e.kind === entry.kind && e.name === entry.name
  )
  if (existing) {
    existing.path = entry.path
    return
  }
  registry.entries.push(entry)
}

export function detachRepo(registry: Registry, repo: string): void {
  registry.entries = registry.entries.filter((e) => e.repo !== repo)
}

export function entriesFor(registry: Registry, repo: string): RegistryEntry[] {
  return registry.entries.filter((e) => e.repo === repo)
}
