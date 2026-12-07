import { describe, expect, it } from 'vitest';
import { trackerConnection } from '../db/schema.ts';
import { MANAGERS_ONLY } from '../team/types.ts';
import { START } from '../test/auth-app.ts';
import { TOKEN_CHARACTERS } from '../trackers/connection-fields.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  GOOD_KEY,
  asDev,
  asManager,
  change,
  create,
  created,
  storedCount,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

const VALID = { kind: 'linear', name: 'Acme', team: 'ENG', token: GOOD_KEY };

function invalid(field: string, message: string) {
  return { status: 400, body: { error: 'INVALID_FIELD', message, field } };
}

const NO_SECRET = {
  status: 503,
  body: {
    error: 'NO_SECRET_KEY',
    message: 'No secret key: set FACTORYDECK_SECRET_KEY',
  },
};

describe('POST /api/admin/trackers refusals', () => {
  it.each([
    [{}, 'kind', 'Kind is required'],
    [{ kind: 3, name: '' }, 'kind', 'Kind must be linear or jira'],
    [{ kind: 'Linear' }, 'kind', 'Kind must be linear or jira'],
    [{ ...VALID, name: 3, team: '' }, 'name', 'Name is required'],
    [{ ...VALID, name: '   ', team: '' }, 'name', 'Name is required'],
    [
      { ...VALID, name: 'é'.repeat(61) },
      'name',
      'Name must be at most 60 characters',
    ],
    [
      { ...VALID, name: 'a\u0000b' },
      'name',
      'Name cannot contain a null character',
    ],
    [{ ...VALID, team: undefined, token: '' }, 'team', 'Team is required'],
    [{ ...VALID, team: '  ', token: '' }, 'team', 'Team is required'],
    [{ ...VALID, team: 7 }, 'team', 'Team is required'],
    [
      { ...VALID, team: '1ENG' },
      'team',
      expect.stringContaining('Team must be a team key') as string,
    ],
    [
      { ...VALID, team: 'ENGINEERING' },
      'team',
      expect.stringContaining('Team must be a team key') as string,
    ],
    [
      { ...VALID, team: 'EN-G' },
      'team',
      expect.stringContaining('Team must be a team key') as string,
    ],
    [{ ...VALID, token: 5 }, 'token', 'Token is required'],
    [{ ...VALID, token: ' \n ' }, 'token', 'Token is required'],
    [
      { ...VALID, token: 'x'.repeat(513) },
      'token',
      'Token must be at most 512 characters',
    ],
    [{ ...VALID, token: 'lin_api_\u200bkey' }, 'token', TOKEN_CHARACTERS],
    [{ ...VALID, token: 'lin\napi' }, 'token', TOKEN_CHARACTERS],
    [{ ...VALID, token: 'lin api' }, 'token', TOKEN_CHARACTERS],
  ])('refuses %j on its first invalid field', async (body, field, message) => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    expect(await create(cookie, body)).toEqual(invalid(field, message));
    expect(calls).toHaveLength(0);
  });

  it('reads a body that is not a JSON object as {}', async () => {
    const cookie = await asManager();
    for (const body of ['[1]', '"text"', 'null', 'not json']) {
      expect(await create(cookie, body)).toEqual(
        invalid('kind', 'Kind is required'),
      );
    }
  });

  it('accepts a name of 60 code points and a team key of 10 characters', async () => {
    useFakeLinear();
    const cookie = await asManager();
    expect(
      (await create(cookie, { ...VALID, name: '😀'.repeat(60), team: 'OPS' }))
        .status,
    ).toBe(201);
  });

  it('refuses Jira after the fields and before anything else', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    await created(cookie, 'Acme');
    h.secretKey = undefined;
    expect(await create(cookie, { ...VALID, kind: 'jira', name: '' })).toEqual(
      invalid('name', 'Name is required'),
    );
    expect(await create(cookie, { ...VALID, kind: 'jira' })).toEqual({
      status: 400,
      body: {
        error: 'UNSUPPORTED_KIND',
        message: 'Jira connections are not available yet',
      },
    });
    expect(calls).toHaveLength(1);
  });

  it('refuses a name taken in another letter case before the secret key', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    await created(cookie, 'Acme Linear');
    h.secretKey = undefined;
    expect(await create(cookie, { ...VALID, name: ' ACME linear ' })).toEqual({
      status: 409,
      body: {
        error: 'NAME_TAKEN',
        message: 'Another connection is already named ACME linear.',
      },
    });
    expect(calls).toHaveLength(1);
  });

  it('refuses without a valid secret key before calling Linear', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    for (const key of [undefined, 'not a key']) {
      h.secretKey = key;
      expect(await create(cookie, { ...VALID, token: 'lin_bad' })).toEqual(
        NO_SECRET,
      );
    }
    expect(calls).toHaveLength(0);
    expect(await storedCount()).toBe(0);
  });

  it("answers the check's refusals, storing nothing", async () => {
    useFakeLinear();
    const cookie = await asManager();
    expect(await create(cookie, { ...VALID, token: 'lin_wrong' })).toEqual({
      status: 422,
      body: { error: 'BAD_TOKEN', message: 'Linear refused this API key.' },
    });
    expect(await create(cookie, { ...VALID, team: 'qa' })).toEqual({
      status: 422,
      body: {
        error: 'NO_TEAM',
        message: 'Linear has no team QA that this key can read.',
      },
    });
    h.linear = () =>
      Promise.resolve({ status: 429, headers: {}, body: undefined });
    expect(await create(cookie, VALID)).toEqual({
      status: 422,
      body: {
        error: 'RATE_LIMITED',
        message: "Linear's rate limit is reached; try again in a few minutes.",
      },
    });
    h.linear = () => Promise.reject(new Error('getaddrinfo ENOTFOUND'));
    expect(await create(cookie, VALID)).toEqual({
      status: 503,
      body: { error: 'TRACKER_UNREACHABLE', message: 'Linear did not answer.' },
    });
    expect(await storedCount()).toBe(0);
  });

  it('answers NAME_TAKEN when another save takes the name while the check runs', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const answer = h.linear;
    h.linear = async (request) => {
      await h.db.insert(trackerConnection).values({
        kind: 'linear',
        name: 'acme',
        site: 'example',
        defaultScope: 'ENG',
        tokenCiphertext: 'v1:a:b:c',
        tokenSetAt: START,
        createdAt: START,
      });
      return answer(request);
    };
    expect(await create(cookie, VALID)).toEqual({
      status: 409,
      body: {
        error: 'NAME_TAKEN',
        message: 'Another connection is already named Acme.',
      },
    });
    expect(calls).toHaveLength(1);
    expect(await storedCount()).toBe(1);
  });

  it('answers unreachable and stores nothing when the database stops after Linear accepted', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const answer = h.linear;
    h.linear = async (request) => {
      h.databaseUp = () => false;
      return answer(request);
    };
    expect(await create(cookie, VALID)).toEqual({
      status: 503,
      body: { status: 'unreachable', refreshSeconds: 10 },
    });
    h.databaseUp = () => true;
    expect(await storedCount()).toBe(0);
  });

  it('answers unreachable before the name check when the database does not answer', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    h.databaseUp = () => false;
    expect(await create(cookie, VALID)).toEqual({
      status: 503,
      body: { status: 'unreachable', refreshSeconds: 10 },
    });
    expect(calls).toHaveLength(0);
  });
});

describe('PATCH /api/admin/trackers/<id> refusals', () => {
  it('answers 403 first, then 404 for an unknown or malformed id, before the body', async () => {
    useFakeLinear();
    const manager = await asManager();
    const id = await created(manager);
    const dev = await asDev();
    expect(await change(dev, 999, { kind: 'x' })).toEqual({
      status: 403,
      body: { error: MANAGERS_ONLY },
    });
    for (const unknown of [id + 1, '0', 'abc', '-3']) {
      expect(await change(manager, unknown, { kind: 'linear' })).toEqual({
        status: 404,
        body: { error: 'NOT_FOUND', message: 'Not found' },
      });
    }
  });

  it.each([
    [
      { kind: 'linear', name: '' },
      'kind',
      'The kind of a connection cannot change',
    ],
    [{ kind: null }, 'kind', 'The kind of a connection cannot change'],
    [{ name: null, team: 'x-' }, 'name', 'Name is required'],
    [{ name: ' ', team: 'x-' }, 'name', 'Name is required'],
    [{ team: '', token: '' }, 'team', 'Team is required'],
    [
      { team: 'TOOLONGTEAM' },
      'team',
      expect.stringContaining('Team must be a team key') as string,
    ],
    [{ token: '' }, 'token', 'Token is required'],
    [
      { token: 'x'.repeat(513) },
      'token',
      'Token must be at most 512 characters',
    ],
    [{ token: 'lin_api_\u200bkey' }, 'token', TOKEN_CHARACTERS],
  ])('refuses %j on its first invalid field', async (body, field, message) => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    expect(await change(cookie, id, body)).toEqual(invalid(field, message));
    expect(calls).toHaveLength(1);
  });

  it('refuses a name another connection has, without letter case, but not its own', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie, 'Acme');
    await created(cookie, 'Other');
    expect(await change(cookie, id, { name: 'OTHER', team: 'x-' })).toEqual(
      invalid(
        'team',
        expect.stringContaining('Team must be a team key') as string,
      ),
    );
    h.secretKey = undefined;
    expect(await change(cookie, id, { name: 'OTHER', team: 'OPS' })).toEqual({
      status: 409,
      body: {
        error: 'NAME_TAKEN',
        message: 'Another connection is already named OTHER.',
      },
    });
    expect(await change(cookie, id, { name: 'ACME' })).toMatchObject({
      status: 200,
      body: { name: 'ACME' },
    });
  });

  it('needs a secret key only to change the team or the key, before Linear', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    h.secretKey = undefined;
    expect(await change(cookie, id, { team: 'OPS' })).toEqual(NO_SECRET);
    expect(await change(cookie, id, { token: 'lin_bad' })).toEqual(NO_SECRET);
    expect(calls).toHaveLength(1);
  });
});
