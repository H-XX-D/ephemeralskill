import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadRegistry, saveRegistry, attach, detachRepo, entriesFor, type Registry } from '../src/registry.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'esk-registry-'))
const empty = (): Registry => ({ version: 1, entries: [] })

describe('registry', () => {
  it('loads an absent registry as empty and roundtrips saves', () => {
    const p = join(tmp(), 'registry.json')
    expect(loadRegistry(p)).toEqual(empty())
    const r = empty()
    attach(r, { repo: '/repo-a', agent: 'claude-code', kind: 'skill', name: 's1', path: '/repo-a/.claude/skills/s1/SKILL.md' })
    saveRegistry(p, r)
    expect(loadRegistry(p)).toEqual(r)
  })

  it('attach is idempotent per (repo, agent, kind, name)', () => {
    const r = empty()
    const e = { repo: '/a', agent: 'claude-code', kind: 'skill' as const, name: 's', path: '/a/x' }
    attach(r, e)
    attach(r, { ...e, path: '/a/y' })
    expect(r.entries.length).toBe(1)
    expect(r.entries[0]?.path).toBe('/a/y')
  })

  it('detachRepo removes only that repo and entriesFor scopes by repo', () => {
    const r = empty()
    attach(r, { repo: '/a', agent: 'claude-code', kind: 'skill', name: 's1', path: '/a/1' })
    attach(r, { repo: '/b', agent: 'claude-code', kind: 'hook', name: 'h1', path: '/b/1' })
    detachRepo(r, '/a')
    expect(entriesFor(r, '/a')).toEqual([])
    expect(entriesFor(r, '/b').length).toBe(1)
  })
})
