import { expect, mocked, waitFor } from 'storybook/test';

/**
 * Holds the answers a story's loader gives after its first one until the
 * story's play function opens the gate. The page's refresh timer still runs
 * for real, but what it brings only lands once the play has checked the
 * screen before it, so the check never races the timer on a slow machine.
 * Create one gate per story, call `close()` when the story's loader is
 * created and `open()` from the play function.
 */
export interface StoryGate {
  close: () => void;
  open: () => void;
  passed: () => Promise<void>;
}

export function storyGate(): StoryGate {
  let opened = false;
  let waiting: (() => void)[] = [];
  return {
    close: () => {
      opened = false;
      waiting = [];
    },
    open: () => {
      opened = true;
      for (const pass of waiting) pass();
      waiting = [];
    },
    passed: () =>
      opened
        ? Promise.resolve()
        : new Promise((pass) => {
            waiting.push(pass);
          }),
  };
}

/**
 * A loader whose first call answers at once and whose later calls answer
 * once `gate` is open. `answer` gets the 1-based number of the call.
 */
export function heldAfterFirst<A extends unknown[], T>(
  gate: StoryGate,
  answer: (call: number, ...args: A) => T,
): (...args: A) => Promise<T> {
  gate.close();
  let calls = 0;
  return async (...args) => {
    calls += 1;
    const call = calls;
    if (call > 1) await gate.passed();
    return answer(call, ...args);
  };
}

/**
 * Waits until each mocked loader has been called `count` more times, so a
 * story checks that a refresh kept something after the refreshes really
 * landed, however slow the machine is, instead of after a fixed delay.
 */
export async function afterRefreshes(
  loaders: readonly (((...args: never[]) => unknown) | undefined)[],
  count = 2,
): Promise<void> {
  const before = loaders.map((load) =>
    load === undefined ? 0 : mocked(load).mock.calls.length,
  );
  await waitFor(
    async () => {
      const behind = loaders.filter(
        (load, index) =>
          load !== undefined &&
          mocked(load).mock.calls.length < (before[index] ?? 0) + count,
      );
      await expect(behind).toHaveLength(0);
    },
    { timeout: 5000 },
  );
}

/**
 * Lets the page render what a loader just answered: one turn of the event
 * loop, not a delay, so it does not depend on the machine's speed.
 */
export function nextTask(): Promise<void> {
  return new Promise((done) => {
    setTimeout(done, 0);
  });
}
