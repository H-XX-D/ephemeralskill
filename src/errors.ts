export class UsageError extends Error {}

export class CollisionError extends Error {}

export class ModifiedError extends Error {}

export class BlockedError extends Error {}

export function exitCodeFor(err: unknown): number {
  if (err instanceof CollisionError || err instanceof BlockedError) return 2
  return 1
}
