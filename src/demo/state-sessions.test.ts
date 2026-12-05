import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { listSessions } from '../sessions/query.ts';
import { SESSION_PAGE_SIZE } from '../sessions/types.ts';
import { storeAsLocalIngestion } from '../test/local-ingestion.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { sessionsFolder } from '../test/session-logs.ts';
import { writeDemoSessions } from './sessions.ts';

const NOW = new Date('2026-03-12T15:30:00Z');

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  const folder = await sessionsFolder();
  await writeDemoSessions(folder, NOW, await sessionsFolder());
  await storeAsLocalIngestion(db, folder, {
    codexFolder: await sessionsFolder(),
    wsl: false,
  });
});

afterAll(async () => {
  await close();
});

describe('demo sessions on the sessions page', () => {
  it('cover each state, with more inactive sessions than one page', async () => {
    const list = await listSessions(
      db,
      { period: 'all', timeZone: 'UTC', limit: SESSION_PAGE_SIZE },
      { inactiveAfterMinutes: 30, now: NOW },
    );
    expect(list.counts.working).toBeGreaterThan(0);
    expect(list.counts.waiting).toBeGreaterThan(0);
    expect(list.counts.inactive).toBeGreaterThan(SESSION_PAGE_SIZE);
    expect(
      list.sessions.filter((row) => row.state === 'inactive'),
    ).toHaveLength(SESSION_PAGE_SIZE);
  });
});
