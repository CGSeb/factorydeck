import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { runnerToken, session } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { NORMAL_REMOTE, addProject, mainThread } from '../test/cli-batch.ts';
import { at } from '../test/jobs.ts';
import { BEAT, HEARTBEAT_PATH } from '../test/runner-heartbeat.ts';
import { TOKENS, runnerTokenTest } from '../test/runner-tokens.ts';

const t = runnerTokenTest();
const RUN_LOGIN = { error: 'Run factorydeck login' };
const ONLY_RUNNERS = { error: 'Runner tokens only run runners' };
const NAME_REQUIRED = {
  error: 'Runner name is required',
  field: 'X-FactoryDeck-Runner',
};

async function lastUsedAt(id: number): Promise<Date | null | undefined> {
  const [row] = await t.h.db
    .select({ lastUsedAt: runnerToken.lastUsedAt })
    .from(runnerToken)
    .where(eq(runnerToken.id, id));
  return row?.lastUsedAt;
}

function changeAccount(id: number, body: unknown) {
  return t.request(`/api/team/accounts/${String(id)}`, {
    method: 'PATCH',
    body,
  });
}

describe('routes under /api/cli/ with a runner token', () => {
  it('accepts me, version, ingest, offsets and the runner routes', async () => {
    const { token } = await t.createToken('Fleet');
    expect(
      (await t.withToken(token, '/api/cli/version', { method: 'GET' })).status,
    ).toBe(200);
    expect(
      (
        await t.withToken(token, '/api/cli/ingest/offsets', {
          body: { fileKeys: [] },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await t.withToken(token, HEARTBEAT_PATH, {
          runner: 'box',
          body: { ...BEAT, instance: 'token-instance-0001' },
        })
      ).status,
    ).toBe(200);
  });

  it.each([
    ['POST', '/api/cli/logout'],
    ['GET', '/api/cli/unknown'],
    ['POST', '/api/cli/me'],
  ])('answers 403 on %s %s', async (method, path) => {
    const { token } = await t.createToken('Fleet');
    expect(await t.withToken(token, path, { method })).toEqual({
      status: 403,
      body: ONLY_RUNNERS,
    });
  });

  it('answers 401 for a wrong or deleted runner token', async () => {
    const { id, token } = await t.createToken('Fleet');
    expect(
      await t.withToken('fdr_wrong', '/api/cli/me', { method: 'GET' }),
    ).toEqual({ status: 401, body: RUN_LOGIN });
    await t.request(`${TOKENS}/${String(id)}`, { method: 'DELETE' });
    expect(await t.withToken(token, '/api/cli/me', { method: 'GET' })).toEqual({
      status: 401,
      body: RUN_LOGIN,
    });
    expect(await t.withToken(token, '/api/cli/logout')).toEqual({
      status: 401,
      body: RUN_LOGIN,
    });
  });

  it.each([[undefined], [''], ['has space'], ['é'], ['a'.repeat(65)]])(
    'answers 400 on a runner route for the name %j, before the body',
    async (name) => {
      const { token } = await t.createToken('Fleet');
      for (const path of [
        HEARTBEAT_PATH,
        '/api/cli/runner/claim',
        '/api/cli/runner/runs/1/events',
        '/api/cli/runner/runs/1/complete',
      ]) {
        expect(
          await t.withToken(token, path, {
            body: {},
            ...(name === undefined ? {} : { runner: name }),
          }),
        ).toEqual({ status: 400, body: NAME_REQUIRED });
      }
    },
  );

  it.each([[''], ['has space'], ['é'], ['a'.repeat(65)]])(
    'answers 400 outside the runner routes for the name %j, before the body',
    async (name) => {
      const { token } = await t.createToken('Fleet');
      for (const [method, path, body] of [
        ['GET', '/api/cli/me', undefined],
        ['GET', '/api/cli/version', undefined],
        ['POST', '/api/cli/ingest', '{not json'],
        ['POST', '/api/cli/ingest/offsets', '{not json'],
      ] as const) {
        expect(
          await t.withToken(token, path, { method, body, runner: name }),
        ).toEqual({ status: 400, body: NAME_REQUIRED });
      }
    },
  );

  it('keeps answering 403 first on a route runner tokens cannot use', async () => {
    const { token } = await t.createToken('Fleet');
    expect(
      await t.withToken(token, '/api/cli/logout', { runner: 'has space' }),
    ).toEqual({ status: 403, body: ONLY_RUNNERS });
  });

  it('ignores the runner header with a connection token', async () => {
    const token = await t.cli.connect(t.ada.cookie, 'laptop');
    expect(
      (
        await t.withToken(token, HEARTBEAT_PATH, {
          runner: 'not valid!',
          body: { ...BEAT, instance: 'connection-instance1' },
        })
      ).status,
    ).toBe(200);
    expect(
      await t.withToken(token, '/api/cli/me', { method: 'GET', runner: 'box' }),
    ).toEqual({
      status: 200,
      body: {
        account: {
          id: t.ada.id,
          email: 'ada@example.test',
          name: 'Ada',
          role: 'dev',
        },
        machine: 'laptop',
        runnerToken: null,
      },
    });
  });

  it('answers me with the creator, the runner name and the token', async () => {
    const { id, token } = await t.createToken('Fleet');
    const bob = {
      id: t.bob.id,
      email: 'bob@example.test',
      name: 'Bob',
      role: 'manager',
    };
    expect(
      await t.withToken(token, '/api/cli/me', {
        method: 'GET',
        runner: 'box-1',
      }),
    ).toEqual({
      status: 200,
      body: {
        account: bob,
        machine: 'box-1',
        runnerToken: { id, name: 'Fleet' },
      },
    });
    expect(await t.withToken(token, '/api/cli/me', { method: 'GET' })).toEqual({
      status: 200,
      body: { account: bob, machine: null, runnerToken: { id, name: 'Fleet' } },
    });
  });

  it('moves last_used_at on each accepted request, at most once a minute', async () => {
    const { id, token } = await t.createToken('Fleet');
    expect(await lastUsedAt(id)).toBeNull();
    await t.withToken(token, '/api/cli/version', { method: 'GET' });
    expect(await lastUsedAt(id)).toEqual(START);
    t.cli.later(59_000);
    await t.withToken(token, '/api/cli/version', { method: 'GET' });
    expect(await lastUsedAt(id)).toEqual(START);
    t.cli.later(1_000);
    await t.withToken(token, '/api/cli/version', { method: 'GET' });
    expect(await lastUsedAt(id)).toEqual(at(60_000));
  });

  it('answers 503 while the database does not answer', async () => {
    const { token } = await t.createToken('Fleet');
    t.h.databaseUp = () => false;
    expect(
      (await t.withToken(token, '/api/cli/me', { method: 'GET' })).status,
    ).toBe(503);
  });
});

describe('sessions sent with a runner token', () => {
  async function sent(id: string) {
    const [row] = await t.h.db
      .select({
        accountId: session.sentByAccountId,
        machine: session.sentByMachine,
      })
      .from(session)
      .where(eq(session.id, id));
    return row;
  }

  it('records the creator and the runner name, or the token name without one', async () => {
    await addProject(t.h.db, NORMAL_REMOTE, 'acme-shop');
    const { token } = await t.createToken('Fleet');
    expect(
      (
        await t.withToken(token, '/api/cli/ingest', {
          runner: 'box-1',
          body: { parserVersion: 1, threads: [mainThread('s-1')] },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await t.withToken(token, '/api/cli/ingest', {
          body: { parserVersion: 1, threads: [mainThread('s-2')] },
        })
      ).status,
    ).toBe(200);
    expect(await sent('s-1')).toEqual({
      accountId: t.bob.id,
      machine: 'box-1',
    });
    expect(await sent('s-2')).toEqual({
      accountId: t.bob.id,
      machine: 'Fleet',
    });
  });
});

describe('the creator of a runner token', () => {
  it('keeps the token through a role change and loses it on deactivation, for good', async () => {
    expect((await changeAccount(t.ada.id, { role: 'manager' })).status).toBe(
      200,
    );
    const adaManager = await t.createToken('Fleet', t.ada.cookie);
    const { runnerId } = await t.tokenRunner(adaManager.token, 'box');
    expect((await changeAccount(t.ada.id, { role: 'dev' })).status).toBe(200);
    expect(
      (await t.withToken(adaManager.token, '/api/cli/me', { method: 'GET' }))
        .status,
    ).toBe(200);
    expect((await t.request(TOKENS)).body).toMatchObject({
      tokens: [{ name: 'Fleet', createdBy: { id: t.ada.id, name: 'Ada' } }],
    });
    expect((await changeAccount(t.ada.id, { active: false })).status).toBe(200);
    expect(
      await t.withToken(adaManager.token, '/api/cli/me', { method: 'GET' }),
    ).toEqual({ status: 401, body: RUN_LOGIN });
    expect((await t.request(TOKENS)).body).toEqual({
      status: 'ok',
      tokens: [],
    });
    expect(
      (
        (await t.request('/api/runners')).body as { runners: { id: number }[] }
      ).runners.map(({ id }) => id),
    ).not.toContain(runnerId);
    expect((await changeAccount(t.ada.id, { active: true })).status).toBe(200);
    expect((await t.request(TOKENS)).body).toEqual({
      status: 'ok',
      tokens: [],
    });
  });
});
