import { exists, readJson, writeJson } from './fsx.js'
import { projectPaths } from './paths.js'
import { UsageError } from './errors.js'
import type { Proposal } from './analyze.js'

export interface Plan {
  version: 1
  proposals: Proposal[]
}

export function savePlan(root: string, proposals: Proposal[]): Plan {
  const plan: Plan = { version: 1, proposals }
  writeJson(projectPaths(root).planJson, plan)
  return plan
}

export function loadPlan(root: string): Plan {
  const path = projectPaths(root).planJson
  if (!exists(path)) throw new UsageError('no plan found, run: esk plan')
  return readJson<Plan>(path)
}

export function approveProposals(plan: Plan, names: string[] | 'all'): void {
  if (names === 'all') {
    for (const p of plan.proposals) p.approved = true
    return
  }
  for (const name of names) {
    const found = plan.proposals.find((p) => p.name === name)
    if (!found) throw new UsageError(`no proposal named ${name}`)
    found.approved = true
  }
}
