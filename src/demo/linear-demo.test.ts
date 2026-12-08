import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { answerSource } from '../features/answers.ts';
import { listFeatures } from '../features/query.ts';
import { collect } from '../git-host/collect.ts';
import { issueIgnoredLabels } from '../git-host/issue-ignored-labels.ts';
import { issueDetail } from '../git-host/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { sessionsFolder } from '../test/session-logs.ts';
import { secretKey } from '../team/token-cipher.ts';
import { FAKE_SECRET_KEY } from './fake-git-host-token.ts';
import { fakeLinear } from './fake-linear.ts';
import {
  CURRENT_CYCLE_NAME,
  EXAMPLE_TICKETS,
  demoCollection,
  demoLinear,
} from './linear-demo.ts';
import { DEMO_LINEAR_QUESTIONS } from './linear-demo-questions.ts';
import { addDemoProjects, recordDemoRemotes } from './projects.ts';
import { writeDemoSessions } from './sessions.ts';

const NOW = new Date('2026-03-12T15:30:00Z');

let db: Database;
let close: () => Promise<void>;
let collected: Awaited<ReturnType<typeof collect>>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase({ linkRoots: false }));
  const projects = await sessionsFolder();
  await writeDemoSessions(await sessionsFolder(), NOW, projects);
  await recordDemoRemotes(db, projects);
  await addDemoProjects(db, NOW, projects);
  collected = await collect(db, demoCollection(NOW));
});

afterAll(async () => {
  await close();
});

describe('the demo project on a Linear connection', () => {
  it('is collected with the other demo projects', () => {
    expect(collected).toMatchObject({ projects: 3, failures: [] });
  });

  it('cover a project on a Linear connection, with its blockers and cycles', async () => {
    const query = {
      period: 'all',
      timeZone: 'UTC',
      project: EXAMPLE_TICKETS,
      now: NOW,
    } as const;
    const list = await listFeatures(db, query, DEFAULT_CONFIG);
    const row = (reference: string) =>
      list.rows.find((found) => found.reference === reference);
    expect(
      new Set(list.rows.map((found) => found.outcome?.stage ?? null)),
    ).toEqual(
      new Set([
        'ready',
        'working',
        'in-review',
        'needs-spec',
        'blocked',
        'open',
        'closed',
      ]),
    );
    expect(row('ENG-108')?.kind).toBe('bug');
    expect(row('ENG-110')?.blockedBy).toMatchObject([
      { reference: 'ENG-102', state: 'open' },
    ]);
    expect(row('ENG-111')?.blockedBy).toMatchObject([
      { reference: 'ENG-109', state: 'closed' },
    ]);
    expect(row('ENG-112')?.blockedBy).toEqual([]);
    expect(row('ENG-120')).toBeUndefined();
    expect(
      list.milestones
        .map(({ title }) => title)
        .filter((title) => title !== null),
    ).toEqual(
      expect.arrayContaining(['Kickoff', CURRENT_CYCLE_NAME, 'Cycle 3']),
    );
    const current = await listFeatures(
      db,
      { ...query, milestone: CURRENT_CYCLE_NAME },
      DEFAULT_CONFIG,
    );
    expect(current.rows.map(({ reference }) => reference)).toContain('ENG-110');
    expect(
      current.rows.every(
        ({ milestone }) => milestone?.title === CURRENT_CYCLE_NAME,
      ),
    ).toBe(true);
  });

  it('ties a pull request to the ticket its branch names', async () => {
    const detail = await issueDetail(db, EXAMPLE_TICKETS, 'ENG-103');
    expect(detail?.requests).toMatchObject([
      { number: 1, title: 'Export results to CSV', state: 'open' },
    ]);
    expect(detail?.outcome.stage).toBe('in-review');
  });

  it('stores the label named like the ready status as ignored on a backlog ticket', async () => {
    const detail = await issueDetail(db, EXAMPLE_TICKETS, 'ENG-107');
    expect(detail?.labels.map(({ name }) => name)).not.toContain(
      'Ready for agent',
    );
    expect(
      await issueIgnoredLabels(
        db,
        { project: EXAMPLE_TICKETS, reference: 'ENG-107' },
        detail === null
          ? { status: 'not-collected' }
          : { status: 'found', title: '', url: '' },
      ),
    ).toEqual(['Ready for agent']);
  });

  it('has a ticket in Needs spec whose questions come from its Linear comments', async () => {
    const answers = answerSource(db, {
      secretKey: secretKey(FAKE_SECRET_KEY),
      linear: fakeLinear(demoLinear(NOW)),
    });
    expect(
      await answers.questions({
        project: EXAMPLE_TICKETS,
        reference: 'ENG-104',
      }),
    ).toMatchObject({
      status: 'ok',
      tracker: 'linear',
      questions: { author: 'factory-agent', body: DEMO_LINEAR_QUESTIONS },
    });
  });
});
