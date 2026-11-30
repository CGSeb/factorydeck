import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  type BatchInput,
  PARSER_VERSION,
  checkBatch,
  fileKeyOf,
} from '../cli-ingest/batch-schema.ts';
import { storeBatch } from '../cli-ingest/store-batch.ts';
import { account } from '../db/schema.ts';
import { signedIn } from '../test/auth-app.ts';
import {
  type ThreadInput,
  ingestRequest,
  mainThread,
  subAgentThread,
} from '../test/cli-batch.ts';
import { cliClient } from '../test/cli-client.ts';
import { useIngestApp } from '../test/cli-ingest-app.ts';

const app = useIngestApp();
const { send, stored } = app;
const SUB = fileKeyOf('claude-code', 's-1', 'a1');
const TOO_OLD = 'Parser too old, update the CLI';

async function sendAt(parserVersion: number, ...threads: ThreadInput[]) {
  const checked = checkBatch({ parserVersion, threads });
  if (checked.status !== 'ok') throw new Error(JSON.stringify(checked));
  const { db } = app.h();
  const [ada] = await db
    .select({ id: account.id })
    .from(account)
    .where(eq(account.email, 'ada@example.test'));
  return storeBatch(db, checked.batch, {
    accountId: ada?.id ?? 0,
    machine: 'laptop',
  });
}

function from(thread: ThreadInput, start: number, readTo: number) {
  return { ...thread, from: start, readTo };
}

describe('GET /api/cli/version', () => {
  it('answers the latest parser version the server knows, for any role', async () => {
    const client = cliClient(app.h);
    await app.h().addAccount('max@example.test', { role: 'manager' });
    const manager = await client.connect(
      await signedIn(app.h().app(), 'max@example.test'),
      'desktop',
    );
    for (const token of [app.token(), manager]) {
      const response = await app
        .h()
        .app()
        .request('/api/cli/version', {
          headers: { authorization: `Bearer ${token}` },
        });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ parserVersion: PARSER_VERSION });
    }
  });

  it('answers 401 without a CLI token', async () => {
    const response = await app.h().app().request('/api/cli/version');
    expect(response.status).toBe(401);
  });

  it('answers 404 to another method', async () => {
    for (const method of ['POST', 'PUT', 'DELETE']) {
      const response = await app
        .h()
        .app()
        .request('/api/cli/version', {
          method,
          headers: { authorization: `Bearer ${app.token()}` },
        });
      expect(response.status).toBe(404);
    }
  });
});

describe('POST /api/cli/ingest refuses a parser', () => {
  it('too old for a stored key, naming the first such thread, and stores nothing', async () => {
    await sendAt(2, mainThread('s-1'), subAgentThread('s-1', 'a1'));
    const before = await stored();
    const batch: BatchInput = {
      parserVersion: 1,
      threads: [
        mainThread('s-2'),
        subAgentThread('s-1', 'a1'),
        from(mainThread('s-1'), 1, 2),
      ],
    };
    expect(await send(batch)).toEqual({
      status: 409,
      body: { error: TOO_OLD, fileKey: SUB, parserVersion: 2 },
    });
    expect(await stored()).toEqual(before);
  });

  it('too old before an offset mismatch', async () => {
    await sendAt(2, mainThread('s-1'));
    expect(
      await send({
        parserVersion: 1,
        threads: [from(mainThread('s-1'), 1, 2)],
      }),
    ).toMatchObject({ status: 409, body: { error: TOO_OLD } });
  });

  it("above the server's, before any schema problem", async () => {
    const above = PARSER_VERSION + 1;
    for (const threads of [[mainThread('s-1')], [{ fileKey: 'bad' }], 'x']) {
      expect(await send({ parserVersion: above, threads })).toEqual({
        status: 409,
        body: { error: 'Update the server', parserVersion: PARSER_VERSION },
      });
    }
    expect(
      await send({ parserVersion: 2_147_483_648, threads: [] }),
    ).toMatchObject({ status: 409, body: { error: 'Update the server' } });
    expect((await stored()).sessions).toEqual([]);
  });

  it("above the server's only once it reads as a positive whole number", async () => {
    for (const parserVersion of [PARSER_VERSION + 0.5, '2', 0, -3]) {
      expect(
        (await send({ parserVersion, threads: [mainThread('s-1')] })).status,
      ).toBe(400);
    }
  });

  it("above the server's after the media type check", async () => {
    const response = await app
      .h()
      .app()
      .request(
        '/api/cli/ingest',
        ingestRequest(
          JSON.stringify({ parserVersion: PARSER_VERSION + 1, pad: 'x' }),
          app.token(),
          { headers: { 'content-type': 'text/plain' } },
        ),
      );
    expect(response.status).toBe(415);
  });
});
