import { onTestFinished, vi } from 'vitest';

/** Makes one method of the storage throw until the test ends: `vi.restoreAllMocks` leaves a spy on the storage prototype in place, so the next test of a shuffled run would still find the storage blocked. */
export function blockStorage(method: 'getItem' | 'setItem'): void {
  const spy = vi.spyOn(Storage.prototype, method).mockImplementation(() => {
    throw new Error('blocked');
  });
  onTestFinished(() => {
    spy.mockRestore();
  });
}
