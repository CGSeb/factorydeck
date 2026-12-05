export function waitOf(queuedAt: Date | null, startedAt: Date): number | null {
  return queuedAt === null
    ? null
    : Math.max(0, startedAt.getTime() - queuedAt.getTime());
}
