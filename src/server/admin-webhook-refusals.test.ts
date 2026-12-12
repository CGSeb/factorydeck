import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { notificationWebhook } from '../db/schema.ts';
import { type AuthHarness, authHarness } from '../test/auth-app.ts';
import { NEW_SLACK, call, shop, signIn } from '../test/webhook-routes.ts';
import { KEY_TEXT, addWebhook } from '../test/webhooks.ts';

let h: AuthHarness;
let cookie: string;
let id: number;

beforeEach(async () => {
  h = await authHarness({ linkRoots: false });
  h.secretKey = KEY_TEXT;
  cookie = await signIn(h);
  id = await shop(h);
});

afterEach(async () => {
  await h.close();
});

const KIND = {
  error: 'Choose Slack, Discord or Generic webhook',
  field: 'kind',
};
const NAME = {
  error: 'Name must be text of 1 to 60 characters',
  field: 'name',
};
const SLACK_URL_ERROR = {
  error:
    'Use a Slack incoming webhook URL, like https://hooks.slack.com/services/…',
  field: 'url',
};
const EVENTS = { error: 'Choose at least one event', field: 'events' };
const ENABLED = { error: 'Must be true or false', field: 'enabled' };

function post(
  body: unknown,
  options: { up?: boolean } = {},
): Promise<Response> {
  return call(h, ['POST', `${id}/webhooks`], cookie, { body, ...options });
}

async function stored(): Promise<number> {
  return (await h.db.select().from(notificationWebhook)).length;
}

describe('POST /api/admin/projects/:id/webhooks refusals', () => {
  const refusals: [string, unknown, unknown][] = [
    ['a body that is not an object', '[1]', KIND],
    ['a body that is not JSON', 'nope', KIND],
    ['a missing kind', { ...NEW_SLACK, kind: undefined }, KIND],
    ['a kind with other letter case', { ...NEW_SLACK, kind: 'Slack' }, KIND],
    ['a missing name', { ...NEW_SLACK, name: undefined }, NAME],
    ['a name that is not text', { ...NEW_SLACK, name: 5 }, NAME],
    ['a name of spaces', { ...NEW_SLACK, name: '   ' }, NAME],
    ['a name over 60 characters', { ...NEW_SLACK, name: 'n'.repeat(61) }, NAME],
    [
      'a name with a control character',
      { ...NEW_SLACK, name: 'a\u0007b' },
      NAME,
    ],
    ['a name with DEL', { ...NEW_SLACK, name: 'a\u007fb' }, NAME],
    ['a missing URL', { ...NEW_SLACK, url: undefined }, SLACK_URL_ERROR],
    ['a URL that is not text', { ...NEW_SLACK, url: 1 }, SLACK_URL_ERROR],
    [
      'a URL of another kind',
      { ...NEW_SLACK, url: 'https://discord.com/api/webhooks/1/a' },
      SLACK_URL_ERROR,
    ],
    [
      'a Discord URL that is not one',
      {
        ...NEW_SLACK,
        kind: 'discord',
        url: 'https://hooks.slack.com/services/x',
      },
      {
        error:
          'Use a Discord webhook URL, like https://discord.com/api/webhooks/…',
        field: 'url',
      },
    ],
    [
      'a generic URL that is not http',
      { ...NEW_SLACK, kind: 'generic', url: 'ftp://example.test' },
      { error: 'Use an http:// or https:// URL', field: 'url' },
    ],
    [
      'a URL with credentials',
      { ...NEW_SLACK, kind: 'generic', url: 'https://a:b@example.test/in' },
      { error: 'Remove the user name and password from the URL', field: 'url' },
    ],
    [
      'a URL over 2000 characters',
      {
        ...NEW_SLACK,
        kind: 'generic',
        url: `https://example.test/${'a'.repeat(1990)}`,
      },
      { error: 'URL must be at most 2000 characters', field: 'url' },
    ],
    ['missing events', { ...NEW_SLACK, events: undefined }, EVENTS],
    ['events that are not a list', { ...NEW_SLACK, events: 'merged' }, EVENTS],
    ['no event', { ...NEW_SLACK, events: [] }, EVENTS],
    ['an unknown event', { ...NEW_SLACK, events: ['merged', 'test'] }, EVENTS],
    ['a missing enabled', { ...NEW_SLACK, enabled: undefined }, ENABLED],
    [
      'an enabled that is not a boolean',
      { ...NEW_SLACK, enabled: 'true' },
      ENABLED,
    ],
  ];

  it.each(refusals)(
    'answers 400 for %s and adds nothing',
    async (_name, body, error) => {
      const response = await post(body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(error);
      expect(await stored()).toBe(0);
    },
  );

  it('answers only the first wrong field, in the order of the fields', async () => {
    const all = { kind: 'x', name: '', url: 1, events: [], enabled: 1 };
    const order = [KIND, NAME, SLACK_URL_ERROR, EVENTS, ENABLED];
    let body: Record<string, unknown> = all;
    for (const [index, expected] of order.entries()) {
      const response = await post(body);
      expect(await response.json()).toEqual(expected);
      body = {
        ...body,
        ...[
          { kind: 'slack' },
          { name: 'ok' },
          { url: 'https://hooks.slack.com/services/x' },
          { events: ['merged'] },
        ][index],
      };
    }
  });

  it('answers 400 before the 503s and the 404, and the key 503 before the database 503', async () => {
    h.secretKey = undefined;
    const bad = await call(h, ['POST', `${id + 1}/webhooks`], cookie, {
      body: { ...NEW_SLACK, events: [] },
      up: false,
    });
    expect(bad.status).toBe(400);

    const noKey = await post(NEW_SLACK, { up: false });
    expect(noKey.status).toBe(503);
    expect(await noKey.json()).toEqual({
      error: 'No secret key: set FACTORYDECK_SECRET_KEY',
    });

    h.secretKey = 'not a key';
    expect((await post(NEW_SLACK)).status).toBe(503);
    expect(await stored()).toBe(0);
  });

  it('answers 503 while the database is down, then 404 for no project', async () => {
    const down = await post(NEW_SLACK, { up: false });
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });

    const missing = await call(h, ['POST', `${id + 1}/webhooks`], cookie, {
      body: NEW_SLACK,
    });
    expect(missing.status).toBe(404);
    const badId = await call(h, ['POST', '01/webhooks'], cookie, { body: {} });
    expect(badId.status).toBe(404);
  });

  it('answers 409 once the project has 10 webhooks, and allows the same URL twice', async () => {
    expect((await post(NEW_SLACK)).status).toBe(201);
    expect((await post(NEW_SLACK)).status).toBe(201);
    for (let index = 2; index < 10; index += 1) await addWebhook(h.db, id);

    const response = await post(NEW_SLACK);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'A project has at most 10 webhooks',
    });
    expect(await stored()).toBe(10);
  });

  it('never makes 11 webhooks from two adds at once', async () => {
    for (let index = 0; index < 9; index += 1) await addWebhook(h.db, id);
    const answers = await Promise.all([post(NEW_SLACK), post(NEW_SLACK)]);

    expect(
      answers.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([201, 409]);
    expect(await stored()).toBe(10);
  });
});
