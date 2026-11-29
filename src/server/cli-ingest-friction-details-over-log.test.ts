import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { frictionDetail } from '../db/schema.ts';
import { locationOf } from '../frictions/log-files.ts';
import type { OccurrenceRow } from '../frictions/occurrence-types.ts';
import {
  frictionOccurrences,
  frictionOutput,
  loadTexts,
} from '../frictions/occurrences.ts';
import { ingest } from '../ingest/ingest.ts';
import { select } from '../overview/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { useIngestApp } from '../test/cli-ingest-app.ts';
import {
  EVERY_PROJECT_HAS_FACTORY,
  assistant,
  sessionsFolder,
  userText,
  writeLog,
} from '../test/session-logs.ts';

const app = useIngestApp();

const PNPM: OccurrenceRow = { table: 'command', program: 'pnpm' };

describe('stored details over a local log', () => {
  const HOME = '/home/dev';
  const CWD = `${HOME}/work/shop`;

  it('answers the stored details, without reading the log', async () => {
    const { db } = app.h();
    const folder = await sessionsFolder();
    const path = join(folder, 'project', 'session-z.jsonl');
    await writeLog(path, [
      userText({ uuid: 'u0', at: 0, cwd: CWD }, 'Build it'),
      assistant(
        { uuid: 'a1', at: 1, cwd: CWD },
        {
          requestId: 'req_1',
          stopReason: 'tool_use',
          content: [
            {
              type: 'tool_use',
              id: 't1',
              name: 'Bash',
              input: { command: 'pnpm lint' },
            },
          ],
        },
      ),
      {
        ...userText({ uuid: 'r1', at: 2, cwd: CWD }, ''),
        message: {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: 't1',
              is_error: true,
              content: 'Exit code 1\nfrom the log',
            },
          ],
        },
      },
      {
        ...userText({ uuid: 'r2', at: 3, cwd: CWD }, ''),
        message: { role: 'user', content: 'Go on' },
      },
    ]);
    await ingest(db, folder, { ...EVERY_PROJECT_HAS_FACTORY, home: HOME });
    expect(await db.select().from(frictionDetail)).toEqual([]);
    const [source] = await select(
      db,
      sql`select id, kind, agent, source_path, record_uuid, position
        from friction where record_uuid = 'r1'`,
    );
    if (source === undefined) throw new Error('No friction ingested');
    const query = { period: 'all', timeZone: 'UTC' } as const;
    const local = await frictionOccurrences(
      db,
      { ...query, row: PNPM },
      DEFAULT_CONFIG,
      HOME,
    );
    expect(local.map((item) => [item.details, item.texts])).toEqual([
      [
        'local',
        {
          kind: 'tool-error',
          input: 'pnpm lint',
          error: 'from the log',
          shell: true,
        },
      ],
    ]);
    await db.insert(frictionDetail).values({
      frictionId: Number(source['id']),
      shell: true,
      input: 'pnpm lint --fix',
      output: 'from the server',
      outputHead: null,
    });
    const [stored] = await frictionOccurrences(
      db,
      { ...query, row: PNPM },
      DEFAULT_CONFIG,
      HOME,
    );
    expect(stored).toMatchObject({
      details: 'stored',
      texts: { input: 'pnpm lint --fix', error: 'from the server' },
    });
    expect(await frictionOutput(db, Number(source['id']), HOME)).toEqual({
      gone: false,
      text: 'from the server',
    });
    const location = locationOf(source, 'r1');
    const texts = await loadTexts(db, [location], HOME);
    expect(texts.stored.has('r1')).toBe(true);
    expect(texts.found.has('r1')).toBe(false);
  });
});
