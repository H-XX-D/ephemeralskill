# EphemeralSkill (esk)

Project-scoped agent skills and hooks with sanitized switching between
repositories. Built from `docs/plans/2026-07-11-esk-v1.md`, which was derived
from the EphemeralSkill product spec.

One global manager skill stays installed everywhere. Each repository carries
its own local set of skills and hooks, created from evidence found in the
repository, owned and repaired by esk, and detached cleanly when you switch
to another repository.

```text
global developer skills + current repository skills and hooks = effective agent setup
```

## Install

```bash
npm install
npm run build
node dist/cli.js install     # or: npm link, then use `esk`
```

Requires Node 20 or newer. No runtime dependencies.

## Quickstart

```bash
cd your-repo
esk init          # create the project record, discover existing skills
esk plan          # read-only analysis, proposes the smallest useful set
esk approve --all # or: esk approve <name> ...
esk specialize    # create approved skills and hooks (hooks stay disabled)
esk enable completion-gate   # turn a hook on after reviewing it
esk list
esk status
```

Switching repositories:

```bash
esk sanitize --from /path/to/repo-a --to /path/to/repo-b
```

Sanitize detaches repo A's capability from the active registry, loads repo
B's existing set, verifies no repo A path remains active, and leaves repo A's
saved set on disk for the next time you return. Registry cleanup cannot erase
already-loaded conversation context, so it always recommends a fresh agent
session.

## Commands

| Command | Purpose |
| --- | --- |
| `esk install` | Install the global esk manager skill. |
| `esk uninstall` | Remove only esk-owned global files. |
| `esk init` | Initialize the current repository. |
| `esk plan` | Analyze the repository and propose a local set. |
| `esk approve <name>... \| --all` | Approve proposals from the current plan. |
| `esk specialize` | Create approved project-local skills and hooks. |
| `esk add <name>` | Add one project-local skill. |
| `esk remove <name>` | Remove one managed project-local skill. |
| `esk enable <hook>` / `esk disable <hook>` | Toggle a project hook. |
| `esk list` | List global and current-project capabilities. |
| `esk status` | Show ownership, modifications, and drift. |
| `esk sync` | Repair managed agent-specific projections. |
| `esk sanitize --from <a> --to <b>` | Switch the active set between repositories. |
| `esk doctor` | Diagnose discovery and projection problems. |

Mutating commands accept `--dry-run`. Inspection commands accept `--json`.
Exit codes: 0 success, 1 error, 2 collision or blocked verification.

## Ownership rules

- esk edits only files it owns; every managed file is recorded with a content
  hash in a manifest (`.esk/manifest.json` per project, global manifest under
  `$ESK_HOME`).
- A file esk does not own is never overwritten: collisions fail with exit 2.
- A managed file you edited by hand is never overwritten silently: sync and
  reinstall report a diff and require `--yes`.
- Existing skills are discovered, listed, and preserved, never adopted.
- New hooks are created disabled and require an explicit `esk enable`.
- Repository analysis reads files only; it never executes repository code
  (a test asserts the analyzer cannot reference process-spawning APIs).

## Data layout

```text
$ESK_HOME/                    global state (default ~/.esk, env-overridable)
  registry.json               the active capability registry
  global-manifest.json        esk-owned global files
$ESK_CLAUDE_HOME/skills/esk-manager/SKILL.md   the one global manager skill
repo/.esk/                    per-repository, committable
  project.json                project record (name, agents, discovered set)
  plan.json                   proposals with approval flags
  skills/<name>/SKILL.md      canonical skills
  hooks/<name>.hook.json      hook definitions
  manifest.json               ownership records
repo/.claude/skills/          claude-code projections of canonical skills
repo/.claude/settings.json    enabled hooks, esk entries marked eskManaged
```

Agent adapters live behind one interface (`src/agents/types.ts`); claude-code
is the v1 adapter and others can be added without touching the core.

## Test honesty

- Every test was written before its implementation and observed failing for
  the right reason (missing module or wrong behavior) before turning green.
  The commit history carries this ordering.
- The acceptance test `tests/acceptance/fixed-point.test.ts` is the
  definition of done. It was written from the spec's success condition before
  the CLI existed, runs the built CLI as a subprocess across two real git
  repositories, and is hash-pinned (`.fixed-point.sha`, checked by
  `npm run check:fixed-point`). Editing it is a product decision.
- Coverage (v8): 80.0 percent lines, 64.4 percent branches overall.
  `src/cli.ts` and `src/errors.ts` report 0 in-process coverage because they
  are exercised through subprocesses in the e2e and acceptance tests, which
  v8 cannot attribute.
- Mutation (Stryker on the six core modules, unit suite only): 77.2 percent
  total, 78.5 percent on covered code, 366 killed, 100 survived, 8 without
  coverage. Most survivors are string-literal mutations of the generated
  skill prose in `analyze.ts`, which change wording rather than behavior.
  Mutants a reviewer should treat as real gaps: reordering or dropping
  entries in the lockfile priority list, and the uncovered branches of
  `doctor` (unreadable manifest) and `remove` (agent list mismatch).
- Four CLI behaviors were additionally validated by hand-mutating the
  implementation (unknown command exiting 0, collisions exiting 1, dry-run
  writing, status dropping entries); each mutant was killed by exactly one
  test.
- A live run exposed a real bug the suite had missed: sanitize compared raw
  path strings, so on macOS the `/var` vs `/private/var` spellings left the
  source set attached. The fix is covered by a regression test that was
  observed failing first (`tests/sanitize-symlink.test.ts`).

## What it is not

Not an AI agent, not a model provider, not a dependency manager, not a secret
manager, and not a system that erases model conversation context. It is a
developer-experience layer for building, scoping, switching, and maintaining
repository-specific agent behavior.
