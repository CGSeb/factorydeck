import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHECK_AFTER_FAILURE_MS,
  CHECK_AFTER_SUCCESS_MS,
  CHECK_TIMEOUT_MS,
  type CliLatest,
  MAX_ANSWER_BYTES,
  distTagsUrl,
  startCliLatestCheck,
} from './cli-latest.ts';
import {
  type FakeRegistry,
  failing,
  fakeRegistry,
  hanging,
  held,
  json,
  redirected,
} from '../test/fake-npm-registry.ts';

const REGISTRY = 'https://npm.example.test';
const DIST_TAGS = `${REGISTRY}/-/package/factorydeck/dist-tags`;
const PREFIX = 'Could not check the latest factorydeck CLI version: ';

let checker: CliLatest | undefined;
let lines: string[];

function start(registry: FakeRegistry, url = REGISTRY): CliLatest {
  checker = startCliLatestCheck({
    registry: url,
    fetch: registry.fetch,
    log: (line) => lines.push(line),
  });
  return checker;
}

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

describe('the latest CLI version check', () => {
  it('asks the dist-tags of factorydeck at start, without credentials, and keeps latest', async () => {
    const registry = fakeRegistry(
      json({ latest: ' 2.4.0 ', next: '3.0.0-beta.1', beta: '9.0.0' }),
    );
    const latest = start(registry);
    expect(registry.calls).toHaveLength(1);
    expect(latest.version()).toBeNull();
    await settle();
    expect(latest.version()).toBe('2.4.0');
    expect(lines).toEqual([]);
    const [call] = registry.calls;
    expect(call?.url).toBe(DIST_TAGS);
    expect(call?.init.headers).toEqual({
      accept: 'application/json',
      'user-agent': 'factorydeck-server',
    });
    expect(call?.init.credentials).toBe('omit');
    expect(call?.init.redirect).toBe('follow');
    expect(call?.init.method).toBeUndefined();
    expect(call?.init.body).toBeUndefined();
  });

  it('judges the final answer after a redirect, and logs the configured host', async () => {
    const registry = fakeRegistry(
      redirected(json({ latest: '2.4.0' })),
      redirected(json({}, 404)),
    );
    const latest = start(registry);
    await settle();
    expect(latest.version()).toBe('2.4.0');
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_SUCCESS_MS);
    expect(lines).toEqual([`${PREFIX}npm.example.test answered 404`]);
  });

  it('asks a mirror with a path, its trailing / dropped, and names its host and port', async () => {
    const registry = fakeRegistry(json({}, 500));
    start(registry, 'https://npm.example.test:8443/repository/npm/');
    await settle();
    expect(registry.calls[0]?.url).toBe(
      'https://npm.example.test:8443/repository/npm/-/package/factorydeck/dist-tags',
    );
    expect(lines).toEqual([`${PREFIX}npm.example.test:8443 answered 500`]);
  });

  it.each([
    ['another status', json({ latest: '2.4.0' }, 503), 'answered 503'],
    ['a network error', failing(new TypeError('fetch failed')), 'unreachable'],
    ['malformed JSON', json('{"latest": "2.4.0"'), 'invalid'],
    ['a JSON array', json(['2.4.0']), 'invalid'],
    ['a JSON string', json('"2.4.0"'), 'invalid'],
    ['a missing latest', json({ next: '2.4.0' }), 'invalid'],
    ['a latest that is not a string', json({ latest: 2 }), 'invalid'],
    ['a latest with a leading v', json({ latest: 'v2.4.0' }), 'invalid'],
    ['a latest that is not a version', json({ latest: '2.4' }), 'invalid'],
    [
      'a body over 64 KB',
      json(`{"latest":"2.4.0","pad":"${'x'.repeat(MAX_ANSWER_BYTES - 26)}"}`),
      'invalid',
    ],
  ])('fails on %s', async (_name, answer, kind) => {
    const latest = start(fakeRegistry(answer));
    await settle();
    expect(latest.version()).toBeNull();
    const reason = {
      'answered 503': 'npm.example.test answered 503',
      unreachable: 'could not reach npm.example.test',
      invalid: 'npm.example.test gave an invalid answer',
    }[kind];
    expect(lines).toEqual([`${PREFIX}${String(reason)}`]);
  });

  it('accepts a body of exactly 64 KB', async () => {
    const body = `{"latest":"2.4.0","pad":"${'x'.repeat(MAX_ANSWER_BYTES - 27)}"}`;
    expect(Buffer.byteLength(body)).toBe(MAX_ANSWER_BYTES);
    const latest = start(fakeRegistry(json(body)));
    await settle();
    expect(latest.version()).toBe('2.4.0');
  });

  it('fails when no answer comes within 10 seconds', async () => {
    const latest = start(fakeRegistry(hanging()));
    await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS - 1);
    expect(lines).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(latest.version()).toBeNull();
    expect(lines).toEqual([
      `${PREFIX}no answer from npm.example.test within 10 s`,
    ]);
  });

  it('checks again 6 hours after a success and 1 hour after a failure', async () => {
    const registry = fakeRegistry(
      json({ latest: '2.4.0' }),
      json({}, 500),
      json({ latest: '2.5.0' }),
    );
    const latest = start(registry);
    await settle();
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_SUCCESS_MS - 1);
    expect(registry.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(registry.calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_FAILURE_MS - 1);
    expect(registry.calls).toHaveLength(2);
    expect(latest.version()).toBe('2.4.0');
    await vi.advanceTimersByTimeAsync(1);
    expect(registry.calls).toHaveLength(3);
    expect(latest.version()).toBe('2.5.0');
  });

  it('keeps the last version found through failures', async () => {
    const registry = fakeRegistry(
      json({ latest: '2.4.0' }),
      failing(new TypeError('fetch failed')),
      json({ latest: 'nope' }),
    );
    const latest = start(registry);
    await settle();
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_SUCCESS_MS);
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_FAILURE_MS);
    expect(registry.calls).toHaveLength(3);
    expect(latest.version()).toBe('2.4.0');
  });

  it('logs once per failure streak, and again after a success', async () => {
    const registry = fakeRegistry(
      json({}, 500),
      failing(new TypeError('fetch failed')),
      json({}, 502),
      json({ latest: '2.4.0' }),
      json({}, 503),
    );
    start(registry);
    await settle();
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_FAILURE_MS);
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_FAILURE_MS);
    expect(lines).toEqual([`${PREFIX}npm.example.test answered 500`]);
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_FAILURE_MS);
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_SUCCESS_MS);
    expect(registry.calls).toHaveLength(5);
    expect(lines).toEqual([
      `${PREFIX}npm.example.test answered 500`,
      `${PREFIX}npm.example.test answered 503`,
    ]);
  });

  it('runs one check at a time, the next one scheduled from the end of the last', async () => {
    const slow = held();
    const registry = fakeRegistry(slow.answer, json({ latest: '2.5.0' }));
    const latest = start(registry);
    await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS - 1);
    expect(registry.calls).toHaveLength(1);
    slow.release(new Response(JSON.stringify({ latest: '2.4.0' })));
    await settle();
    expect(latest.version()).toBe('2.4.0');
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_SUCCESS_MS - 1);
    expect(registry.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(registry.calls).toHaveLength(2);
  });

  it('does not keep the process alive with its timers', async () => {
    const registry = fakeRegistry(hanging(), json({}, 500));
    const unref = vi.fn<() => void>();
    const realSetTimeout = globalThis.setTimeout;
    const spy = vi
      .spyOn(globalThis, 'setTimeout')
      .mockImplementation((...args: Parameters<typeof setTimeout>) => {
        const timer = realSetTimeout(...args);
        const original = timer.unref.bind(timer);
        timer.unref = () => {
          unref();
          return original();
        };
        return timer;
      });
    start(registry);
    await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS);
    spy.mockRestore();
    expect(unref).toHaveBeenCalledTimes(2);
  });

  it('stops: clears the next check, and aborts a check in progress without a line', async () => {
    const registry = fakeRegistry(json({ latest: '2.4.0' }), hanging());
    const latest = start(registry);
    await settle();
    latest.stop();
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_SUCCESS_MS * 2);
    expect(registry.calls).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);

    const second = fakeRegistry(hanging(), json({ latest: '2.4.0' }));
    const running = start(second);
    expect(second.calls).toHaveLength(1);
    const signal = second.calls[0]?.init.signal;
    running.stop();
    expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_FAILURE_MS * 2);
    expect(second.calls).toHaveLength(1);
    expect(lines).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('distTagsUrl', () => {
  it('drops the trailing / of the registry', () => {
    expect(distTagsUrl('https://npm.example.test//')).toBe(
      'https://npm.example.test/-/package/factorydeck/dist-tags',
    );
    expect(distTagsUrl('https://npm.example.test')).toBe(
      'https://npm.example.test/-/package/factorydeck/dist-tags',
    );
  });

  it('keeps a long run of / that a name ends', () => {
    const registry = `https://npm.example.test${'/'.repeat(10_000)}npm`;
    expect(distTagsUrl(registry)).toBe(
      `${registry}/-/package/factorydeck/dist-tags`,
    );
  });
});
