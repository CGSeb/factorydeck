/** Drops one test process runs at a time: each holds a connection until its checkpoint, and the server's connections are shared by every test process. */
const MAX_DROPS = 1;

const pending = new Set<Promise<void>>();
const failures: unknown[] = [];

/**
 * Starts dropping a scratch database without waiting for it: PostgreSQL forces a checkpoint for every dropped database, which takes seconds on a loaded server.
 * The drop runs while the next test does; `settleScratchDrops` waits for the last ones once the file is done.
 */
export function dropLater(drop: () => Promise<void>): void {
  const dropping = drop()
    .catch((error: unknown) => {
      failures.push(error);
    })
    .finally(() => pending.delete(dropping));
  pending.add(dropping);
}

/** Waits until fewer than `MAX_DROPS` drops are running, so a test process never holds more connections than one test database and one drop. */
export async function waitForDropSlot(): Promise<void> {
  while (pending.size >= MAX_DROPS) await Promise.race(pending);
}

/** Waits for every scratch database drop started so far, and fails with the first error one of them met. */
export async function settleScratchDrops(): Promise<void> {
  await Promise.all(pending);
  const failed = failures.splice(0);
  if (failed.length > 0) throw failed[0];
}
