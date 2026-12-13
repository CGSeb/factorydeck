import { describe, expect, it } from 'vitest';
import type { GithubAppRead } from './github-app-api.ts';
import { appRead } from './github-app-fixtures.ts';
import { oneReadAtATime } from './github-app-state.ts';

describe('oneReadAtATime', () => {
  it('starts a read only once the previous one answered', async () => {
    const answers: ((read: GithubAppRead | undefined) => void)[] = [];
    const read = oneReadAtATime(
      () =>
        new Promise((answer) => {
          answers.push(answer);
        }),
    );
    const first = read();
    const second = read();
    await Promise.resolve();
    expect(answers).toHaveLength(1);
    answers[0]?.(appRead(null));
    await expect(first).resolves.toEqual(appRead(null));
    await expect.poll(() => answers.length).toBe(2);
    answers[1]?.(undefined);
    await expect(second).resolves.toBeUndefined();
  });

  it('goes on after a read that failed', async () => {
    let calls = 0;
    const read = oneReadAtATime(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error('offline'))
        : Promise.resolve(appRead(null));
    });
    await expect(read()).rejects.toThrow('offline');
    await expect(read()).resolves.toEqual(appRead(null));
  });
});
