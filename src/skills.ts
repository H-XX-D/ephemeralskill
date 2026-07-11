import { join } from 'node:path'
import { CollisionError, ModifiedError } from './errors.js'
import { exists, listDirs, writeText } from './fsx.js'
import { recordEntry, verifyEntry, type Manifest } from './manifest.js'
import { projectPaths } from './paths.js'

export interface Skill {
  name: string
  description: string
  body: string
}

const SAFE_SCALAR = /^[A-Za-z0-9][A-Za-z0-9 _.,()/-]*$/

function scalar(value: string): string {
  return SAFE_SCALAR.test(value) && !value.endsWith(' ') ? value : JSON.stringify(value)
}

function unscalar(raw: string): string {
  return raw.startsWith('"') ? (JSON.parse(raw) as string) : raw
}

export function serializeSkill(skill: Skill): string {
  return `---\nname: ${scalar(skill.name)}\ndescription: ${scalar(skill.description)}\n---\n${skill.body}`
}

export function parseSkill(md: string): Skill {
  if (!md.startsWith('---\n')) throw new Error('skill document has no frontmatter block')
  const end = md.indexOf('\n---\n', 4)
  if (end === -1) throw new Error('skill document has no frontmatter block')
  const header = md.slice(4, end)
  const body = md.slice(end + 5)
  const fields: Record<string, string> = {}
  for (const line of header.split('\n')) {
    const sep = line.indexOf(': ')
    if (sep === -1) continue
    fields[line.slice(0, sep)] = unscalar(line.slice(sep + 2))
  }
  const name = fields.name
  if (name === undefined) throw new Error('skill frontmatter is missing name')
  return { name, description: fields.description ?? '', body }
}

export function canonicalSkillRelPath(name: string): string {
  return join('.esk', 'skills', name, 'SKILL.md')
}

export function writeCanonicalSkill(
  root: string,
  manifest: Manifest,
  skill: Skill,
  opts?: { force?: boolean }
): string {
  const rel = canonicalSkillRelPath(skill.name)
  const abs = join(root, rel)
  const state = verifyEntry(root, manifest, rel)
  if (exists(abs) && state === 'unmanaged') {
    throw new CollisionError(`refusing to overwrite unmanaged canonical skill: ${rel}`)
  }
  if (state === 'modified' && !opts?.force) {
    throw new ModifiedError(`canonical skill was modified by hand, use force to overwrite: ${rel}`)
  }
  writeText(abs, serializeSkill(skill))
  recordEntry(manifest, root, rel, 'canonical', skill.name)
  return rel
}

export function listCanonicalSkills(root: string): string[] {
  return listDirs(projectPaths(root).skillsDir)
}
