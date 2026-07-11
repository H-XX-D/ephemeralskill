import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { UsageError } from './errors.js'

export interface ProjectPaths {
  root: string
  eskDir: string
  projectJson: string
  planJson: string
  manifestJson: string
  skillsDir: string
  hooksDir: string
  claudeDir: string
  claudeSkillsDir: string
  claudeSettings: string
}

export interface GlobalPaths {
  eskHome: string
  registryJson: string
  globalManifestJson: string
  claudeHome: string
  claudeSkillsDir: string
  managerSkillDir: string
  managerSkillFile: string
}

export function findRepoRoot(cwd: string): string {
  let dir = cwd
  for (;;) {
    if (existsSync(join(dir, '.git'))) return dir
    const parent = dirname(dir)
    if (parent === dir) {
      throw new UsageError(`not inside a git repository: ${cwd}`)
    }
    dir = parent
  }
}

export function projectPaths(root: string): ProjectPaths {
  const eskDir = join(root, '.esk')
  const claudeDir = join(root, '.claude')
  return {
    root,
    eskDir,
    projectJson: join(eskDir, 'project.json'),
    planJson: join(eskDir, 'plan.json'),
    manifestJson: join(eskDir, 'manifest.json'),
    skillsDir: join(eskDir, 'skills'),
    hooksDir: join(eskDir, 'hooks'),
    claudeDir,
    claudeSkillsDir: join(claudeDir, 'skills'),
    claudeSettings: join(claudeDir, 'settings.json')
  }
}

export function globalPaths(env: Record<string, string | undefined> = process.env): GlobalPaths {
  const eskHome = env.ESK_HOME ?? join(homedir(), '.esk')
  const claudeHome = env.ESK_CLAUDE_HOME ?? join(homedir(), '.claude')
  const managerSkillDir = join(claudeHome, 'skills', 'esk-manager')
  return {
    eskHome,
    registryJson: join(eskHome, 'registry.json'),
    globalManifestJson: join(eskHome, 'global-manifest.json'),
    claudeHome,
    claudeSkillsDir: join(claudeHome, 'skills'),
    managerSkillDir,
    managerSkillFile: join(managerSkillDir, 'SKILL.md')
  }
}
