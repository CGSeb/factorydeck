import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHECK_AFTER_SUCCESS_MS,
  type CliLatest,
  cliLatestOf,
} from './cli-latest.ts';
import { fakeRegistry, json } from '../test/fake-npm-registry.ts';

let checker: CliLatest | undefined;
let lines: string[];

async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  lines = [];
});

afterEach(() => {
  checker?.stop();
  checker = undefined;
  vi.useRealTimers();
});

describe('cliLatestOf', () => {
  const on = {
    FACTORYDECK_CLI_UPDATE_CHECK: 'on',
    FACTORYDECK_NPM_REGISTRY: 'https://registry.npmjs.org',
  } as const;

  it('checks the default registry when on', async () => {
    const registry = fakeRegistry(json({ latest: '2.4.0' }));
    checker = cliLatestOf(on, {
      fetch: registry.fetch,
      log: (line) => lines.push(line),
      pinned: null,
    });
    await settle();
    expect(registry.calls.map(({ url }) => url)).toEqual([
      'https://registry.npmjs.org/-/package/factorydeck/dist-tags',
    ]);
    expect(checker.version()).toBe('2.4.0');
  });

  it('sends no request, ever, logs nothing and knows no version when off', async () => {
    const registry = fakeRegistry(json({ latest: '2.4.0' }));
    checker = cliLatestOf(
      { ...on, FACTORYDECK_CLI_UPDATE_CHECK: 'off' },
      {
        fetch: registry.fetch,
        log: (line) => lines.push(line),
        pinned: null,
      },
    );
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_SUCCESS_MS * 4);
    expect(registry.calls).toEqual([]);
    expect(lines).toEqual([]);
    expect(checker.version()).toBeNull();
  });

  it('gives the demo its synthetic version without any request', async () => {
    const registry = fakeRegistry(json({ latest: '2.4.0' }));
    checker = cliLatestOf(on, {
      fetch: registry.fetch,
      log: (line) => lines.push(line),
      pinned: '9.9.0',
    });
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_SUCCESS_MS * 4);
    expect(registry.calls).toEqual([]);
    expect(lines).toEqual([]);
    expect(checker.version()).toBe('9.9.0');
  });
});
