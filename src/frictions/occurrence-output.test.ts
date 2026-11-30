import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { storeAsLocalIngestion } from '../test/local-ingestion.ts';
import { select } from '../overview/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { createTestDatabase } from '../test/postgres.ts';
import {
  assistant,
  minute,
  sessionsFolder,
  userText,
  writeLog,
} from '../test/session-logs.ts';
import { NO_DETAILS, type OccurrenceRow } from './occurrence-types.ts';
import { frictionOccurrences, frictionOutput } from './occurrences.ts';
import { frictionReport } from './report.ts';

const HOME = '/home/dev';
const CWD = `${HOME}/work/demo`;

const CHAINED_OUTPUT = [
  'Exit code 1',
  'lint: 0 problems',
  'build: step 1',
  'build: step 2',
  '',
  'build: done',
  `test: failed in ${CWD}/a.test.ts`,
  'Error: expected 1 to be 2',
  '',
  `Shell cwd was reset to ${CWD}`,
].join('\n');

let db: Database;
let close: () => Promise<void>;

function call(
  uuid: string,
  at: number,
  { id, name, input }: { id: string; name: string; input: unknown },
) {
  return assistant(
    { uuid, at, cwd: CWD },
    {
      requestId: `req_${uuid}`,
      stopReason: 'tool_use',
      content: [{ type: 'tool_use', id, name, input }],
    },
  );
}

function failure(uuid: string, at: number, id: string, content: string) {
  return {
    ...userText({ uuid, at, cwd: CWD }, ''),
    message: {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: id, is_error: true, content },
      ],
    },
  };
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  const folder = await sessionsFolder();
  await writeLog(join(folder, 'project', 'session-y.jsonl'), [
    userText({ uuid: 'u0', at: 0, cwd: CWD }, 'Build it'),
    call('a1', 1, {
      id: 't1',
      name: 'Bash',
      input: { command: 'pnpm lint; pnpm build && pnpm test' },
    }),
    failure('r1', 2, 't1', CHAINED_OUTPUT),
    call('a2', 3, { id: 't2', name: 'Bash', input: { command: 'false' } }),
    failure('r2', 4, 't2', 'Exit code 1\n\n'),
    call('a3', 5, { id: 't3', name: 'Read', input: { file_path: 'a.ts' } }),
    failure(
      'r3',
      6,
      't3',
      '<tool_use_error>File does not exist.\nline 2\nline 3\nline 4</tool_use_error>',
    ),
    {
      type: 'system',
      subtype: 'stop_hook_summary',
      uuid: 's1',
      timestamp: minute(7),
      hookErrors: ['[make check]: checks fail'],
    },
    {
      type: 'system',
      subtype: 'compact_boundary',
      uuid: 'c1',
      timestamp: minute(8),
      compactMetadata: { trigger: 'auto', preTokens: 1000 },
    },
  ]);
  await storeAsLocalIngestion(db, folder, { home: HOME });
});

afterAll(async () => {
  await close();
});

async function occurrences(row: OccurrenceRow) {
  return frictionOccurrences(
    db,
    { period: 'all', timeZone: 'UTC', row },
    DEFAULT_CONFIG,
  );
}

async function frictionId(kind: string, uuid: string): Promise<number> {
  const [row] = await select(
    db,
    sql`select id from friction where kind = ${kind} and record_uuid = ${uuid}`,
  );
  return Number(row?.['id']);
}

describe('frictions of the local ingestion, their log still on this computer', () => {
  it('have occurrences without details, each with its exit code', async () => {
    const found = [
      ...(await occurrences({ table: 'tool', tool: 'Bash' })),
      ...(await occurrences({ table: 'tool', tool: 'Read' })),
      ...(await occurrences({ table: 'hook', command: 'make check' })),
    ];
    expect(
      found.map(({ details, texts, hasMore, exitCode }) => ({
        details,
        texts,
        hasMore,
        exitCode,
      })),
    ).toEqual(
      [1, 1, null, null].map((exitCode) => ({
        details: 'none',
        texts: null,
        hasMore: false,
        exitCode,
      })),
    );
  });

  it('are written in the report with the line, after the exit code', async () => {
    const [row] = await select(db, sql`select project from session`);
    const report = await frictionReport(
      db,
      {
        period: 'all',
        timeZone: 'UTC',
        project: String(row?.['project']),
        now: new Date('2026-01-06T00:00:00Z'),
      },
      DEFAULT_CONFIG,
    );
    expect(report).toContain(`\n\nExit code 1\n\n${NO_DETAILS}\n`);
    expect(report.split(NO_DETAILS)).toHaveLength(5);
    expect(report).not.toContain('build: done');
    expect(report).not.toContain('checks fail');
  });

  it('have no full output', async () => {
    expect(
      await frictionOutput(db, await frictionId('tool-error', 'r1')),
    ).toEqual({ gone: true });
    expect(
      await frictionOutput(db, await frictionId('stop-blocked', 's1')),
    ).toEqual({ gone: true });
  });

  it('answer no output for an unknown friction or a compaction', async () => {
    expect(await frictionOutput(db, 999_999)).toBeUndefined();
    expect(
      await frictionOutput(db, await frictionId('compaction', 'c1')),
    ).toBeUndefined();
  });
});
