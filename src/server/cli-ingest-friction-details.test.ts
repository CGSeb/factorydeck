import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  MAX_DETAIL_HEAD_LENGTH,
  MAX_DETAIL_TEXT_LENGTH,
} from '../cli-ingest/batch.ts';
import { MAX_BATCH_BYTES } from '../cli-ingest/batch-schema.ts';
import { friction, frictionDetail, session, subAgent } from '../db/schema.ts';
import { addProject, minutes } from '../test/cli-batch.ts';
import { batch, failedCommand } from '../test/cli-frictions.ts';
import { useIngestApp } from '../test/cli-ingest-app.ts';
import {
  continued,
  readError,
  shellError,
  stopBlock,
  storedDetails,
} from '../test/friction-details.ts';

const app = useIngestApp();
const { send } = app;

describe('POST /api/cli/ingest with friction details', () => {
  it('stores the details of a shell error, a non-shell error and a stop block', async () => {
    await addProject(app.h().db);
    expect(
      await send(batch([shellError(), stopBlock(), readError()])),
    ).toMatchObject({ status: 200 });
    expect(await storedDetails(app.h().db)).toEqual([
      {
        recordUuid: 'rec-1',
        kind: 'tool-error',
        shell: true,
        input: 'pnpm test',
        output: 'exit 2',
        outputHead: null,
      },
      {
        recordUuid: 'rec-2',
        kind: 'stop-blocked',
        shell: null,
        input: null,
        output: 'Run pnpm check first.',
        outputHead: 'Run pnpm check first.',
      },
      {
        recordUuid: 'rec-3',
        kind: 'tool-error',
        shell: false,
        input: '{"file_path":"/tmp/a.ts"}',
        output: 'File does not exist.',
        outputHead: 'File does not exist.',
      },
    ]);
  });

  it('stores a friction without details, or with null details, with no details', async () => {
    await addProject(app.h().db);
    const response = await send(
      batch([
        failedCommand('rec-1'),
        { ...failedCommand('rec-4'), details: null },
        { ...stopBlock(), details: null },
        {
          kind: 'compaction',
          recordId: 'offset:1',
          position: 0,
          at: minutes(6),
          details: null,
        },
      ]),
    );
    expect(response).toMatchObject({ status: 200 });
    expect(
      (await app.h().db.select().from(friction)).filter(
        (row) => row.subAgentId === null,
      ),
    ).toHaveLength(4);
    expect(await storedDetails(app.h().db)).toEqual([]);
  });

  it('stores an empty text and texts at their limits as sent', async () => {
    await addProject(app.h().db);
    const head = 'h'.repeat(MAX_DETAIL_HEAD_LENGTH - 1) + '…';
    const output = 'o'.repeat(MAX_DETAIL_TEXT_LENGTH);
    const response = await send(
      batch([
        {
          ...failedCommand(),
          details: { shell: false, input: head, output, outputHead: head },
        },
        { ...stopBlock(), details: { message: '', messageHead: '' } },
      ]),
    );
    expect(response).toMatchObject({ status: 200 });
    expect(
      (await storedDetails(app.h().db)).map((row) => [row.input, row.output]),
    ).toEqual([
      [head, output],
      [null, ''],
    ]);
  });

  it('keeps the details of the first friction stored when it is sent again', async () => {
    await addProject(app.h().db);
    await send(batch([shellError('rec-1', 'first')]));
    expect(
      await send(
        continued([
          shellError('rec-1', 'second'),
          { ...failedCommand('rec-4'), details: null },
        ]),
      ),
    ).toMatchObject({ status: 200 });
    expect(
      (await storedDetails(app.h().db)).map((row) => [
        row.recordUuid,
        row.output,
      ]),
    ).toEqual([['rec-1', 'first']]);
  });

  it('keeps the details of the first friction of a batch that holds it twice', async () => {
    await addProject(app.h().db);
    await send(
      batch([
        shellError('rec-1', 'first'),
        shellError('rec-1', 'second'),
        failedCommand('rec-4'),
        shellError('rec-4', 'ignored'),
      ]),
    );
    expect(
      (await storedDetails(app.h().db)).map((row) => [
        row.recordUuid,
        row.output,
      ]),
    ).toEqual([['rec-1', 'first']]);
  });

  it('stores one row per friction when the same batch is sent twice', async () => {
    await addProject(app.h().db);
    const sent = batch([shellError(), stopBlock(), readError()]);
    await send(sent);
    await send(sent);
    expect(await storedDetails(app.h().db)).toHaveLength(3);
    expect(await app.h().db.select().from(frictionDetail)).toHaveLength(3);
  });

  it('replaces the details of a thread resent from 0', async () => {
    await addProject(app.h().db);
    await send(batch([shellError('rec-1', 'old'), stopBlock()]));
    await send(batch([shellError('rec-1', 'new')]));
    expect(
      (await storedDetails(app.h().db)).map((row) => [
        row.recordUuid,
        row.output,
      ]),
    ).toEqual([['rec-1', 'new']]);
    expect(await app.h().db.select().from(frictionDetail)).toHaveLength(1);
  });

  it('deletes the details with their session or sub-agent', async () => {
    await addProject(app.h().db);
    const sent = batch([shellError()]);
    const [main, sub] = sent.threads;
    if (main === undefined || sub === undefined) throw new Error('No thread');
    await send({
      ...sent,
      threads: [
        main,
        {
          ...sub,
          frictions: [{ ...shellError('sub-1'), at: minutes(7) }],
        },
      ],
    });
    expect(await storedDetails(app.h().db)).toHaveLength(2);
    await app.h().db.delete(subAgent).where(eq(subAgent.id, 'a1'));
    expect(
      (await storedDetails(app.h().db)).map((row) => row.recordUuid),
    ).toEqual(['rec-1']);
    await app.h().db.delete(session).where(eq(session.id, 's-1'));
    expect(await app.h().db.select().from(frictionDetail)).toEqual([]);
  });

  it('counts the details toward the body limit, not the record limit', async () => {
    await addProject(app.h().db);
    const count = Math.ceil(MAX_BATCH_BYTES / MAX_DETAIL_TEXT_LENGTH) + 1;
    const frictions = Array.from({ length: count }, (_, index) =>
      shellError(`rec-${index}`, 'o'.repeat(MAX_DETAIL_TEXT_LENGTH)),
    );
    expect(await send(batch(frictions))).toEqual({
      status: 413,
      body: { error: 'Batch too large', limit: 'body' },
    });
  });
});
