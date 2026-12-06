import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { collect } from '../git-host/collect.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { sessionsFolder } from '../test/session-logs.ts';
import { storeAsLocalIngestion } from '../test/local-ingestion.ts';
import { fakeCollectionInProcess } from './fake-git-host-token.ts';
import { giveDemoTokens } from './projects.ts';
import { writeDemoSessions } from './sessions.ts';

const NOW = new Date('2026-03-12T15:30:00Z');

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
});

afterAll(async () => {
  await close();
});

describe('demo flow labels', () => {
  it('gives the collection of the demo no flow label to remove', async () => {
    const folder = await sessionsFolder();
    const projects = await sessionsFolder();
    await writeDemoSessions(folder, NOW, projects);
    await storeAsLocalIngestion(db, folder);
    await giveDemoTokens(db, projects);
    const fake = fakeCollectionInProcess();
    const writes: string[][] = [];

    const result = await collect(db, {
      ...fake,
      issueCli: (target) => {
        const cli = fake.issueCli(target);
        return (args, timeoutMs) => {
          writes.push(args);
          return cli(args, timeoutMs);
        };
      },
    });

    expect(result.failures).toEqual([]);
    expect(result.projects).toBeGreaterThan(0);
    expect(writes).toEqual([]);
    expect(result.flowLabelFailures).toEqual([]);
  });
});
