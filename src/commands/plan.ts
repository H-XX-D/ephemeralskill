import { analyzeRepo, proposeSet } from '../analyze.js'
import { approveProposals, loadPlan, savePlan, type Plan } from '../plans.js'
import { loadProject } from './init.js'

export function planCmd(root: string): { plan: Plan } {
  const project = loadProject(root)
  const proposals = proposeSet(analyzeRepo(root), project.name)
  return { plan: savePlan(root, proposals) }
}

export function approveCmd(root: string, names: string[] | 'all'): Plan {
  const plan = loadPlan(root)
  approveProposals(plan, names)
  savePlan(root, plan.proposals)
  return plan
}
