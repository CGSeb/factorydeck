import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { notificationWebhook } from '../db/schema.ts';
import { decryptSecret } from '../team/token-cipher.ts';
import { type AuthHarness, START, authHarness } from '../test/auth-app.ts';
import { call, shop, signIn } from '../test/webhook-routes.ts';
import { KEY, KEY_TEXT, addWebhook, webhookRow } from '../test/webhooks.ts';

let h: AuthHarness;
let cookie: string;
let id: number;
let hook: number;

beforeEach(async () => {
  h = await authHarness({ linkRoots: false });
  h.secretKey = KEY_TEXT;
  cookie = await signIn(h);
  id = await shop(h);
  hook = await addWebhook(h.db, id, {
    kind: 'discord',
    name: 'Old',
    events: ['merged', 'waiting'],
  });
  await h.db
    .update(notificationWebhook)
    .set({
      lastSuccessAt: START,
      lastFailureAt: START,
      lastFailure: 'HTTP 500',
    })
    .where(eq(notificationWebhook.id, hook));
});

afterEach(async () => {
  await h.close();
});

function patch(
  body: unknown,
  options: { up?: boolean; path?: string } = {},
): Promise<Response> {
  return call(h, ['PATCH', options.path ?? `${id}/webhooks/${hook}`], cookie, {
    body,
    ...(options.up === undefined ? {} : { up: options.up }),
  });
}

const DISCORD = 'https://discord.com/api/webhooks/42/newTOKEN_abcd';

describe('PATCH /api/admin/projects/:id/webhooks/:webhookId', () => {
  it('changes the fields sent and ignores kind and unknown fields', async () => {
    const response = await patch({
      name: ' New ',
      events: ['waiting', 'job-failed'],
      enabled: false,
      kind: 'slack',
      extra: true,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id: hook,
      kind: 'discord',
      name: 'New',
      events: ['job-failed', 'waiting'],
      enabled: false,
      lastSuccessAt: START.toISOString(),
      lastFailureAt: START.toISOString(),
      lastFailure: 'HTTP 500',
    });
  });

  it.each([{}, '[1]', 'not json'])(
    'answers 200 unchanged for %j',
    async (body) => {
      const before = await webhookRow(h.db, hook);
      const response = await patch(body);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        name: 'Old',
        enabled: true,
      });
      expect(await webhookRow(h.db, hook)).toEqual(before);
    },
  );

  it('stores a new URL encrypted, with its hint, and clears the last results', async () => {
    const response = await patch({ url: DISCORD });
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(text).not.toContain('newTOKEN');
    expect(JSON.parse(text)).toMatchObject({
      urlHint: 'discord.com/…abcd',
      lastSuccessAt: null,
      lastFailureAt: null,
      lastFailure: null,
    });
    const row = await webhookRow(h.db, hook);
    expect(
      decryptSecret(
        KEY,
        { kind: 'notification-webhook', projectId: id },
        row?.urlCiphertext ?? '',
      ),
    ).toBe(DISCORD);
  });

  it('checks a new URL against the kind of the webhook', async () => {
    const response = await patch({ url: 'https://hooks.slack.com/services/x' });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error:
        'Use a Discord webhook URL, like https://discord.com/api/webhooks/…',
      field: 'url',
    });
  });

  it('answers the first wrong field sent, in the order of the fields', async () => {
    const wrong = { name: '', url: 1, events: [], enabled: 'no' };
    expect(await (await patch(wrong)).json()).toMatchObject({ field: 'name' });
    expect(await (await patch({ ...wrong, name: 'x' })).json()).toMatchObject({
      field: 'url',
    });
    expect(
      await (await patch({ ...wrong, name: 'x', url: DISCORD })).json(),
    ).toMatchObject({ field: 'events' });
    expect(await (await patch({ enabled: null })).json()).toEqual({
      error: 'Must be true or false',
      field: 'enabled',
    });
  });

  it('answers the key 503 only when a URL is sent', async () => {
    h.secretKey = undefined;
    const withUrl = await patch({ url: DISCORD });
    expect(withUrl.status).toBe(503);
    expect(await withUrl.json()).toEqual({
      error: 'No secret key: set FACTORYDECK_SECRET_KEY',
    });
    expect((await patch({ name: 'Renamed' })).status).toBe(200);
  });

  it('answers 400 before the database 503, and the database 503 before 404', async () => {
    const bad = await patch({ events: ['nope'] }, { up: false });
    expect(bad.status).toBe(400);
    const down = await patch({ name: 'x' }, { up: false });
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
    const downUrl = await patch({ url: DISCORD }, { up: false });
    expect(downUrl.status).toBe(503);
  });

  it('answers 404 for a bad id, no project, or a webhook of another project', async () => {
    for (const path of [
      `${id}/webhooks/x`,
      `0/webhooks/${hook}`,
      `${id + 1}/webhooks/${hook}`,
      `${id}/webhooks/${hook + 1}`,
    ]) {
      expect((await patch({ name: 'x' }, { path })).status).toBe(404);
      expect((await patch({ url: DISCORD }, { path })).status).toBe(404);
    }
    expect(await webhookRow(h.db, hook)).toMatchObject({ name: 'Old' });
  });
});
