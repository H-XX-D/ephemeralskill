import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { savePlan, loadPlan, approveProposals, type Plan } from '../src/plans.js'
import type { Proposal } from '../src/analyze.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'esk-plans-'))

const proposals = (): Proposal[] => [
  { kind: 'skill', name: 'a-build', evidence: ['package.json'], approved: false, body: 'b' },
  { kind: 'skill', name: 'a-test', evidence: ['vitest.config.ts'], approved: false, body: 'b' },
  { kind: 'hook', name: 'completion-gate', evidence: ['package.json'], approved: false }
]

describe('plan persistence', () => {
  it('saves and loads a plan through .esk/plan.json', () => {
    const root = tmp()
    savePlan(root, proposals())
    const plan = loadPlan(root)
    expect(plan.proposals.map((p) => p.name)).toEqual(['a-build', 'a-test', 'completion-gate'])
  })

  it('loadPlan throws when no plan exists', () => {
    expect(() => loadPlan(tmp())).toThrow(/plan/i)
  })
})

describe('approveProposals', () => {
  it('approves only the named proposals', () => {
    const plan: Plan = { version: 1, proposals: proposals() }
    approveProposals(plan, ['a-test'])
    expect(plan.proposals.find((p) => p.name === 'a-test')?.approved).toBe(true)
    expect(plan.proposals.find((p) => p.name === 'a-build')?.approved).toBe(false)
  })

  it('approves everything with the all marker', () => {
    const plan: Plan = { version: 1, proposals: proposals() }
    approveProposals(plan, 'all')
    expect(plan.proposals.every((p) => p.approved)).toBe(true)
  })

  it('throws on an unknown proposal name', () => {
    const plan: Plan = { version: 1, proposals: proposals() }
    expect(() => approveProposals(plan, ['nope'])).toThrow(/nope/)
  })
})
