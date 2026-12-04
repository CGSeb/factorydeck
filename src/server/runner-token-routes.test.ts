import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { runnerToken } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { TOKENS, runnerTokenTest } from '../test/runner-tokens.ts';

const t = runnerTokenTest();
const NAME_ERROR = { error: 'Name must be 1 to 60 characters', field: 'name' };

function create(body: unknown, cookie?: string | null) {
  return t.request(TOKENS, {
    method: 'POST',
    body,
    ...(cookie === undefined ? {} : { cookie }),
  });
}

describe('POST /api/runner-tokens', () => {
  it('creates a token shown once and stores only its hash', async () => {
    const created = await create({ name: '  CI fleet  ', extra: true });
    expect(created.status).toBe(201);
    const body = created.body as { id: number; name: string; token: string };
    expect(body).toEqual({
      id: expect.any(Number) as number,
      name: 'CI fleet',
      token: expect.stringMatching(/^fdr_[A-Za-z0-9_-]{43}$/) as string,
    });
    const [stored] = await t.h.db
      .select()
      .from(runnerToken)
      .where(eq(runnerToken.id, body.id));
    expect(stored).toEqual({
      id: body.id,
      name: 'CI fleet',
      hash: createHash('sha256').update(body.token).digest('hex'),
      createdBy: t.bob.id,
      createdAt: START,
      lastUsedAt: null,
      allProjects: true,
    });
    expect(JSON.stringify(stored)).not.toContain(body.token);
  });

  it.each([
    [{}],
    [{ name: 3 }],
    [{ name: '   ' }],
    [{ name: 'é'.repeat(61) }],
    [{ name: 'a\u0000b' }],
  ])('refuses the name of %j', async (body) => {
    expect(await create(body)).toEqual({ status: 400, body: NAME_ERROR });
  });

  it('counts the 60 characters in code points', async () => {
    expect((await create({ name: '😀'.repeat(60) })).status).toBe(201);
    expect((await create({ name: '😀'.repeat(61) })).status).toBe(400);
  });

  it('refuses a name already taken, without letter case', async () => {
    await create({ name: 'CI fleet' });
    expect(await create({ name: 'ci FLEET' })).toEqual({
      status: 409,
      body: { error: 'A token named ci FLEET already exists', field: 'name' },
    });
  });

  it('refuses the second of two creations of one name at once', async () => {
    const answers = await Promise.all([
      create({ name: 'Fleet' }),
      create({ name: 'fleet' }),
    ]);
    expect(answers.map(({ status }) => status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
  });

  it('answers the shared guards first, then managers only, then the name', async () => {
    expect(
      (
        await t.request(TOKENS, {
          method: 'POST',
          body: JSON.stringify({ name: 'x'.repeat(1024 * 1024 + 1) }),
        })
      ).status,
    ).toBe(413);
    expect(
      await t.request(TOKENS, {
        method: 'POST',
        body: 'name=x',
        headers: { 'content-type': 'text/plain' },
      }),
    ).toEqual({ status: 415, body: { error: 'JSON body expected' } });
    expect(await create({}, null)).toEqual({
      status: 401,
      body: { error: 'Not signed in' },
    });
    expect(await create({}, t.ada.cookie)).toEqual({
      status: 403,
      body: { error: 'Managers only' },
    });
  });

  it('answers 503 while the database does not answer', async () => {
    t.h.databaseUp = () => false;
    expect((await create({ name: 'Fleet' })).status).toBe(503);
  });
});

describe('GET /api/runner-tokens', () => {
  it('lists the tokens by name without letter case, then id, with their online runners', async () => {
    const beta = await t.createToken('beta');
    const alpha = await t.createToken('Alpha');
    await t.tokenRunner(beta.token, 'one');
    await t.tokenRunner(beta.token, 'two');
    t.cli.later(60_000);
    await t.tokenRunner(beta.token, 'three');
    t.cli.later(31_000);
    expect(await t.request(TOKENS)).toEqual({
      status: 200,
      body: {
        status: 'ok',
        tokens: [
          {
            id: alpha.id,
            name: 'Alpha',
            createdBy: { id: t.bob.id, name: 'Bob' },
            createdAt: START.toISOString(),
            lastUsedAt: null,
            runners: 0,
            projects: 'all',
          },
          {
            id: beta.id,
            name: 'beta',
            createdBy: { id: t.bob.id, name: 'Bob' },
            createdAt: START.toISOString(),
            lastUsedAt: new Date(START.getTime() + 60_000).toISOString(),
            runners: 1,
            projects: 'all',
          },
        ],
      },
    });
  });

  it('answers 403 to a dev and 503 while the database does not answer', async () => {
    expect(await t.request(TOKENS, { cookie: t.ada.cookie })).toEqual({
      status: 403,
      body: { error: 'Managers only' },
    });
    t.h.databaseUp = () => false;
    expect((await t.request(TOKENS)).status).toBe(503);
  });
});

describe('DELETE /api/runner-tokens/<id>', () => {
  it('deletes a token and its runners', async () => {
    const { id, token } = await t.createToken('Fleet');
    await t.tokenRunner(token, 'one');
    expect(
      await t.request(`${TOKENS}/${String(id)}`, { method: 'DELETE' }),
    ).toEqual({ status: 204, body: null });
    expect(await t.request(TOKENS)).toEqual({
      status: 200,
      body: { status: 'ok', tokens: [] },
    });
    expect((await t.request('/api/runners')).body).toMatchObject({
      runners: [],
    });
  });

  it.each(['999', 'abc', '1.5', '0'])('answers 404 for %s', async (id) => {
    expect(await t.request(`${TOKENS}/${id}`, { method: 'DELETE' })).toEqual({
      status: 404,
      body: { error: 'Runner token not found' },
    });
  });

  it('answers 403 to a dev and 503 while the database does not answer', async () => {
    const { id } = await t.createToken('Fleet');
    const path = `${TOKENS}/${String(id)}`;
    expect(
      await t.request(path, { method: 'DELETE', cookie: t.ada.cookie }),
    ).toEqual({ status: 403, body: { error: 'Managers only' } });
    t.h.databaseUp = () => false;
    expect((await t.request(path, { method: 'DELETE' })).status).toBe(503);
  });

  it('does not accept a runner token in place of the session cookie', async () => {
    const { token } = await t.createToken('Fleet');
    expect(
      await t.request(TOKENS, {
        cookie: null,
        headers: { authorization: `Bearer ${token}` },
      }),
    ).toEqual({ status: 401, body: { error: 'Not signed in' } });
  });
});
