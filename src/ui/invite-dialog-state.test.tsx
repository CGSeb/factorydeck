// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPIED_MS, FAILED_MS, useCopyState } from './invite-dialog-state.ts';

describe('useCopyState', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('keeps its defaults: 2 seconds for a copy, 4 seconds for a failure', async () => {
    expect(COPIED_MS).toBe(2000);
    expect(FAILED_MS).toBe(4000);
    const { result } = renderHook(() => useCopyState());
    await act(() => Promise.resolve(result.current[1]('copied')));
    await act(() => Promise.resolve(vi.advanceTimersByTime(COPIED_MS - 1)));
    expect(result.current[0]).toBe('copied');
    await act(() => Promise.resolve(vi.advanceTimersByTime(1)));
    expect(result.current[0]).toBe('idle');
    await act(() => Promise.resolve(result.current[1]('failed')));
    await act(() => Promise.resolve(vi.advanceTimersByTime(FAILED_MS - 1)));
    expect(result.current[0]).toBe('failed');
    await act(() => Promise.resolve(vi.advanceTimersByTime(1)));
    expect(result.current[0]).toBe('idle');
  });

  it('shows Copied for the time it is given', async () => {
    const { result } = renderHook(() => useCopyState(100));
    await act(() => Promise.resolve(result.current[1]('copied')));
    await act(() => Promise.resolve(vi.advanceTimersByTime(99)));
    expect(result.current[0]).toBe('copied');
    await act(() => Promise.resolve(vi.advanceTimersByTime(1)));
    expect(result.current[0]).toBe('idle');
  });
});
