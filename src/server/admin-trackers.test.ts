import { describe, expect, it } from 'vitest';
import { trackerConnection } from '../db/schema.ts';
import { decryptSecret } from '../team/token-cipher.ts';
import { MANAGERS_ONLY } from '../team/types.ts';
import { START } from '../test/auth-app.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  GOOD_KEY,
  SECRET_BYTES,
  TRACKERS,
  asDev,
  asManager,
  call,
  create,
  created,
  stored,
  storedCount,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

function connection(id: number, by: number, name = 'Acme Linear') {
  return {
    id,
    kind: 'linear',
    name,
    site: 'example',
    defaultScope: 'ENG',
    email: null,
    tokenSetAt: START.toISOString(),
    tokenSetBy: { id: by, name: 'Ada' },
    createdAt: START.toISOString(),
  };
}

describe('GET /api/admin/trackers', () => {
  it('answers no connection, with or without a secret key', async () => {
    useFakeLinear();
    const cookie = await asManager();
    expect(await call('GET', TRACKERS, cookie)).toEqual({
      status: 200,
      body: {
        status: 'ok',
        refreshSeconds: 10,
        secretKey: true,
        connections: [],
      },
    });
    h.secretKey = undefined;
    expect(await call('GET', TRACKERS, cookie)).toMatchObject({
      status: 200,
      body: { secretKey: false, connections: [] },
    });
  });

  it('lists every connection by name without letter case, never with the key', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const beta = await created(cookie, 'beta');
    const alpha = await created(cookie, 'Alpha');
    const gamma = await created(cookie, 'gamma');
    h.secretKey = undefined;
    const listed = await call('GET', TRACKERS, cookie);
    const by = (await stored(alpha))?.createdBy ?? 0;
    expect(listed).toEqual({
      status: 200,
      body: {
        status: 'ok',
        refreshSeconds: 10,
        secretKey: false,
        connections: [
          connection(alpha, by, 'Alpha'),
          connection(beta, by, 'beta'),
          connection(gamma, by, 'gamma'),
        ],
      },
    });
    expect(JSON.stringify(listed)).not.toContain(GOOD_KEY);
    expect(JSON.stringify(listed)).not.toContain('v1:');
  });

  it('shows no setter once the account that set the key is gone', async () => {
    const cookie = await asManager();
    await h.db.insert(trackerConnection).values({
      kind: 'linear',
      name: 'Orphan',
      site: 'example',
      defaultScope: 'OPS',
      tokenCiphertext: 'v1:a:b:c',
      tokenSetAt: START,
      createdAt: START,
    });
    expect(await call('GET', TRACKERS, cookie)).toMatchObject({
      body: { connections: [{ name: 'Orphan', tokenSetBy: null }] },
    });
  });

  it('answers unreachable when the database does not answer', async () => {
    const cookie = await asManager();
    h.databaseUp = () => false;
    expect(await call('GET', TRACKERS, cookie)).toEqual({
      status: 503,
      body: { status: 'unreachable', refreshSeconds: 10 },
    });
  });

  it('is for managers only', async () => {
    const cookie = await asDev();
    for (const method of ['GET', 'POST'] as const) {
      expect(
        await call(method, TRACKERS, cookie, method === 'GET' ? undefined : {}),
      ).toEqual({
        status: 403,
        body: { error: MANAGERS_ONLY },
      });
    }
    for (const method of ['PATCH', 'DELETE'] as const) {
      expect(await call(method, `${TRACKERS}/x`, cookie, {})).toEqual({
        status: 403,
        body: { error: MANAGERS_ONLY },
      });
    }
    expect((await call('GET', TRACKERS, '')).status).toBe(401);
  });
});

describe('POST /api/admin/trackers', () => {
  it('checks the key, then stores the trimmed name, the upper-cased team and the encrypted trimmed key', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const answer = await create(cookie, {
      kind: 'linear',
      name: '  Acme Linear  ',
      team: ' eng ',
      token: `  ${GOOD_KEY}\n`,
      extra: 'ignored',
    });
    const id = (answer.body as { id: number }).id;
    const row = await stored(id);
    expect(answer).toEqual({
      status: 201,
      body: connection(id, row?.createdBy ?? 0),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      key: GOOD_KEY,
      variables: { team: 'ENG' },
    });
    expect(row).toEqual({
      id,
      kind: 'linear',
      name: 'Acme Linear',
      site: 'example',
      defaultScope: 'ENG',
      email: null,
      tokenCiphertext: expect.stringMatching(/^v1:/) as string,
      tokenSetAt: START,
      tokenSetBy: row?.createdBy,
      createdAt: START,
      createdBy: row?.createdBy,
    });
    expect(row?.createdBy).toEqual(expect.any(Number));
    expect(JSON.stringify(answer)).not.toContain(GOOD_KEY);
    expect(
      decryptSecret(
        SECRET_BYTES,
        { kind: 'connection', connectionId: id },
        row?.tokenCiphertext ?? '',
      ),
    ).toBe(GOOD_KEY);
    expect(
      decryptSecret(
        SECRET_BYTES,
        { kind: 'connection', connectionId: id + 1 },
        row?.tokenCiphertext ?? '',
      ),
    ).toBeUndefined();
  });

  it('keeps any number of connections', async () => {
    useFakeLinear();
    const cookie = await asManager();
    for (let index = 0; index < 12; index += 1) {
      await created(cookie, `Workspace ${String(index)}`);
    }
    expect(await storedCount()).toBe(12);
    const listed = await call('GET', TRACKERS, cookie);
    expect(
      (listed.body as { connections: unknown[] }).connections,
    ).toHaveLength(12);
  });
});

describe('DELETE /api/admin/trackers/<id>', () => {
  it('removes the connection, also without a secret key', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    h.secretKey = undefined;
    expect(await call('DELETE', `${TRACKERS}/${String(id)}`, cookie)).toEqual({
      status: 204,
      body: null,
    });
    expect(await storedCount()).toBe(0);
    expect(await call('DELETE', `${TRACKERS}/${String(id)}`, cookie)).toEqual({
      status: 404,
      body: { error: 'NOT_FOUND', message: 'Not found' },
    });
  });

  it.each(['0', '-1', 'abc', '1.5', '99999999999999999999'])(
    'answers not found for the id %s',
    async (id) => {
      const cookie = await asManager();
      expect(await call('DELETE', `${TRACKERS}/${id}`, cookie)).toEqual({
        status: 404,
        body: { error: 'NOT_FOUND', message: 'Not found' },
      });
    },
  );

  it('answers unreachable when the database does not answer', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const id = await created(cookie);
    h.databaseUp = () => false;
    expect(await call('DELETE', `${TRACKERS}/${String(id)}`, cookie)).toEqual({
      status: 503,
      body: { status: 'unreachable', refreshSeconds: 10 },
    });
    h.databaseUp = () => true;
    expect(await storedCount()).toBe(1);
  });
});
