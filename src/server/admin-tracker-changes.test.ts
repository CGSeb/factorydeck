import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { trackerConnection } from '../db/schema.ts';
import { DEMO_LINEAR, fakeLinear } from '../demo/fake-linear.ts';
import { decryptSecret, encryptSecret } from '../team/token-cipher.ts';
import { DAY_MS, START } from '../test/auth-app.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  GOOD_KEY,
  SECRET,
  SECRET_BYTES,
  asManager,
  change,
  created,
  stored,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

const LATER = new Date(START.getTime() + DAY_MS);
const OTHER_KEY = 'lin_api_other_workspace';
const NEW_KEY = 'lin_api_new_key_same_workspace';

function twoWorkspaces(): string[] {
  const keys: string[] = [];
  h.secretKey = SECRET;
  const example = fakeLinear(DEMO_LINEAR);
  const same = fakeLinear({ ...DEMO_LINEAR, key: NEW_KEY });
  const other = fakeLinear({
    ...DEMO_LINEAR,
    key: OTHER_KEY,
    organization: { urlKey: 'elsewhere', name: 'Elsewhere' },
  });
  h.linear = (request) => {
    keys.push(request.key);
    if (request.key === OTHER_KEY) return other(request);
    if (request.key === NEW_KEY) return same(request);
    return example(request);
  };
  return keys;
}

describe('PATCH /api/admin/trackers/<id>', () => {
  it('answers the connection unchanged for {}, without Linear nor a secret key', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    const before = await stored(id);
    h.secretKey = undefined;
    const answer = await change(cookie, id, {});
    expect(answer).toMatchObject({
      status: 200,
      body: { id, name: 'Acme Linear', defaultScope: 'ENG', site: 'example' },
    });
    expect(JSON.stringify(answer)).not.toContain('v1:');
    expect(await change(cookie, id, '[1, 2]')).toMatchObject({ status: 200 });
    expect(await change(cookie, id, 'not json')).toMatchObject({ status: 200 });
    expect(calls).toHaveLength(1);
    expect(await stored(id)).toEqual(before);
  });

  it('renames without Linear nor a secret key, trimmed, keeping the key', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    const before = await stored(id);
    h.secretKey = undefined;
    h.clock = LATER;
    expect(
      await change(cookie, id, { name: '  acme LINEAR ', other: 1 }),
    ).toMatchObject({
      status: 200,
      body: { name: 'acme LINEAR', tokenSetAt: START.toISOString() },
    });
    expect(calls).toHaveLength(1);
    expect(await stored(id)).toEqual({ ...before, name: 'acme LINEAR' });
  });

  it('checks the stored key with the new team, upper-cased, before changing it', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    const before = await stored(id);
    h.clock = LATER;
    expect(await change(cookie, id, { team: ' ops' })).toMatchObject({
      status: 200,
      body: { defaultScope: 'OPS', tokenSetAt: START.toISOString() },
    });
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({
      key: GOOD_KEY,
      variables: { team: 'OPS' },
    });
    expect(await stored(id)).toEqual({ ...before, defaultScope: 'OPS' });
  });

  it('refuses a team Linear does not have, changing nothing', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    const before = await stored(id);
    expect(await change(cookie, id, { team: 'qa', name: 'Renamed' })).toEqual({
      status: 422,
      body: {
        error: 'NO_TEAM',
        message: 'Linear has no team QA that this key can read.',
      },
    });
    expect(await stored(id)).toEqual(before);
  });

  it('stores a new key of the same workspace, checked with the stored team, and who set it', async () => {
    const keys = twoWorkspaces();
    const cookie = await asManager();
    const id = await created(cookie);
    h.clock = LATER;
    expect(await change(cookie, id, { token: ` ${NEW_KEY} ` })).toMatchObject({
      status: 200,
      body: { tokenSetAt: LATER.toISOString(), createdAt: START.toISOString() },
    });
    expect(keys).toEqual([GOOD_KEY, NEW_KEY]);
    const row = await stored(id);
    expect(
      decryptSecret(
        SECRET_BYTES,
        { kind: 'connection', connectionId: id },
        row?.tokenCiphertext ?? '',
      ),
    ).toBe(NEW_KEY);
    expect(row).toMatchObject({ tokenSetAt: LATER, defaultScope: 'ENG' });
  });

  it('refuses a key of another workspace with OTHER_WORKSPACE, keeping the site', async () => {
    twoWorkspaces();
    const cookie = await asManager();
    const id = await created(cookie);
    const before = await stored(id);
    expect(await change(cookie, id, { token: OTHER_KEY, team: 'OPS' })).toEqual(
      {
        status: 422,
        body: {
          error: 'OTHER_WORKSPACE',
          message:
            'This key belongs to Linear workspace elsewhere, not example.',
        },
      },
    );
    expect(await stored(id)).toEqual(before);
  });

  it('refuses a refused new key before the workspace, changing nothing', async () => {
    twoWorkspaces();
    const cookie = await asManager();
    const id = await created(cookie);
    const before = await stored(id);
    expect(await change(cookie, id, { token: 'lin_api_wrong' })).toEqual({
      status: 422,
      body: { error: 'BAD_TOKEN', message: 'Linear refused this API key.' },
    });
    expect(await stored(id)).toEqual(before);
  });

  it('answers KEY_UNREADABLE when the stored key does not decrypt, without Linear', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    await h.db
      .update(trackerConnection)
      .set({
        tokenCiphertext: encryptSecret(
          SECRET_BYTES,
          { kind: 'connection', connectionId: id + 1 },
          GOOD_KEY,
        ),
      })
      .where(eq(trackerConnection.id, id));
    const unreadable = {
      status: 422,
      body: {
        error: 'KEY_UNREADABLE',
        message: 'The API key cannot be decrypted: set it again.',
        field: 'token',
      },
    };
    expect(await change(cookie, id, { team: 'OPS' })).toEqual(unreadable);
    h.secretKey = Buffer.alloc(32, 6).toString('base64');
    await h.db
      .update(trackerConnection)
      .set({
        tokenCiphertext: encryptSecret(
          SECRET_BYTES,
          { kind: 'connection', connectionId: id },
          GOOD_KEY,
        ),
      })
      .where(eq(trackerConnection.id, id));
    expect(await change(cookie, id, { team: 'OPS' })).toEqual(unreadable);
    expect(calls).toHaveLength(1);
    expect(
      await change(cookie, id, { team: 'OPS', token: GOOD_KEY }),
    ).toMatchObject({
      status: 200,
    });
  });

  it('answers 404 and stores nothing when the connection is removed while its check runs', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    const answer = h.linear;
    h.linear = async (request) => {
      await h.db.delete(trackerConnection).where(eq(trackerConnection.id, id));
      return answer(request);
    };
    expect(await change(cookie, id, { team: 'OPS', name: 'Gone' })).toEqual({
      status: 404,
      body: { error: 'NOT_FOUND', message: 'Not found' },
    });
    expect(calls).toHaveLength(2);
    expect(await stored(id)).toBeUndefined();
  });

  it('answers unreachable and stores nothing when the database stops after Linear accepted', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    const before = await stored(id);
    const answer = h.linear;
    h.linear = async (request) => {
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
