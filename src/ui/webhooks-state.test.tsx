// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { teamChannel } from './webhooks-fixtures.ts';
import type { TestOutcome, TestWebhook } from './webhooks-api.ts';
import { testMessage, useWebhookTests } from './webhooks-state.ts';

afterEach(cleanup);

function setUp() {
  const answers: ((outcome: TestOutcome) => void)[] = [];
  const testWebhook = vi.fn<TestWebhook>(
    () =>
      new Promise<TestOutcome>((resolve) => {
        answers.push(resolve);
      }),
  );
  const readAgain = vi.fn<() => void>();
  const hook = renderHook(() =>
    useWebhookTests(1, testWebhook, { webhooks: [teamChannel], readAgain }),
  );
  const message = () => testMessage(hook.result.current.tests[teamChannel.id]);
  async function answer(index: number, outcome: TestOutcome): Promise<void> {
    await act(async () => {
      answers[index]?.(outcome);
      await Promise.resolve();
    });
  }
  return { hook, message, answer, readAgain };
}

describe('a test still running when its webhook is saved', () => {
  it('shows its failure in place of Saved when the URL did not change', async () => {
    const { hook, message, answer, readAgain } = setUp();
    act(() => {
      void hook.result.current.send(teamChannel.id);
    });
    act(() => {
      hook.result.current.markSaved(teamChannel.id, false);
    });
    expect(message()).toBe('Saved');
    await answer(0, { status: 'refused', error: 'HTTP 500' });
    expect(message()).toBe('Failed: HTTP 500');
    expect(readAgain).toHaveBeenCalledTimes(1);
  });

  it('shows Sent in place of Saved when the URL did not change', async () => {
    const { hook, message, answer } = setUp();
    act(() => {
      void hook.result.current.send(teamChannel.id);
    });
    act(() => {
      hook.result.current.markSaved(teamChannel.id, false);
    });
    await answer(0, { status: 'sent' });
    expect(message()).toBe('Sent');
  });

  it('drops its answer when the save changed the URL', async () => {
    const { hook, message, answer } = setUp();
    act(() => {
      void hook.result.current.send(teamChannel.id);
    });
    act(() => {
      hook.result.current.markSaved(teamChannel.id, true);
    });
    await answer(0, { status: 'refused', error: 'HTTP 500' });
    expect(message()).toBe('Saved');
  });

  it('drops its answer when a newer test was sent after the save', async () => {
    const { hook, message, answer } = setUp();
    act(() => {
      void hook.result.current.send(teamChannel.id);
    });
    act(() => {
      hook.result.current.markSaved(teamChannel.id, false);
    });
    act(() => {
      void hook.result.current.send(teamChannel.id);
    });
    await answer(0, { status: 'refused', error: 'old' });
    expect(message()).toBe('');
    await answer(1, { status: 'refused', error: 'new' });
    expect(message()).toBe('Failed: new');
  });
});
