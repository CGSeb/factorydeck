import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { versionDetailOf } from '../features/query.ts';
import { collect } from '../git-host/collect.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { storeAsLocalIngestion } from '../test/local-ingestion.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { sessionsFolder } from '../test/session-logs.ts';
import { demoCollection } from './linear-demo.ts';
import { giveDemoTokens } from './projects.ts';
import { EXAMPLE_APP, demoProjectRoot, writeDemoSessions } from './sessions.ts';

const NOW = new Date('2026-03-12T15:30:00Z');
const HOUR = 3_600_000;

let db: Database;
let close: () => Promise<void>;
let projects: string;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  const folder = await sessionsFolder();
  projects = await sessionsFolder();
  await writeDemoSessions(folder, NOW, projects);
  await storeAsLocalIngestion(db, folder, {
    codexFolder: await sessionsFolder(),
    wsl: false,
  });
  await giveDemoTokens(db, projects);
  await collect(db, demoCollection(NOW));
});

afterAll(async () => {
  await close();
});

function hoursAgo(hours: number): string {
  return new Date(NOW.getTime() - hours * HOUR).toISOString();
}

async function periodsOf(number: number) {
  const found = await versionDetailOf(
    db,
    {
      project: demoProjectRoot(projects, EXAMPLE_APP),
      reference: String(number),
    },
    { period: '7d', timeZone: 'UTC', now: NOW },
    { config: DEFAULT_CONFIG, state: { inactiveAfterMinutes: 30, now: NOW } },
  );
  if (found === undefined || found === 'invalid-version') {
    throw new Error(`No page for #${String(number)}`);
  }
  return found.stagePeriods;
}

describe('demo stage periods', () => {
  it('give a merged issue its trip from Ready to Merged', async () => {
    expect(await periodsOf(11)).toEqual([
      { group: 'backlog', from: hoursAgo(240), until: hoursAgo(238) },
      { group: 'ready', from: hoursAgo(238), until: hoursAgo(232) },
      { group: 'working', from: hoursAgo(232), until: hoursAgo(224) },
      { group: 'in-review', from: hoursAgo(224), until: hoursAgo(199) },
      { group: 'merged', from: hoursAgo(199), until: null },
    ]);
  });

  it('give an open issue a return from In review to Working', async () => {
    expect(await periodsOf(12)).toEqual([
      { group: 'backlog', from: hoursAgo(192), until: hoursAgo(180) },
      { group: 'ready', from: hoursAgo(180), until: hoursAgo(170) },
      { group: 'working', from: hoursAgo(170), until: hoursAgo(152) },
      { group: 'in-review', from: hoursAgo(152), until: hoursAgo(120) },
      { group: 'working', from: hoursAgo(120), until: hoursAgo(40) },
      { group: 'in-review', from: hoursAgo(40), until: null },
    ]);
  });
});
