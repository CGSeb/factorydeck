// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWebhookForm } from './use-webhook-form.ts';
import type { AddWebhook, EditWebhook } from './webhooks-api.ts';
import { teamChannel } from './webhooks-fixtures.ts';

afterEach(cleanup);

function setUp(urlEnabled = true) {
  const onSaved = vi.fn<(...args: [unknown, boolean, boolean]) => void>();
  const editWebhook = vi.fn<EditWebhook>(() =>
    Promise.resolve({ status: 'saved', webhook: teamChannel }),
  );
  const addWebhook = vi.fn<AddWebhook>(() =>
    Promise.resolve({ status: 'saved', webhook: teamChannel }),
  );
  const hook = renderHook(() =>
    useWebhookForm({
      project: { id: 1, name: 'Alpha' },
      addWebhook,
      editWebhook,
      webhooks: [teamChannel],
      urlEnabled,
      readAgain: vi.fn<() => void>(),
      onSaved,
      onClosed: vi.fn<() => void>(),
    }),
  );
  return { hook, onSaved };
}

async function saveEdit(
  hook: ReturnType<typeof setUp>['hook'],
  change: Parameters<typeof hook.result.current.change>[0],
): Promise<void> {
  act(() => {
    hook.result.current.open({ mode: 'edit', webhook: teamChannel, index: 0 });
  });
  act(() => {
    hook.result.current.change(change);
  });
  await act(async () => {
    await hook.result.current.save();
  });
}

describe('what the form tells once a webhook is saved', () => {
  it('says the URL changed when an edit sends a new one', async () => {
    const { hook, onSaved } = setUp();
    await saveEdit(hook, { url: 'https://hooks.slack.com/services/b' });
    expect(onSaved).toHaveBeenCalledWith(teamChannel, false, true);
  });

  it('says the URL did not change when an edit leaves it empty', async () => {
    const { hook, onSaved } = setUp();
    await saveEdit(hook, { name: 'Team room' });
    expect(onSaved).toHaveBeenCalledWith(teamChannel, false, false);
  });

  it('says the URL did not change when its field is disabled', async () => {
    const { hook, onSaved } = setUp(false);
    await saveEdit(hook, { name: 'Team room', url: 'https://x.test/a' });
    expect(onSaved).toHaveBeenCalledWith(teamChannel, false, false);
  });
});
