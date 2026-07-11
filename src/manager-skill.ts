export const MANAGER_SKILL = `---
name: esk-manager
description: Use when setting up, inspecting, or switching repository-specific agent skills and hooks with the esk tool, or when a repository has no project-local skill set yet.
---
# EphemeralSkill manager

You manage project-scoped agent capability with the esk CLI. Global skills
stay installed everywhere; each repository carries its own local set.

## Workflow

1. \`esk init\` in a repository to create its project record.
2. \`esk plan\` to analyze evidence (manifests, CI, migrations, docs) and
   propose the smallest useful local set. Analysis never runs repo code.
3. Review proposals, then \`esk approve <name>\` or \`esk approve --all\`.
4. \`esk specialize\` to create approved skills and hooks. Hooks start
   disabled; \`esk enable <name>\` turns one on after human approval.
5. \`esk list\` and \`esk status\` to inspect; \`esk sync\` to repair managed
   projections; \`esk doctor\` to diagnose.
6. \`esk sanitize --from <repo-a> --to <repo-b>\` when switching repositories.
   Registry cleanup does not erase loaded conversation context: start a
   fresh agent session after sanitizing.

## Rules

- Never edit files esk does not own; collisions fail rather than overwrite.
- Existing project skills are preserved and never adopted automatically.
- Do not duplicate global expertise in project skills; capture only what is
  particular to the repository.
- Mutating commands accept --dry-run; verify before writing when unsure.
`
