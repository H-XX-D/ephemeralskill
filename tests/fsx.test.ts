import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256, sha256File, readJson, readJsonOr, writeJson, writeText, readText, exists, listDirs } from '../src/fsx.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'esk-fsx-'))

describe('sha256', () => {
  it('hashes known input to the known digest', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('hashes file bytes identically to the string content', () => {
    const dir = tmp()
    const p = join(dir, 'a.txt')
    writeText(p, 'abc')
    expect(sha256File(p)).toBe(sha256('abc'))
  })
})

describe('json helpers', () => {
  it('roundtrips nested values and creates parent dirs', () => {
    const dir = tmp()
    const p = join(dir, 'deep', 'nested', 'x.json')
    const value = { a: 1, b: { c: ['x', 'y'], d: null } }
    writeJson(p, value)
    expect(readJson(p)).toEqual(value)
  })

  it('readJson throws on a missing file, readJsonOr falls back', () => {
    const dir = tmp()
    const p = join(dir, 'absent.json')
    expect(() => readJson(p)).toThrow()
    expect(readJsonOr(p, { ok: true })).toEqual({ ok: true })
  })
})

describe('text and dirs', () => {
  it('roundtrips arbitrary strings through writeText/readText', () => {
    const dir = tmp()
    fc.assert(
      fc.property(fc.string(), (s) => {
        const p = join(dir, 'prop.txt')
        writeText(p, s)
        return readText(p) === s
      })
    )
  })

  it('exists reflects the filesystem and listDirs lists only directories', () => {
    const dir = tmp()
    expect(exists(join(dir, 'nope'))).toBe(false)
    writeText(join(dir, 'file.txt'), 'x')
    writeText(join(dir, 'sub', 'inner.txt'), 'y')
    expect(exists(join(dir, 'file.txt'))).toBe(true)
    expect(listDirs(dir)).toEqual(['sub'])
    expect(listDirs(join(dir, 'missing'))).toEqual([])
  })
})
