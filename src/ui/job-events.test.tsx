// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoadRunEvents } from './job-api.ts';
import { useRunEvents } from './job-events.ts';
import { EVENTS_POLL_MS } from './job-view.ts';

function liveLoader(): LoadRunEvents {
  return vi.fn<LoadRunEvents>(() =>
    Promise.resolve({ cursor: 0, events: [], ended: false }),
  );
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('useRunEvents', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('polls a live run every 2 seconds by default', async () => {
    expect(EVENTS_POLL_MS).toBe(2000);
    const load = liveLoader();
    renderHook(() => useRunEvents(load, 1, 1));
    await advance(0);
    expect(load).toHaveBeenCalledTimes(1);
    await advance(EVENTS_POLL_MS - 1);
    expect(load).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('polls at the interval it is given', async () => {
    const load = liveLoader();
    renderHook(() => useRunEvents(load, 1, 1, 100));
    await advance(0);
    await advance(100);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
