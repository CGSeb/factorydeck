// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRemoval } from './project-removal.ts';
import type { RemoveProject, RemoveProjectOutcome } from './projects-api.ts';
import { addedProject } from './projects-list-fixtures.ts';

function heldRemoval() {
  const answers: ((outcome: RemoveProjectOutcome) => void)[] = [];
  const removeProject = vi.fn<RemoveProject>(
    () =>
      new Promise<RemoveProjectOutcome>((resolve) => {
        answers.push(resolve);
      }),
  );
  return {
    removeProject,
    answer: (outcome: RemoveProjectOutcome) => {
      answers[0]?.(outcome);
    },
  };
}

function renderRemoval(removeProject: RemoveProject) {
  return renderHook(() =>
    useRemoval(
      () => new Promise(() => undefined),
      removeProject,
      () => undefined,
    ),
  );
}

const row = { ...addedProject, sessions: 2 };

describe('useRemoval while a project removal is in flight', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows the in-flight state again when the dialog is reopened, and sends one request', async () => {
    const held = heldRemoval();
    const { result } = renderRemoval(held.removeProject);
    act(() => {
      result.current.open?.(row);
    });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      const shown = result.current.removal;
      if (shown !== undefined) first = result.current.confirm(shown);
    });
    act(() => {
      result.current.close();
    });
    act(() => {
      result.current.open?.(row);
    });
    expect(result.current.removal?.state).toBe('removing');
    await act(async () => {
      const shown = result.current.removal;
      if (shown !== undefined) {
        await Promise.race([result.current.confirm(shown), Promise.resolve()]);
      }
    });
    expect(held.removeProject).toHaveBeenCalledTimes(1);
    await act(async () => {
      held.answer('failed');
      await first;
    });
    expect(result.current.removal?.state).toBe('failed');
  });

  it('shows nothing when the dialog was closed and not reopened', async () => {
    const held = heldRemoval();
    const { result } = renderRemoval(held.removeProject);
    act(() => {
      result.current.open?.(row);
    });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      const shown = result.current.removal;
      if (shown !== undefined) first = result.current.confirm(shown);
    });
    act(() => {
      result.current.close();
    });
    await act(async () => {
      held.answer('failed');
      await first;
    });
    expect(result.current.removal).toBeUndefined();
  });
});
