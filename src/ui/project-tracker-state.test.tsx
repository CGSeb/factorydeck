// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SwitchOutcome, SwitchToGitHost } from './project-tracker-api.ts';
import {
  linearTracker,
  optionsLoaderOf,
  trackerLoaderOf,
} from './project-tracker-fixtures.ts';
import { useProjectTracker } from './project-tracker-state.ts';

function heldSwitch() {
  const answers: ((outcome: SwitchOutcome) => void)[] = [];
  const switchToGitHost = vi.fn<SwitchToGitHost>(
    () =>
      new Promise<SwitchOutcome>((resolve) => {
        answers.push(resolve);
      }),
  );
  return {
    switchToGitHost,
    answer: (outcome: SwitchOutcome) => {
      answers[0]?.(outcome);
    },
  };
}

function renderTracker(switchToGitHost: SwitchToGitHost) {
  return renderHook(() =>
    useProjectTracker(
      { id: 1, name: 'Billing' },
      {
        loadProjectTracker: trackerLoaderOf({
          status: 'ok',
          tracker: linearTracker(),
        }),
        loadTrackerOptions: optionsLoaderOf(),
        switchToGitHost,
      },
      3600,
    ),
  );
}

const failed: SwitchOutcome = {
  status: 'failed',
  message: 'Jobs are running.',
};

describe('useProjectTracker while a switch is in flight', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows the in-flight state again when the dialog is reopened, and sends one request', async () => {
    const held = heldSwitch();
    const { result } = renderTracker(held.switchToGitHost);
    await waitFor(() => {
      expect(result.current.tracker).toBeDefined();
    });
    act(() => {
      result.current.openSwitch();
    });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.confirmSwitch();
    });
    act(() => {
      result.current.closeSwitch();
    });
    expect(result.current.switching).toBeUndefined();
    act(() => {
      result.current.openSwitch();
    });
    expect(result.current.switching).toEqual({ state: 'switching' });
    await act(async () => {
      await Promise.race([result.current.confirmSwitch(), Promise.resolve()]);
    });
    act(() => {
      result.current.closeSwitch();
      result.current.openSwitch();
    });
    await act(async () => {
      await Promise.race([result.current.confirmSwitch(), Promise.resolve()]);
    });
    expect(held.switchToGitHost).toHaveBeenCalledTimes(1);
    await act(async () => {
      held.answer(failed);
      await first;
    });
    expect(result.current.switching).toEqual({
      state: 'failed',
      message: 'Jobs are running.',
    });
  });

  it('shows nothing when the dialog was closed and not reopened', async () => {
    const held = heldSwitch();
    const { result } = renderTracker(held.switchToGitHost);
    await waitFor(() => {
      expect(result.current.tracker).toBeDefined();
    });
    act(() => {
      result.current.openSwitch();
    });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.confirmSwitch();
    });
    act(() => {
      result.current.closeSwitch();
    });
    await act(async () => {
      held.answer(failed);
      await first;
    });
    expect(result.current.switching).toBeUndefined();
    act(() => {
      result.current.openSwitch();
    });
    expect(result.current.switching).toEqual({ state: 'open' });
  });
});
