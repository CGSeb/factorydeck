import { describe, expect, it } from 'vitest';
import { mapConcurrent } from './concurrent.ts';

describe('mapConcurrent', () => {
  it('keeps the order of the items whatever order the tasks end in', async () => {
    const gates = new Map<number, () => void>();
    const result = mapConcurrent(
      [1, 2, 3],
      3,
      (item) =>
        new Promise<number>((resolve) => {
          gates.set(item, () => resolve(item * 10));
        }),
    );
    for (const item of [3, 1, 2]) gates.get(item)?.();

    expect(await result).toEqual([10, 20, 30]);
  });

  it('never runs more tasks at once than the limit', async () => {
    let running = 0;
    let most = 0;
    const result = await mapConcurrent(
      Array.from({ length: 20 }, (_, index) => index),
      4,
      async (item) => {
        running += 1;
        most = Math.max(most, running);
        await Promise.resolve();
        running -= 1;
        return item;
      },
    );

    expect(most).toBe(4);
    expect(result).toHaveLength(20);
  });

  it('gives an empty list for no items', async () => {
    expect(await mapConcurrent([], 8, () => Promise.resolve(1))).toEqual([]);
  });
});
