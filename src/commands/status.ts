import { loadManifest, verifyEntry, type Role, type VerifyResult } from '../manifest.js'
import { projectPaths } from '../paths.js'

export interface StatusFile {
  path: string
  name: string
  role: Role
  state: VerifyResult
}

export function statusCmd(root: string): { files: StatusFile[] } {
  const manifest = loadManifest(projectPaths(root).manifestJson)
  return {
    files: manifest.entries.map((e) => ({
      path: e.path,
      name: e.name,
      role: e.role,
      state: verifyEntry(root, manifest, e.path)
    }))
  }
}
