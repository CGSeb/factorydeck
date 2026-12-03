import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DISPATCH_INTERVAL_MS,
  startDispatchLoop,
  thenDispatch,
} from './dispatch-loop.ts';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('the dispatch loop', () => {
  it('runs every minute from its start', async () => {
    const run = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const loop = startDispatchLoop({
      run,
      intervalMs: 60_000,
      onError: vi.fn<(error: unknown) => void>(),
    });
    expect(DISPATCH_INTERVAL_MS).toBe(60_000);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(run).toHaveBeenCalledTimes(3);
    await loop.stop();
  });

  it('skips a tick that comes while one runs', async () => {
    const current = deferred();
    const run = vi.fn<() => Promise<void>>(() => current.promise);
    const loop = startDispatchLoop({
      run,
      intervalMs: 60_000,
      onError: vi.fn<(error: unknown) => void>(),
    });
    const first = loop.trigger();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run).toHaveBeenCalledTimes(1);
    current.resolve();
    await first;
    expect(run).toHaveBeenCalledTimes(1);
    await loop.stop();
  });

  it('runs once more after the current one when triggered meanwhile', async () => {
    const current = deferred();
    const run = vi.fn<() => Promise<void>>(() => current.promise);
    const loop = startDispatchLoop({
      run,
      intervalMs: 60_000,
      onError: vi.fn<(error: unknown) => void>(),
    });
    void loop.trigger();
    const again = loop.trigger();
    const coalesced = loop.trigger();
    expect(run).toHaveBeenCalledTimes(1);
    current.resolve();
    await again;
    await coalesced;
    expect(run).toHaveBeenCalledTimes(2);
    await loop.stop();
  });

  it('reports a failure and tries again at the next minute', async () => {
    const run = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('Database unreachable'))
      .mockResolvedValue(undefined);
    const onError = vi.fn<(error: unknown) => void>();
    const loop = startDispatchLoop({ run, intervalMs: 60_000, onError });
    await loop.trigger();
    expect(onError).toHaveBeenCalledWith(new Error('Database unreachable'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run).toHaveBeenCalledTimes(2);
    await loop.stop();
  });

  it('stops ticking once stopped', async () => {
    const run = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const loop = startDispatchLoop({
      run,
      intervalMs: 60_000,
      onError: vi.fn<(error: unknown) => void>(),
    });
    await loop.stop();
    await loop.trigger();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('a collection run', () => {
  it('triggers a dispatch after it succeeds', async () => {
    const dispatch = vi.fn<() => void>();
    await thenDispatch(() => Promise.resolve(), dispatch)();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('triggers a dispatch after it fails, and still fails', async () => {
    const dispatch = vi.fn<() => void>();
    await expect(
      thenDispatch(
        () => Promise.reject(new Error('Bad credentials')),
        dispatch,
      )(),
    ).rejects.toThrow('Bad credentials');
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});
