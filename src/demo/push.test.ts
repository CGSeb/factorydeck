import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  account,
  apiCall,
  friction,
  ingestFile,
  session,
  skillLaunch,
  subAgent,
} from '../db/schema.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { sessionsFolder } from '../test/session-logs.ts';
import { createDemoManager } from './account.ts';
import { writeDemoCodexSessions } from './codex-sessions.ts';
import { DEMO_PROJECTS } from './projects.ts';
import { EXAMPLE_TICKETS } from './linear-demo.ts';
import { EXAMPLE_JIRA } from './jira-demo.ts';
import { DEMO_MACHINE, pushDemoSessions } from './push.ts';
import { EXAMPLE_APP, demoProjectRoot, writeDemoSessions } from './sessions.ts';

const NOW = new Date('2026-03-12T15:30:00Z');

let db: Database;
let close: () => Promise<void>;
let manager: number;
let sent: { sessions: number; apiCalls: number };

beforeAll(async () => {
  ({ db, close } = await createTestDatabase({ linkRoots: false }));
  const folders = {
    claude: await sessionsFolder(),
    codex: await sessionsFolder(),
    projects: await sessionsFolder(),
  };
  await writeDemoSessions(folders.claude, NOW, folders.projects);
  await writeDemoCodexSessions(
    folders.codex,
    NOW,
    demoProjectRoot(folders.projects, EXAMPLE_APP),
  );
  manager = await createDemoManager(db, NOW);
  sent = await pushDemoSessions(db, folders, manager);
});

afterAll(async () => {
  await close();
});

async function rowsOf(table: Parameters<typeof db.$count>[0]): Promise<number> {
  return db.$count(table);
}

describe('the demo sessions sent as factorydeck push sends them', () => {
  it('stores the figures the demo showed before', async () => {
    expect(sent).toEqual({ sessions: 58, apiCalls: 236 });
    expect({
      sessions: await rowsOf(session),
      subAgents: await rowsOf(subAgent),
      apiCalls: await rowsOf(apiCall),
      skillLaunches: await rowsOf(skillLaunch),
      frictions: await rowsOf(friction),
    }).toEqual({
      sessions: 58,
      subAgents: 82,
      apiCalls: 236,
      skillLaunches: 15,
      frictions: 25,
    });
  });

  it('sends them from demo-laptop, under the remote of their demo project', async () => {
    const senders = await db
      .select({
        email: account.email,
        machine: session.sentByMachine,
        project: session.project,
        sessions: count(),
      })
      .from(session)
      .innerJoin(account, eq(account.id, session.sentByAccountId))
      .groupBy(account.email, session.sentByMachine, session.project);
    expect(senders).toEqual([
      {
        email: 'demo@example.com',
        machine: DEMO_MACHINE,
        project: 'unassigned',
        sessions: 58,
      },
    ]);
    const remotes = await db
      .selectDistinct({ remote: session.remote })
      .from(session)
      .orderBy(session.remote);
    expect(remotes.map((row) => row.remote)).toEqual(
      DEMO_PROJECTS.filter(
        (row) => row.slug !== EXAMPLE_TICKETS && row.slug !== EXAMPLE_JIRA,
      )
        .map((row) => row.remote)
        .sort(),
    );
    expect(await rowsOf(ingestFile)).toBeGreaterThan(58);
  });

  it('leaves out the session outside every demo project', async () => {
    expect(
      await db.select().from(session).where(eq(session.id, 'demo-unassigned')),
    ).toEqual([]);
  });
});
