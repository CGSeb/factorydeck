// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useGitHostForm } from './git-host-form.ts';
import type { RemoveToken, RemoveTokenOutcome } from './git-host-token-api.ts';
import {
  githubWithToken,
  tokenSaverOf,
  savedToken,
} from './git-host-token-fixtures.ts';

function heldRemoval() {
  const answers: ((outcome: RemoveTokenOutcome) => void)[] = [];
  const removeToken = vi.fn<RemoveToken>(
    () =>
      new Promise<RemoveTokenOutcome>((resolve) => {
        answers.push(resolve);
      }),
  );
  return {
    removeToken,
    answer: (outcome: RemoveTokenOutcome) => {
      answers[0]?.(outcome);
    },
  };
}

function renderForm(removeToken: RemoveToken) {
  return renderHook(() =>
    useGitHostForm({
      project: githubWithToken,
      secretKey: true,
      sources: { saveToken: tokenSaverOf(savedToken), removeToken },
      onSaved: () => undefined,
      inputs: { token: { current: null }, gitHost: { current: null } },
    }),
  );
}

const failed: RemoveTokenOutcome = {
  status: 'failed',
  message: 'The token could not be removed.',
};

describe('useGitHostForm while a token removal is in flight', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows the in-flight state again when the dialog is reopened, and sends one request', async () => {
    const held = heldRemoval();
    const { result } = renderForm(held.removeToken);
    act(() => {
      result.current.openRemoval();
    });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.confirmRemoval();
    });
    act(() => {
      result.current.closeRemoval();
    });
    expect(result.current.removal).toBeUndefined();
    act(() => {
      result.current.openRemoval();
    });
    expect(result.current.removal).toEqual({ state: 'removing' });
    await act(async () => {
      await Promise.race([result.current.confirmRemoval(), Promise.resolve()]);
    });
    act(() => {
      result.current.closeRemoval();
      result.current.openRemoval();
    });
    await act(async () => {
      await Promise.race([result.current.confirmRemoval(), Promise.resolve()]);
    });
    expect(held.removeToken).toHaveBeenCalledTimes(1);
    await act(async () => {
      held.answer(failed);
      await first;
    });
    expect(result.current.removal).toEqual({
      state: 'failed',
      message: 'The token could not be removed.',
    });
  });

  it('shows nothing when the dialog was closed and not reopened', async () => {
    const held = heldRemoval();
    const { result } = renderForm(held.removeToken);
    act(() => {
      result.current.openRemoval();
    });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.confirmRemoval();
    });
    act(() => {
      result.current.closeRemoval();
    });
    await act(async () => {
      held.answer(failed);
      await first;
    });
    expect(result.current.removal).toBeUndefined();
    act(() => {
      result.current.openRemoval();
    });
    expect(result.current.removal).toEqual({ state: 'idle' });
  });
});
