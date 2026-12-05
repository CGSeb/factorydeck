import { describe, expect, it } from 'vitest';
import { TestClock } from './test/test-clock.ts';

// real-time-ok: proves the test clock does not move with real time; only elapsed real time shows it
const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function settled(promise: Promise<void>): Promise<boolean> {
  let done = false;
  void promise.then(() => {
    done = true;
  });
  await wait(500);
  return done;
}

describe('the test clock', () => {
  it('keeps a sleep of 10 000 ms pending after 500 ms of real time', async () => {
    const clock = new TestClock();
    expect(await settled(clock.sleep(10_000))).toBe(false);
  });

  it('ends a sleep only when the clock reaches its target', async () => {
    const clock = new TestClock();
    const sleep = clock.sleep(10_000);
    clock.advance(9_999);
    expect(await settled(sleep)).toBe(false);
    clock.advance(1);
    expect(await settled(sleep)).toBe(true);
  });

  it('ends a sleep when its signal aborts', async () => {
    const clock = new TestClock();
    const controller = new AbortController();
    const sleep = clock.sleep(10_000, controller.signal);
    controller.abort();
    expect(await settled(sleep)).toBe(true);
  });
});
