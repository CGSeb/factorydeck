import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DELIVERY_INTERVAL_MS } from './deliver.ts';
import { startDeliveryLoop } from './delivery-loop.ts';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('startDeliveryLoop', () => {
  it('looks for due deliveries at start and every 5 seconds', async () => {
    const startDue = vi.fn<() => Promise<Promise<void>[]>>(() =>
      Promise.resolve([]),
    );
    const loop = startDeliveryLoop(
      { startDue, idle: () => Promise.resolve() },
      () => undefined,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(startDue).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(DELIVERY_INTERVAL_MS);
    expect(startDue).toHaveBeenCalledTimes(2);
    await loop.stop();
    await vi.advanceTimersByTimeAsync(DELIVERY_INTERVAL_MS);
    expect(startDue).toHaveBeenCalledTimes(2);
  });

  it('does not wait for the senders it started, and reports their errors', async () => {
    const errors: unknown[] = [];
    let release: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const startDue = vi
      .fn<() => Promise<Promise<void>[]>>()
      .mockResolvedValueOnce([slow, Promise.reject(new Error('send failed'))])
      .mockResolvedValue([]);
    const loop = startDeliveryLoop({ startDue, idle: () => slow }, (error) =>
      errors.push(error),
    );
    await vi.advanceTimersByTimeAsync(DELIVERY_INTERVAL_MS);

    expect(startDue).toHaveBeenCalledTimes(2);
    expect(errors).toEqual([new Error('send failed')]);
    const stopped = loop.stop();
    release();
    await stopped;
  });

  it('reports a failed search and keeps looking', async () => {
    const errors: unknown[] = [];
    const startDue = vi
      .fn<() => Promise<Promise<void>[]>>()
      .mockRejectedValueOnce(new Error('database down'))
      .mockResolvedValue([]);
    const loop = startDeliveryLoop(
      { startDue, idle: () => Promise.resolve() },
      (error) => errors.push(error),
    );
    await vi.advanceTimersByTimeAsync(DELIVERY_INTERVAL_MS);

    expect(errors).toEqual([new Error('database down')]);
    expect(startDue).toHaveBeenCalledTimes(2);
    await loop.stop();
  });
});
