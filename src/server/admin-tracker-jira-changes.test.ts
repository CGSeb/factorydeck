import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { DEMO_JIRA } from '../demo/fake-jira.ts';
import { trackerConnection } from '../db/schema.ts';
import { decryptSecret, encryptSecret } from '../team/token-cipher.ts';
import { DAY_MS, START } from '../test/auth-app.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  JIRA_EMAIL,
  JIRA_TOKEN,
  SECRET_BYTES,
  asManager,
  change,
  createdJira,
  stored,
  useFakeJira,
} from '../test/trackers.ts';

useHarness();

const OTHER_TOKEN = 'jira_api_other_token';

const UNREADABLE = {
  status: 422,
  body: {
    error: 'KEY_UNREADABLE',
    message: 'The API key cannot be decrypted: set it again.',
    field: 'token',
  },
};

async function unreadable(id: number): Promise<void> {
  await h.db
    .update(trackerConnection)
    .set({
      tokenCiphertext: encryptSecret(
        SECRET_BYTES,
        { kind: 'connection', connectionId: id + 1 },
        JIRA_TOKEN,
      ),
    })
    .where(eq(trackerConnection.id, id));
}

describe('PATCH /api/admin/trackers/<id> of a Jira connection', () => {
  it('answers {} and a rename without Jira nor a secret key', async () => {
    const calls = useFakeJira();
    const cookie = await asManager();
    const id = await createdJira(cookie);
    h.secretKey = undefined;
    h.clock = new Date(START.getTime() + DAY_MS);
    expect(await change(cookie, id, {})).toMatchObject({
      status: 200,
      body: { id, name: 'Acme Jira', email: JIRA_EMAIL },
    });
    expect(await change(cookie, id, { name: ' Renamed ' })).toMatchObject({
      status: 200,
      body: { name: 'Renamed', tokenSetAt: START.toISOString() },
    });
    expect(calls).toHaveLength(2);
  });

  it('checks a new email with the stored token, and keeps when the token was set', async () => {
    const data = { ...DEMO_JIRA, email: 'new@example.com' };
    const cookie = await asManager();
    useFakeJira();
    const id = await createdJira(cookie);
    const calls = useFakeJira(data);
    h.clock = new Date(START.getTime() + DAY_MS);
    expect(
      await change(cookie, id, { email: ' New@Example.com ' }),
    ).toMatchObject({
      status: 200,
      body: { email: 'new@example.com', tokenSetAt: START.toISOString() },
    });
    expect(calls.map(({ email, token }) => [email, token])).toEqual([
      ['new@example.com', JIRA_TOKEN],
      ['new@example.com', JIRA_TOKEN],
    ]);
    expect(await stored(id)).toMatchObject({ email: 'new@example.com' });
  });

  it('refuses an email Jira does not accept with the stored token, changing nothing', async () => {
    useFakeJira();
    const cookie = await asManager();
    const id = await createdJira(cookie);
    const before = await stored(id);
    expect(await change(cookie, id, { email: 'other@example.com' })).toEqual({
      status: 422,
      body: {
        error: 'BAD_TOKEN',
        message: 'Jira refused this email and API token.',
        field: 'token',
      },
    });
    expect(await stored(id)).toEqual(before);
  });

  it('checks a new project key with the stored credentials, upper-cased', async () => {
    const cookie = await asManager();
    useFakeJira();
    const id = await createdJira(cookie);
    const calls = useFakeJira();
    expect(await change(cookie, id, { team: ' ops ' })).toMatchObject({
      status: 200,
      body: { defaultScope: 'OPS' },
    });
    expect(calls.map(({ path }) => path)).toEqual([
      '/rest/api/3/myself',
      '/rest/api/3/project/OPS',
    ]);
    expect(await change(cookie, id, { team: 'NOPE' })).toEqual({
      status: 422,
      body: {
        error: 'NO_TEAM',
        message: 'Jira has no project NOPE that this account can read.',
        field: 'team',
      },
    });
    expect(await change(cookie, id, { team: 'X_Y' })).toEqual({
      status: 400,
      body: {
        error: 'INVALID_FIELD',
        message: 'Jira project keys with an underscore are not supported',
        field: 'team',
      },
    });
    expect(await stored(id)).toMatchObject({ defaultScope: 'OPS' });
  });

  it('stores a new token, checked with the stored email and project key, and who set it', async () => {
    const cookie = await asManager();
    useFakeJira();
    const id = await createdJira(cookie);
    const calls = useFakeJira({ ...DEMO_JIRA, token: OTHER_TOKEN });
    h.clock = new Date(START.getTime() + DAY_MS);
    expect(
      await change(cookie, id, { token: ` ${OTHER_TOKEN} ` }),
    ).toMatchObject({
      status: 200,
      body: { tokenSetAt: new Date(START.getTime() + DAY_MS).toISOString() },
    });
    expect(calls.map(({ email, token, path }) => [email, token, path])).toEqual(
      [
        [JIRA_EMAIL, OTHER_TOKEN, '/rest/api/3/myself'],
        [JIRA_EMAIL, OTHER_TOKEN, '/rest/api/3/project/ABC'],
      ],
    );
    expect(
      decryptSecret(
        SECRET_BYTES,
        { kind: 'connection', connectionId: id },
        (await stored(id))?.tokenCiphertext ?? '',
      ),
    ).toBe(OTHER_TOKEN);
  });

  it('changes the email, the project key and the token together', async () => {
    const cookie = await asManager();
    useFakeJira();
    const id = await createdJira(cookie);
    useFakeJira({ ...DEMO_JIRA, email: 'b@example.com', token: OTHER_TOKEN });
    expect(
      await change(cookie, id, {
        email: 'b@example.com',
        team: 'OPS',
        token: OTHER_TOKEN,
      }),
    ).toMatchObject({
      status: 200,
      body: { email: 'b@example.com', defaultScope: 'OPS' },
    });
  });

  it('answers KEY_UNREADABLE for an email or a project key when the stored token does not decrypt, without Jira', async () => {
    const calls = useFakeJira();
    const cookie = await asManager();
    const id = await createdJira(cookie);
    await unreadable(id);
    expect(await change(cookie, id, { email: 'b@example.com' })).toEqual(
      UNREADABLE,
    );
    expect(await change(cookie, id, { team: 'OPS' })).toEqual(UNREADABLE);
    expect(calls).toHaveLength(2);
    expect(
      await change(cookie, id, { team: 'OPS', token: JIRA_TOKEN }),
    ).toMatchObject({ status: 200 });
  });

  it('needs a secret key for an email, a project key or a token, before Jira', async () => {
    const calls = useFakeJira();
    const cookie = await asManager();
    const id = await createdJira(cookie);
    h.secretKey = undefined;
    for (const body of [
      { email: 'b@example.com' },
      { team: 'OPS' },
      { token: JIRA_TOKEN },
    ]) {
      expect(await change(cookie, id, body)).toMatchObject({
        status: 503,
        body: { error: 'NO_SECRET_KEY' },
      });
    }
    expect(calls).toHaveLength(2);
  });

  it('answers 404 and stores nothing when the connection is removed while its check runs', async () => {
    useFakeJira();
    const cookie = await asManager();
    const id = await createdJira(cookie);
    const answer = h.jira;
    h.jira = async (request) => {
      await h.db.delete(trackerConnection).where(eq(trackerConnection.id, id));
      return answer(request);
    };
    expect(await change(cookie, id, { team: 'OPS' })).toEqual({
      status: 404,
      body: { error: 'NOT_FOUND', message: 'Not found' },
    });
    expect(await stored(id)).toBeUndefined();
  });

  it('answers unreachable and stores nothing when the database stops after Jira accepted', async () => {
    useFakeJira();
    const cookie = await asManager();
    const id = await createdJira(cookie);
    const before = await stored(id);
    const answer = h.jira;
    h.jira = async (request) => {
      h.databaseUp = () => false;
      return answer(request);
    };
    expect(await change(cookie, id, { team: 'OPS' })).toEqual({
      status: 503,
      body: { status: 'unreachable', refreshSeconds: 10 },
    });
    h.databaseUp = () => true;
    expect(await stored(id)).toEqual(before);
  });
});
