import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { closingLine } from '../db/schema.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { APP, NOW, seedFrictions } from '../test/frictions.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { frictionOccurrences } from './occurrences.ts';
import { frictionStats } from './query.ts';
import { frictionReport } from './report.ts';

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedFrictions(db);
  await db.insert(closingLine).values({
    sourcePath: '/logs/app-2.jsonl',
    recordUuid: 'm-key',
    sessionId: 'app-2',
    at: new Date('2026-03-17T15:30:00Z'),
    position: 2,
    line: 'Work item: ENG-7 (reviewer)',
  });
});

afterAll(async () => {
  await close();
});

const QUERY = {
  period: '7d',
  timeZone: 'UTC',
  project: APP,
  now: NOW,
} as const;

describe('a friction thread whose work item is a key reference', () => {
  it('gives its occurrences the reference, with no number', async () => {
    const occurrences = await frictionOccurrences(
      db,
      { ...QUERY, row: { table: 'command', program: null } },
      DEFAULT_CONFIG,
    );
    expect(
      occurrences.map(({ sessionId, workItem, workItemReference }) => ({
        sessionId,
        workItem,
        workItemReference,
      })),
    ).toEqual([
      { sessionId: 'app-2', workItem: null, workItemReference: 'ENG-7' },
    ]);
  });

  it('gives its tool-error rows the reference, and keeps it out of the breakdown by issue', async () => {
    const result = await frictionStats(db, QUERY, DEFAULT_CONFIG);
    const git = result.repeated.find((row) => row.program === 'git');
    expect(git).toMatchObject({
      sessionId: 'app-2',
      workItem: null,
      workItemReference: 'ENG-7',
    });
    expect(result.issues.map((row) => [row.number, row.reference])).toEqual(
      result.issues.map((row) => [row.number, String(row.number)]),
    );
    expect(result.issues.map((row) => row.reference)).not.toContain('ENG-7');
  });

  it('writes the key in the report as it is, and a number with #', async () => {
    const text = await frictionReport(db, QUERY, DEFAULT_CONFIG);
    expect(text).toContain(' · reviewer · ENG-7 · ');
    expect(text).toMatch(/- Issues: [^\n]*ENG-7 \(\d+\)/);
    expect(text).toContain(' · builder · #21 · ');
    expect(text).not.toContain('#ENG-7');
  });
});
