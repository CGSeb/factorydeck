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

  it('gives its tool-error rows the reference, and counts it in the breakdown by issue', async () => {
    const result = await frictionStats(db, QUERY, DEFAULT_CONFIG);
    const git = result.repeated.find((row) => row.program === 'git');
    expect(git).toMatchObject({
      sessionId: 'app-2',
      workItem: null,
      workItemReference: 'ENG-7',
    });
    const key = result.issues.find((row) => row.reference === 'ENG-7');
    expect(key).toMatchObject({
      project: APP,
      number: null,
      reference: 'ENG-7',
      issue: { status: 'not-collected' },
      stage: null,
    });
    expect(key?.frictions).toBeGreaterThan(0);
    expect(
      result.issues
        .filter((row) => row.number !== null)
        .map((row) => row.reference),
    ).toEqual(
      result.issues
        .filter((row) => row.number !== null)
        .map((row) => String(row.number)),
    );
  });

  it('filters the frictions of its issue by the key', async () => {
    const all = await frictionStats(db, QUERY, DEFAULT_CONFIG);
    const result = await frictionStats(
      db,
      { ...QUERY, filter: { issue: 'ENG-7' } },
      DEFAULT_CONFIG,
    );
    expect(result.subject).toEqual({
      kind: 'issue',
      project: APP,
      number: null,
      reference: 'ENG-7',
      issue: { status: 'not-collected' },
    });
    expect(result.frictions).toBe(
      all.issues.find((row) => row.reference === 'ENG-7')?.frictions,
    );
  });

  it('writes the key in the report as it is, and a number with #', async () => {
    const text = await frictionReport(db, QUERY, DEFAULT_CONFIG);
    expect(text).toContain(' · reviewer · ENG-7 · ');
    expect(text).toMatch(/- Issues: [^\n]*ENG-7 \(\d+\)/);
    expect(text).toContain(' · builder · #21 · ');
    expect(text).not.toContain('#ENG-7');
  });

  it('names the key in the filter line of a report filtered by it', async () => {
    const lines = (
      await frictionReport(
        db,
        { ...QUERY, filter: { issue: 'ENG-7' } },
        DEFAULT_CONFIG,
      )
    ).split('\n');
    expect(lines[4]).toBe('Issue: ENG-7');
  });
});
