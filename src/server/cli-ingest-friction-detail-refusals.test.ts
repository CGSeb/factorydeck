import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  MAX_DETAIL_HEAD_LENGTH,
  MAX_DETAIL_TEXT_LENGTH,
} from '../cli-ingest/batch.ts';
import { friction, frictionDetail, session } from '../db/schema.ts';
import { addProject, minutes } from '../test/cli-batch.ts';
import {
  type FrictionInput,
  batch,
  failedCommand,
} from '../test/cli-frictions.ts';
import { useIngestApp } from '../test/cli-ingest-app.ts';
import {
  SECRET,
  capturePrinted,
  shellError,
  stopBlock,
  storedDetails,
} from '../test/friction-details.ts';

const app = useIngestApp({ fresh: true });
const { send } = app;
const printed = capturePrinted();

describe('POST /api/cli/ingest refusing friction details', () => {
  const over = SECRET + 'o'.repeat(MAX_DETAIL_TEXT_LENGTH);
  const longHead = SECRET + 'h'.repeat(MAX_DETAIL_HEAD_LENGTH);
  const withNul = `${SECRET}\u0000rest`;
  const toolDetails = {
    shell: true,
    input: 'pnpm test',
    output: '',
    outputHead: null,
  };

  it.each<[string, FrictionInput, string]>([
    [
      'details on a compaction',
      {
        kind: 'compaction',
        recordId: 'offset:1',
        position: 0,
        at: minutes(6),
        details: { message: SECRET, messageHead: SECRET },
      } as unknown as FrictionInput,
      'threads.0.frictions.0.details',
    ],
    [
      'an output over its limit',
      { ...failedCommand(), details: { ...toolDetails, output: over } },
      'threads.0.frictions.0.details.output',
    ],
    [
      'an input over its limit',
      { ...failedCommand(), details: { ...toolDetails, input: longHead } },
      'threads.0.frictions.0.details.input',
    ],
    [
      'an output head over its limit',
      { ...failedCommand(), details: { ...toolDetails, outputHead: longHead } },
      'threads.0.frictions.0.details.outputHead',
    ],
    [
      'a message over its limit',
      { ...stopBlock(), details: { message: over, messageHead: SECRET } },
      'threads.0.frictions.0.details.message',
    ],
    [
      'a message head over its limit',
      { ...stopBlock(), details: { message: SECRET, messageHead: longHead } },
      'threads.0.frictions.0.details.messageHead',
    ],
    [
      'an input holding NUL',
      { ...failedCommand(), details: { ...toolDetails, input: withNul } },
      'threads.0.frictions.0.details.input',
    ],
    [
      'a message holding NUL',
      { ...stopBlock(), details: { message: withNul, messageHead: SECRET } },
      'threads.0.frictions.0.details.message',
    ],
    [
      'a missing field',
      {
        ...failedCommand(),
        details: { shell: true, input: SECRET, output: SECRET },
      } as unknown as FrictionInput,
      'threads.0.frictions.0.details.outputHead',
    ],
    [
      'a field of the wrong type',
      {
        ...failedCommand(),
        details: { ...toolDetails, input: SECRET, shell: 'yes' },
      } as unknown as FrictionInput,
      'threads.0.frictions.0.details.shell',
    ],
    [
      'stop block details on a tool error',
      {
        ...failedCommand(),
        details: { message: SECRET, messageHead: SECRET },
      } as unknown as FrictionInput,
      'threads.0.frictions.0.details.shell',
    ],
  ])('refuses %s at its path without quoting it', async (_name, item, path) => {
    await addProject(app.h().db);
    const response = await send(batch([shellError('rec-0'), item]));
    const shifted = path.replace('frictions.0', 'frictions.1');
    expect(response).toMatchObject({ status: 400, body: { path: shifted } });
    expect(JSON.stringify(response.body)).not.toContain(SECRET);
    expect(printed().join('\n')).not.toContain(SECRET);
    expect(await app.h().db.select().from(frictionDetail)).toEqual([]);
    expect(await app.h().db.select().from(friction)).toEqual([]);
  });

  it('ignores an unknown field inside the details', async () => {
    await addProject(app.h().db);
    const response = await send(
      batch([
        {
          ...failedCommand(),
          details: { ...toolDetails, extra: SECRET },
        } as unknown as FrictionInput,
      ]),
    );
    expect(response).toMatchObject({ status: 200 });
    expect(JSON.stringify(await storedDetails(app.h().db))).not.toContain(
      SECRET,
    );
  });

  it('answers 500 with one fixed line when the details cannot be stored', async () => {
    await addProject(app.h().db);
    const { db } = app.h();
    await db.execute(
      sql.raw(`create function refuse_detail() returns trigger language plpgsql as $$
        begin raise exception 'refused %', new.output using errcode = 'P0001'; end $$`),
    );
    await db.execute(
      sql.raw(
        'create trigger refuse_detail before insert on friction_detail for each row execute function refuse_detail()',
      ),
    );
    const response = await send(
      batch([shellError('rec-1', SECRET), stopBlock(SECRET)]),
    );
    expect(response).toEqual({
      status: 500,
      body: { error: 'Could not store the batch' },
    });
    expect(printed()).toEqual(['Could not store a CLI batch (P0001)']);
    expect(await db.select().from(friction)).toEqual([]);
    expect(await db.select().from(session)).toEqual([]);
  });
});
