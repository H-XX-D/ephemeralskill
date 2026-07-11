import { claudeAdapter } from './claude.js'
import type { AgentAdapter } from './types.js'

export function adapters(): AgentAdapter[] {
  return [claudeAdapter]
}

export function detectAgents(root: string): string[] {
  return adapters()
    .filter((a) => a.detect(root))
    .map((a) => a.id)
}

export function adapterById(id: string): AgentAdapter {
  const found = adapters().find((a) => a.id === id)
  if (!found) throw new Error(`unknown agent: ${id}`)
  return found
}
