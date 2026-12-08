// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useBlockForm } from './default-token-block.ts';
import type {
  RemoveDefaultToken,
  RemoveDefaultTokenOutcome,
} from './default-tokens-api.ts';
import { defaultSaverOf, githubSet } from './default-tokens-fixtures.ts';

function heldRemoval() {
  const answers: ((outcome: RemoveDefaultTokenOutcome) => void)[] = [];
  const removeDefaultToken = vi.fn<RemoveDefaultToken>(
    () =>
      new Promise<RemoveDefaultTokenOutcome>((resolve) => {
        answers.push(resolve);
      }),
  );
  return {
    removeDefaultToken,
    answer: (outcome: RemoveDefaultTokenOutcome) => {
      answers[0]?.(outcome);
    },
  };
}

function renderBlock(removeDefaultToken: RemoveDefaultToken) {
  return renderHook(() =>
    useBlockForm({
      block: { host: 'github.com', gitHost: 'github', entry: githubSet },
      keyMissing: false,
      saveDefaultToken: defaultSaverOf({ status: 'saved', token: githubSet }),
      removeDefaultToken,
      countProjects: () => new Promise<number | undefined>(() => undefined),
      onSaved: () => undefined,
      onRemoved: () => undefined,
      onNoKey: () => undefined,
      onTyped: () => undefined,
    }),
  );
}

const failed: RemoveDefaultTokenOutcome = {
  status: 'failed',
  message: 'The token could not be removed.',
};

describe('useBlockForm while a default token removal is in flight', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows the in-flight state again when the dialog is reopened, and sends one request', async () => {
    const held = heldRemoval();
    const { result } = renderBlock(held.removeDefaultToken);
    act(() => {
      result.current.removal.open();
    });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.removal.confirm();
    });
    act(() => {
      result.current.removal.close();
    });
    act(() => {
      result.current.removal.open();
    });
    expect(result.current.removal.removal?.state).toBe('removing');
    await act(async () => {
      await Promise.race([result.current.removal.confirm(), Promise.resolve()]);
    });
    expect(held.removeDefaultToken).toHaveBeenCalledTimes(1);
    await act(async () => {
      held.answer(failed);
      await first;
    });
    expect(result.current.removal.removal).toEqual({
      state: 'failed',
      projects: githubSet.projects,
      message: 'The token could not be removed.',
    });
  });

  it('shows nothing when the dialog was closed and not reopened', async () => {
    const held = heldRemoval();
    const { result } = renderBlock(held.removeDefaultToken);
    act(() => {
      result.current.removal.open();
    });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.removal.confirm();
    });
    act(() => {
      result.current.removal.close();
    });
    await act(async () => {
      held.answer(failed);
      await first;
    });
    expect(result.current.removal.removal).toBeUndefined();
  });
});
