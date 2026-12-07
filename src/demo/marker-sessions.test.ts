import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { sessionDetail } from '../sessions/query.ts';
import { storeAsLocalIngestion } from '../test/local-ingestion.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { sessionsFolder } from '../test/session-logs.ts';
import { writeDemoSessions } from './sessions.ts';

const NOW = new Date('2026-03-12T15:30:00Z');
const state = { inactiveAfterMinutes: 30, now: NOW };

let db: Database;
let close: () => Promise<void>;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  const folder = await sessionsFolder();
  await writeDemoSessions(folder, NOW, await sessionsFolder());
  await storeAsLocalIngestion(db, folder, { wsl: false });
});

afterEach(async () => {
  await close();
});

describe('demo marker sessions', () => {
  it('give the tracker session its key reference, with no number', async () => {
    const tracker = await sessionDetail(
      db,
      'demo-app-tracker',
      state,
      DEFAULT_CONFIG,
    );
    expect(tracker).toMatchObject({
      workItem: null,
      workItemReference: 'ENG-7',
      issue: { status: 'not-collected' },
    });
  });
});
