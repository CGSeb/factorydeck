import { describe, expect, it } from 'vitest';
import {
  NEW_WEBHOOK,
  changesUrl,
  formChanged,
  formComplete,
  newWebhookInput,
  openedValues,
  webhookEdits,
  withEvent,
} from './webhook-form.ts';
import { opsHook, teamChannel, webhookList } from './webhooks-fixtures.ts';
import { shownWebhooks } from './webhooks-state.ts';

const edit = { mode: 'edit', webhook: teamChannel, index: 0 } as const;
const add = { mode: 'add' } as const;

describe('webhook form values', () => {
  it('opens an add form as Slack, empty, every event, enabled', () => {
    expect(openedValues(add)).toEqual({
      kind: 'slack',
      name: '',
      url: '',
      events: ['job-failed', 'merged', 'merge-refused', 'waiting'],
      enabled: true,
    });
  });

  it('opens an edit form with the webhook and an empty URL', () => {
    expect(openedValues(edit)).toEqual({
      kind: 'slack',
      name: 'Team channel',
      url: '',
      events: ['job-failed', 'merged'],
      enabled: true,
    });
  });

  it('keeps the events in their order whatever the order they are ticked', () => {
    expect(withEvent(['waiting'], 'job-failed', true)).toEqual([
      'job-failed',
      'waiting',
    ]);
    expect(withEvent(['job-failed', 'waiting'], 'waiting', false)).toEqual([
      'job-failed',
    ]);
  });

  it('sends a trimmed name and URL for an add', () => {
    expect(
      newWebhookInput({
        ...NEW_WEBHOOK,
        name: '  Alerts ',
        url: ' https://hooks.slack.com/services/a ',
      }),
    ).toEqual({
      ...NEW_WEBHOOK,
      events: [...NEW_WEBHOOK.events],
      name: 'Alerts',
      url: 'https://hooks.slack.com/services/a',
    });
  });
});

describe('webhookEdits', () => {
  const opened = openedValues(edit);

  it('is empty while nothing differs, spaces around the name included', () => {
    expect(webhookEdits(teamChannel, opened, true)).toEqual({});
    expect(
      webhookEdits(teamChannel, { ...opened, name: ' Team channel  ' }, true),
    ).toEqual({});
    expect(webhookEdits(teamChannel, { ...opened, url: '   ' }, true)).toEqual(
      {},
    );
  });

  it('holds only the changed fields', () => {
    expect(
      webhookEdits(
        teamChannel,
        {
          ...opened,
          name: 'Team room',
          events: ['merged', 'job-failed'],
          enabled: false,
        },
        true,
      ),
    ).toEqual({ name: 'Team room', enabled: false });
    expect(
      webhookEdits(teamChannel, { ...opened, events: ['merged'] }, true),
    ).toEqual({ events: ['merged'] });
  });

  it('sends a new URL only while the URL field is enabled', () => {
    const typed = { ...opened, url: ' https://hooks.slack.com/services/b ' };
    expect(webhookEdits(teamChannel, typed, true)).toEqual({
      url: 'https://hooks.slack.com/services/b',
    });
    expect(webhookEdits(teamChannel, typed, false)).toEqual({});
  });
});

describe('changesUrl', () => {
  const opened = openedValues(edit);
  const typed = { ...opened, url: 'https://hooks.slack.com/services/b' };

  it('is true when an edit sends a new URL, even one typed again identical', () => {
    expect(changesUrl(edit, typed, true)).toBe(true);
    expect(changesUrl(edit, { ...typed, url: ' x ' }, true)).toBe(true);
  });

  it('is false while the URL is empty, the field disabled or the form adds', () => {
    expect(changesUrl(edit, opened, true)).toBe(false);
    expect(changesUrl(edit, { ...opened, url: '  ' }, true)).toBe(false);
    expect(changesUrl(edit, typed, false)).toBe(false);
    expect(changesUrl(add, typed, true)).toBe(false);
  });
});

describe('formComplete and formChanged', () => {
  it('needs a name, a URL and an event to add', () => {
    const filled = { ...NEW_WEBHOOK, name: 'A', url: 'http://a.test' };
    expect(formComplete(add, filled, true)).toBe(true);
    expect(formComplete(add, { ...filled, name: '  ' }, true)).toBe(false);
    expect(formComplete(add, { ...filled, url: ' ' }, true)).toBe(false);
    expect(formComplete(add, { ...filled, events: [] }, true)).toBe(false);
    expect(formComplete(undefined, filled, true)).toBe(false);
  });

  it('needs a change, a name and an event to edit', () => {
    const opened = openedValues(edit);
    expect(formComplete(edit, opened, true)).toBe(false);
    expect(formComplete(edit, { ...opened, enabled: false }, true)).toBe(true);
    expect(
      formComplete(edit, { ...opened, enabled: false, name: ' ' }, true),
    ).toBe(false);
    expect(
      formComplete(edit, { ...opened, enabled: false, events: [] }, true),
    ).toBe(false);
  });

  it('counts an add form as changed once a value differs from the opened one', () => {
    expect(formChanged(add, NEW_WEBHOOK, true)).toBe(false);
    expect(formChanged(add, { ...NEW_WEBHOOK, name: ' ' }, true)).toBe(false);
    expect(formChanged(add, { ...NEW_WEBHOOK, kind: 'discord' }, true)).toBe(
      true,
    );
    expect(formChanged(add, { ...NEW_WEBHOOK, enabled: false }, true)).toBe(
      true,
    );
    expect(formChanged(add, { ...NEW_WEBHOOK, events: ['merged'] }, true)).toBe(
      true,
    );
    expect(formChanged(undefined, { ...NEW_WEBHOOK, name: 'A' }, true)).toBe(
      false,
    );
  });
});

describe('shownWebhooks', () => {
  const read = { ...webhookList([teamChannel]), generation: 0 };
  const renamed = { ...teamChannel, name: 'Team room' };

  it('shows a saved webhook until a read started after the save', () => {
    const saved = [
      { webhook: renamed, generation: 1 },
      { webhook: opsHook, generation: 2 },
    ];
    expect(shownWebhooks(read, saved, new Set())).toEqual([renamed, opsHook]);
    expect(shownWebhooks({ ...read, generation: 2 }, saved, new Set())).toEqual(
      [teamChannel],
    );
  });

  it('keeps the last save of a webhook and drops the removed ones', () => {
    const saved = [
      { webhook: opsHook, generation: 1 },
      { webhook: { ...opsHook, name: 'Ops room' }, generation: 2 },
    ];
    expect(shownWebhooks(read, saved, new Set())).toEqual([
      teamChannel,
      { ...opsHook, name: 'Ops room' },
    ]);
    expect(shownWebhooks(read, saved, new Set([opsHook.id]))).toEqual([
      teamChannel,
    ]);
    expect(shownWebhooks(undefined, [], new Set())).toEqual([]);
  });
});
