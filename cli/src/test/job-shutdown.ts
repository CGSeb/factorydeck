import { expect, vi } from 'vitest';
import { KILL_AFTER_MS } from '../runner/process-group.ts';
import type { JobTest } from './job-fixtures.ts';

export async function shutDown(t: JobTest, graceMs = 5000): Promise<void> {
  t.context.stopRunner?.();
  let ended = t.ran === undefined;
  const end = (): void => {
    ended = true;
  };
  void t.ran?.then(end, end);
  const over = (): void => expect(ended).toBe(true);
  await vi.waitFor(over, { timeout: graceMs, interval: 10 }).catch(() =>
    vi.waitFor(
      () => {
        if (t.clock.waiting(KILL_AFTER_MS) > 0) t.clock.advance(KILL_AFTER_MS);
        over();
      },
      { timeout: 10_000, interval: 10 },
    ),
  );
  await t.ran;
}
