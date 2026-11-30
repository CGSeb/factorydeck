import { appendFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  frictionOccurrences,
  frictionOutput,
} from '../../src/frictions/occurrences.ts';
import { frictionStats } from '../../src/frictions/query.ts';
import { buildReport } from '../../src/frictions/report.ts';
import { DEFAULT_CONFIG } from '../../src/roles/config.ts';
import { addProject } from '../../src/test/cli-batch.ts';
import { storedFrictions } from '../../src/test/cli-frictions.ts';
import { useIngestApp } from '../../src/test/cli-ingest-app.ts';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import { makeProject, saveToken, writeSession } from './test/push-fixtures.ts';

const DASHBOARD = 'http://localhost:4999';
const MESSAGE = 'Checks fail on this branch';
const QUERY = {
  period: 'all',
  timeZone: 'UTC',
  project: 'shop',
  now: new Date('2026-03-12T10:00:00.000Z'),
} as const;

const app = useIngestApp();
let context: FakeContext;

beforeEach(async () => {
  context = await fakeContext();
  context.fetch = async (input, init) => app.h().app().request(input, init);
  await saveToken(context, { [DASHBOARD]: app.token() });
});

afterEach(async () => {
  await removeContext(context);
});

describe('factorydeck push of a stop block whose hook entry names no command', () => {
  it('stores it with an empty command, shown by the Stop blocked table and the report', async () => {
    await addProject(app.h().db);
    const shop = await makeProject(context, 'shop', { dashboard: DASHBOARD });
    const log = await writeSession(context, 's-1', shop.root, ['r1']);
    await appendFile(
      log,
      `${JSON.stringify({
        type: 'system',
        subtype: 'stop_hook_summary',
        uuid: 'stop-1',
        timestamp: '2026-03-01T09:30:00.000Z',
        cwd: shop.root,
        hookErrors: [MESSAGE],
      })}\n`,
    );
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({
      code: 0,
      stdout: [`${DASHBOARD}: 1 sessions, 1 API calls, 1 frictions sent.`],
      stderr: [],
    });
    const { db } = app.h();
    expect(await storedFrictions(db)).toEqual([
      expect.objectContaining({
        recordUuid: 'stop-1',
        kind: 'stop-blocked',
        hookCommand: '',
      }),
    ]);
    const stats = await frictionStats(db, QUERY, DEFAULT_CONFIG);
    expect(stats.hooks).toEqual([
      expect.objectContaining({ command: '', blocks: 1, sessions: 1 }),
    ]);
    const [occurrence, ...others] = await frictionOccurrences(
      db,
      { ...QUERY, row: { table: 'hook', command: '' } },
      DEFAULT_CONFIG,
    );
    expect(others).toEqual([]);
    expect(occurrence).toMatchObject({
      sessionId: 's-1',
      details: 'stored',
      texts: { kind: 'stop-blocked', message: MESSAGE },
    });
    expect(await frictionOutput(db, occurrence?.id ?? 0)).toEqual({
      gone: false,
      text: MESSAGE,
    });
    const { markdown } = await buildReport(db, QUERY, DEFAULT_CONFIG, {
      reports: [],
    });
    expect(markdown).toMatch(
      /\| 1 \| New \| Stop blocked \| — \| — \| — \| — \| 1 \| 1 \|/,
    );
    expect(markdown).toContain('## 1. Stop blocked\n');
    expect(markdown).toContain('Key: `stop-blocked/`');
    expect(markdown).toContain(MESSAGE);
  });
});
