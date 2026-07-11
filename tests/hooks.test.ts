import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeHook, validateHook, saveHook, loadHooks } from '../src/hooks.js'
import { verifyEntry, type Manifest } from '../src/manifest.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'esk-hooks-'))
const empty = (): Manifest => ({ version: 1, entries: [] })

describe('makeHook', () => {
  it('defaults to disabled and requiring approval', () => {
    const h = makeHook({ name: 'protect-generated', event: 'pre-tool', command: 'esk-check-generated', description: 'Block writes under src/generated/' })
    expect(h.enabled).toBe(false)
    expect(h.requiresApproval).toBe(true)
    expect(h.timeoutMs).toBeGreaterThan(0)
  })
})

describe('validateHook', () => {
  it('rejects a hook without a command', () => {
    const h = makeHook({ name: 'x', event: 'pre-tool', command: '', description: 'd' })
    expect(() => validateHook(h)).toThrow(/command/)
  })

  it('rejects an unknown lifecycle event', () => {
    const h = makeHook({ name: 'x', event: 'sometime' as never, command: 'c', description: 'd' })
    expect(() => validateHook(h)).toThrow(/event/)
  })

  it('rejects a non-positive timeout', () => {
    const h = makeHook({ name: 'x', event: 'pre-tool', command: 'c', description: 'd', timeoutMs: 0 })
    expect(() => validateHook(h)).toThrow(/timeout/)
  })
})

describe('hook persistence', () => {
  it('saves under .esk/hooks with ownership and loads back', () => {
    const root = tmp()
    const m = empty()
    const h = makeHook({ name: 'completion-gate', event: 'pre-completion', command: 'npm test', description: 'Require tests before done claims' })
    saveHook(root, m, h)
    expect(verifyEntry(root, m, join('.esk', 'hooks', 'completion-gate.hook.json'))).toBe('ok')
    expect(loadHooks(root)).toEqual([h])
  })

  it('loads empty when no hooks exist', () => {
    expect(loadHooks(tmp())).toEqual([])
  })
})
