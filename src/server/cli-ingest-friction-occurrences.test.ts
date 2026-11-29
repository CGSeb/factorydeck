import { describe, expect, it } from 'vitest';
import {
  frictionOccurrences,
  frictionOutput,
} from '../frictions/occurrences.ts';
import type { OccurrenceRow } from '../frictions/occurrence-types.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { addProject, minutes } from '../test/cli-batch.ts';
import { batch, failedCommand } from '../test/cli-frictions.ts';
import { useIngestApp } from '../test/cli-ingest-app.ts';
import {
  SECRET,
  capturePrinted,
  readError,
  shellError,
  stopBlock,
} from '../test/friction-details.ts';

const app = useIngestApp();
const printed = capturePrinted();
const { send } = app;

const QUERY = {
  period: 'all',
  timeZone: 'UTC',
  project: 'shop',
  now: new Date(minutes(60)),
} as const;

const PNPM: OccurrenceRow = { table: 'command', program: 'pnpm' };
const READ: OccurrenceRow = { table: 'tool', tool: 'Read' };
const HOOK: OccurrenceRow = {
  table: 'hook',
  command: '~/.claude/hooks/check.sh',
};

function occurrences(row: OccurrenceRow, home = '/nowhere') {
  return frictionOccurrences(
    app.h().db,
    { ...QUERY, row },
    DEFAULT_CONFIG,
    home,
  );
}

async function first(row: OccurrenceRow, home?: string) {
  const [occurrence] = await occurrences(row, home);
  if (occurrence === undefined) throw new Error('No occurrence');
  return occurrence;
}

function output(id: number, home = '/nowhere') {
  return frictionOutput(app.h().db, id, home);
}

function lines(count: number, prefix = 'line'): string {
  return Array.from(
    { length: count },
    (_, index) => `${prefix} ${String(index + 1)}`,
  ).join('\n');
}

describe('occurrences of a friction with stored details', () => {
  it('shows the command, exit code and output tail of a shell error', async () => {
    await addProject(app.h().db);
    await send(batch([shellError('rec-1', `${lines(3)}\n\nfailed`)]));
    const occurrence = await first(PNPM);
    expect(occurrence).toMatchObject({
      details: 'stored',
      exitCode: 2,
      hasMore: false,
      texts: {
        kind: 'tool-error',
        input: 'pnpm test',
        error: `${lines(3)}\nfailed`,
        shell: true,
      },
    });
  });

  it('shows an empty shell output as no error text', async () => {
    await addProject(app.h().db);
    await send(batch([shellError('rec-1', '')]));
    expect(await first(PNPM)).toMatchObject({
      details: 'stored',
      hasMore: false,
      texts: { kind: 'tool-error', input: 'pnpm test', error: '', shell: true },
    });
  });

  it('opens the stored output as is when it holds more than 5 lines', async () => {
    await addProject(app.h().db);
    const stored = `${lines(450)}\n`;
    await send(batch([shellError('rec-1', stored)]));
    const occurrence = await first(PNPM);
    expect(occurrence).toMatchObject({
      details: 'stored',
      hasMore: true,
      texts: { error: lines(450).split('\n').slice(-5).join('\n') },
    });
    expect(await output(occurrence.id)).toEqual({ gone: false, text: stored });
  });

  it('keeps an earlier lines line of a stored output in the excerpt and the full output', async () => {
    await addProject(app.h().db);
    const stored = `… 398 earlier lines not shown.\n${lines(2)}`;
    await send(batch([shellError('rec-1', stored)]));
    const occurrence = await first(PNPM);
    expect(occurrence).toMatchObject({
      hasMore: false,
      texts: { error: stored },
    });
    expect(await output(occurrence.id)).toEqual({ gone: false, text: stored });
  });

  it('shows the input and the head of another tool error', async () => {
    await addProject(app.h().db);
    const input = JSON.stringify({ file_path: `/tmp/${'a'.repeat(400)}.ts` });
    const full = `File does not exist.\n${lines(4)}`;
    await send(
      batch([
        {
          ...readError(),
          details: {
            shell: false,
            input,
            output: full,
            outputHead: `File does not exist.\n${lines(2)}`,
          },
        },
      ]),
    );
    const occurrence = await first(READ);
    expect(occurrence).toMatchObject({
      details: 'stored',
      exitCode: null,
      hasMore: true,
      texts: {
        kind: 'tool-error',
        input: `${input.slice(0, 300)}…`,
        error: `File does not exist.\n${lines(2)}`,
        shell: false,
      },
    });
    expect(await output(occurrence.id)).toEqual({ gone: false, text: full });
  });

  it('takes the head of the output of another tool error without a stored head', async () => {
    await addProject(app.h().db);
    await send(
      batch([
        {
          ...readError(),
          details: {
            shell: false,
            input: '{"file_path":"a.ts"}',
            output: lines(3),
            outputHead: null,
          },
        },
      ]),
    );
    expect(await first(READ)).toMatchObject({
      hasMore: false,
      texts: { error: lines(3), shell: false },
    });
  });

  it('shows the head of a stop block message', async () => {
    await addProject(app.h().db);
    const message = `Run pnpm check first.\n${lines(4)}`;
    await send(
      batch([
        {
          ...stopBlock(),
          details: {
            message,
            messageHead: `Run pnpm check first.\n${lines(2)}`,
          },
        },
      ]),
    );
    const occurrence = await first(HOOK);
    expect(occurrence).toMatchObject({
      details: 'stored',
      hasMore: true,
      texts: {
        kind: 'stop-blocked',
        message: `Run pnpm check first.\n${lines(2)}`,
      },
    });
    expect(await output(occurrence.id)).toEqual({ gone: false, text: message });
  });

  it('shows stored details and the CLI line side by side', async () => {
    await addProject(app.h().db);
    await send(
      batch([
        shellError('rec-1', 'stored'),
        { ...failedCommand('rec-4', 1), at: minutes(2) },
      ]),
    );
    const found = await occurrences(PNPM);
    expect(
      found.map((occurrence) => [occurrence.details, occurrence.texts]),
    ).toEqual([
      [
        'stored',
        {
          kind: 'tool-error',
          input: 'pnpm test',
          error: 'stored',
          shell: true,
        },
      ],
      ['remote', null],
    ]);
    const remote = found[1]?.id ?? 0;
    expect(await output(remote)).toEqual({ gone: true, remote: true });
  });

  it('writes no stored text to the server output', async () => {
    await addProject(app.h().db);
    await send(batch([shellError('rec-1', `${SECRET}\n${lines(9)}`)]));
    const occurrence = await first(PNPM);
    await output(occurrence.id);
    expect(printed().join('\n')).not.toContain(SECRET);
  });
});
