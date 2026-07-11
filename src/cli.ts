#!/usr/bin/env node
import { exitCodeFor, UsageError } from './errors.js'
import { findRepoRoot } from './paths.js'
import { initCmd } from './commands/init.js'
import { planCmd, approveCmd } from './commands/plan.js'
import { specializeCmd } from './commands/specialize.js'
import { addCmd } from './commands/add.js'
import { removeCmd } from './commands/remove.js'
import { listCmd } from './commands/list.js'
import { statusCmd } from './commands/status.js'
import { syncCmd } from './commands/sync.js'
import { doctorCmd } from './commands/doctor.js'
import { enableCmd, disableCmd } from './commands/hooks-toggle.js'
import { installCmd, uninstallCmd } from './commands/install.js'
import { sanitizeCmd } from './commands/sanitize.js'

const USAGE = `usage: esk <command> [args]

  install                      install the global esk manager skill
  uninstall                    remove only esk-owned global files
  init                         initialize the current repository
  plan                         analyze the repository and propose a local set
  approve <name>... | --all    approve proposals from the current plan
  specialize                   create approved project-local skills and hooks
  add <name>                   add one project-local skill
  remove <name>                remove one managed project-local skill
  enable <hook>                enable a project hook (projects it to agents)
  disable <hook>               disable a project hook
  list                         list global and current-project capabilities
  status                       show ownership, modifications, and drift
  sync                         repair managed agent-specific projections
  sanitize --from <a> --to <b> switch the active set between repositories
  doctor                       diagnose discovery and projection problems

flags: --dry-run --json --yes --all --from <path> --to <path>`

interface Flags {
  dryRun: boolean
  json: boolean
  yes: boolean
  all: boolean
  from?: string
  to?: string
}

function parse(argv: string[]): { cmd: string; positionals: string[]; flags: Flags } {
  const [cmd = '', ...rest] = argv
  const flags: Flags = { dryRun: false, json: false, yes: false, all: false }
  const positionals: string[] = []
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] ?? ''
    if (arg === '--dry-run') flags.dryRun = true
    else if (arg === '--json') flags.json = true
    else if (arg === '--yes') flags.yes = true
    else if (arg === '--all') flags.all = true
    else if (arg === '--from') flags.from = rest[++i]
    else if (arg === '--to') flags.to = rest[++i]
    else if (arg.startsWith('--')) throw new UsageError(`unknown flag: ${arg}`)
    else positionals.push(arg)
  }
  return { cmd, positionals, flags }
}

function out(value: unknown, flags: Flags, human: (v: never) => string): void {
  if (flags.json) {
    console.log(JSON.stringify(value, null, 2))
    return
  }
  console.log(human(value as never))
}

function requireName(positionals: string[], what: string): string {
  const name = positionals[0]
  if (!name) throw new UsageError(`missing ${what}`)
  return name
}

export function main(argv: string[], cwd: string, env: Record<string, string | undefined>): number {
  const { cmd, positionals, flags } = parse(argv)
  try {
    switch (cmd) {
      case 'install': {
        const res = installCmd(env, { yes: flags.yes, dryRun: flags.dryRun })
        out(res, flags, (r: { installed: string }) => `installed manager skill: ${r.installed}`)
        return 0
      }
      case 'uninstall': {
        const res = uninstallCmd(env, { yes: flags.yes, dryRun: flags.dryRun })
        out(res, flags, (r: { removed: string[] }) => `removed:\n${r.removed.join('\n')}`)
        return 0
      }
      case 'init': {
        const res = initCmd(cwd)
        out(res, flags, (r: ReturnType<typeof initCmd>) =>
          r.created ? `initialized ${r.project.name} at ${r.root}` : `already initialized: ${r.root}`
        )
        return 0
      }
      case 'plan': {
        const root = findRepoRoot(cwd)
        const res = planCmd(root)
        out(res, flags, (r: ReturnType<typeof planCmd>) =>
          r.plan.proposals.length === 0
            ? 'no proposals, repository has no detectable evidence'
            : r.plan.proposals
                .map((p, i) => `${i + 1}. [${p.kind}] ${p.name}\n   evidence: ${p.evidence.join(', ')}`)
                .join('\n') + '\napprove with: esk approve <name> | --all'
        )
        return 0
      }
      case 'approve': {
        const root = findRepoRoot(cwd)
        const names = flags.all ? ('all' as const) : positionals
        if (names !== 'all' && names.length === 0) throw new UsageError('missing proposal name, or use --all')
        const plan = approveCmd(root, names)
        out(plan, flags, () => `approved: ${flags.all ? 'all proposals' : positionals.join(', ')}`)
        return 0
      }
      case 'specialize': {
        const root = findRepoRoot(cwd)
        const res = specializeCmd(root, env, { dryRun: flags.dryRun })
        out(res, flags, (r: ReturnType<typeof specializeCmd>) =>
          flags.dryRun
            ? `would write:\n${r.wouldWrite.join('\n')}`
            : `created: ${r.created.map((c) => c.name).join(', ') || 'nothing'}${
                r.skipped.length ? `\nskipped (unapproved): ${r.skipped.join(', ')}` : ''
              }`
        )
        return 0
      }
      case 'add': {
        const root = findRepoRoot(cwd)
        const res = addCmd(root, env, requireName(positionals, 'skill name'), { dryRun: flags.dryRun })
        out(res, flags, (r: ReturnType<typeof addCmd>) =>
          flags.dryRun ? `would write:\n${r.wouldWrite.join('\n')}` : `added ${r.name}:\n${r.paths.join('\n')}`
        )
        return 0
      }
      case 'remove': {
        const root = findRepoRoot(cwd)
        const res = removeCmd(root, env, requireName(positionals, 'skill name'), { dryRun: flags.dryRun })
        out(res, flags, (r: { removed: string[] }) => `removed:\n${r.removed.join('\n')}`)
        return 0
      }
      case 'enable':
      case 'disable': {
        const root = findRepoRoot(cwd)
        const name = requireName(positionals, 'hook name')
        if (cmd === 'enable') enableCmd(root, env, name)
        else disableCmd(root, env, name)
        out({ name, enabled: cmd === 'enable' }, flags, () => `${cmd}d hook: ${name}`)
        return 0
      }
      case 'list': {
        const root = findRepoRoot(cwd)
        const res = listCmd(root, env)
        out(res, flags, (r: ReturnType<typeof listCmd>) =>
          [
            `global:\n  esk-manager ${r.global.managerInstalled ? '(installed)' : '(not installed)'}`,
            'project skills:',
            ...r.project.skills.map((s) => `  ${s.name}${s.managed ? '' : ' (unmanaged)'}`),
            'project hooks:',
            ...r.project.hooks.map((h) => `  ${h.name} ${h.enabled ? '(enabled)' : '(disabled)'}`)
          ].join('\n')
        )
        return 0
      }
      case 'status': {
        const root = findRepoRoot(cwd)
        const res = statusCmd(root)
        out(res, flags, (r: ReturnType<typeof statusCmd>) =>
          r.files.length === 0
            ? 'no managed files'
            : r.files.map((f) => `${f.state.padEnd(9)} ${f.role.padEnd(10)} ${f.path}`).join('\n')
        )
        return 0
      }
      case 'sync': {
        const root = findRepoRoot(cwd)
        const res = syncCmd(root, env, { yes: flags.yes, dryRun: flags.dryRun })
        out(res, flags, (r: ReturnType<typeof syncCmd>) =>
          [
            r.repaired.length ? `repaired:\n${r.repaired.join('\n')}` : 'nothing to repair',
            ...r.needsApproval.map((n) => `needs approval (rerun with --yes): ${n.path}\n${n.diff}`)
          ].join('\n')
        )
        return 0
      }
      case 'sanitize': {
        if (!flags.from || !flags.to) throw new UsageError('sanitize requires --from <path> and --to <path>')
        const res = sanitizeCmd(env, { from: flags.from, to: flags.to, dryRun: flags.dryRun })
        out(res, flags, (r: ReturnType<typeof sanitizeCmd>) =>
          `detached ${r.detached}, attached ${r.attached}\n${r.message}`
        )
        return 0
      }
      case 'doctor': {
        const root = findRepoRoot(cwd)
        const res = doctorCmd(root, env)
        out(res, flags, (r: ReturnType<typeof doctorCmd>) =>
          r.findings.length === 0
            ? 'no problems found'
            : r.findings.map((f) => `${f.kind}: ${f.detail}`).join('\n')
        )
        return res.findings.length === 0 ? 0 : 1
      }
      default:
        console.error(USAGE)
        return 1
    }
  } catch (err) {
    if (err instanceof Error) console.error(`esk: ${err.message}`)
    else console.error(`esk: ${String(err)}`)
    return exitCodeFor(err)
  }
}

process.exit(main(process.argv.slice(2), process.cwd(), process.env))
