import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostProject, session } from '../db/schema.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import { factoryStatus } from './remove.ts';

let db: Database;
let close: () => Promise<void>;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
});

afterEach(async () => {
  await close();
});

describe('factory status', () => {
  it('says when no session is stored, then lists the projects of the stored ones', async () => {
    expect(await factoryStatus(db)).toEqual({
      hasSessions: false,
      pendingRemoteCount: 0,
      projects: [],
      bugTickets: [],
    });
    await db.insert(session).values([
      { id: 'a', project: '/gone/zeta' },
      { id: 'b', project: '/gone/alpha' },
      { id: 'c', project: '/gone/alpha' },
    ]);
    expect(await factoryStatus(db)).toEqual({
      hasSessions: true,
      pendingRemoteCount: 0,
      projects: [
        { project: '/gone/alpha', name: 'alpha' },
        { project: '/gone/zeta', name: 'zeta' },
      ],
      bugTickets: [],
    });
  });

  it('lists the collected projects that have a bug label', async () => {
    const syncedFrom = new Date('2026-03-01T10:00:00Z');
    await db.insert(gitHostProject).values([
      { remote: testRemote('/work/zeta'), bugLabel: 'bug', syncedFrom },
      { remote: testRemote('/work/alpha'), bugLabel: 'defect', syncedFrom },
      { remote: testRemote('/work/plain'), bugLabel: null, syncedFrom },
      { remote: testRemote('/work/failed'), bugLabel: 'bug', syncedFrom: null },
    ]);
    expect((await factoryStatus(db)).bugTickets).toEqual([
      '/work/alpha',
      '/work/zeta',
    ]);
  });
});
