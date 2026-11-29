const pending = new Set<Promise<unknown>>();

/**
 * Starts dropping a scratch database without waiting for it: PostgreSQL forces a checkpoint for every dropped database, which takes seconds on a loaded server.
 * The drops of a test file run together and share their checkpoints; `settleScratchDrops` waits for them once the file is done.
 */
export function dropLater(drop: () => Promise<void>): void {
  const dropping = drop();
  pending.add(dropping);
  dropping.then(
    () => pending.delete(dropping),
    () => undefined,
  );
}

/** Waits for every scratch database drop started so far, and fails with the first error one of them met. */
export async function settleScratchDrops(): Promise<void> {
  const results = await Promise.allSettled(pending);
  pending.clear();
  const failed = results.find((result) => result.status === 'rejected');
  if (failed !== undefined) throw failed.reason;
}
