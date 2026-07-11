import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { dirname } from 'node:path'

export function sha256(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex')
}

export function sha256File(path: string): string {
  return sha256(readFileSync(path))
}

export function exists(path: string): boolean {
  return existsSync(path)
}

export function ensureDir(path: string): void {
  mkdirSync(path, { recursive: true })
}

export function readText(path: string): string {
  return readFileSync(path, 'utf8')
}

export function writeText(path: string, content: string): void {
  ensureDir(dirname(path))
  writeFileSync(path, content, 'utf8')
}

export function readJson<T>(path: string): T {
  return JSON.parse(readText(path)) as T
}

export function readJsonOr<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback
  return readJson<T>(path)
}

export function writeJson(path: string, value: unknown): void {
  writeText(path, JSON.stringify(value, null, 2) + '\n')
}

export function realpathIfExists(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

export function listDirs(path: string): string[] {
  if (!existsSync(path)) return []
  return readdirSync(path, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
}
