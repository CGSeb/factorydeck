import { and, asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { projectRule } from '../db/schema.ts';
import type { FakeJiraData } from '../demo/fake-jira.ts';
import { threadPattern } from '../roles/default-work-items.ts';
import {
  WORK_ITEM_KIND,
  insertDefaultWorkItemRules,
} from '../roles/project-rules.ts';
import {
  JIRA_DATA,
  JIRA_STATES,
  setFactory,
} from '../test/project-tracker-jira.ts';
import {
  LINEAR_STATES,
  collectedProject,
  putTracker,
} from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  asManager,
  created,
  createdJira,
  useFakeJira,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

const CUSTOM = 'Ticket (\\d+)';
const CHANGED = '(ABC-\\d+) ';
const [ALPHA] = JIRA_DATA.projects;
const DATA: FakeJiraData = {
  ...JIRA_DATA,
  projects: [
    ...JIRA_DATA.projects,
    ...(ALPHA === undefined
      ? []
      : [{ ...ALPHA, id: '10020', key: 'AB2', name: 'Beta' }]),
  ],
};

async function rules(id: number): Promise<[string | null, string | null][]> {
  const rows = await h.db
    .select({ source: projectRule.source, pattern: projectRule.pattern })
    .from(projectRule)
    .where(
      and(eq(projectRule.projectId, id), eq(projectRule.kind, WORK_ITEM_KIND)),
    )
    .orderBy(asc(projectRule.position));
  return rows.map(({ source, pattern }) => [source, pattern]);
}

async function withRules(id: number): Promise<void> {
  await insertDefaultWorkItemRules(h.db, id);
  await h.db.insert(projectRule).values({
    projectId: id,
    kind: WORK_ITEM_KIND,
    position: 3,
    source: 'title',
    pattern: CUSTOM,
  });
}

function expected(key: string | null, description = threadPattern(key)) {
  return [
    ['marker', expect.stringMatching(/^\^Work item: /) as unknown],
    ['description', description],
    ['title', threadPattern(key)],
    ['title', CUSTOM],
  ];
}

describe('the work item rules of a project whose Jira tracker changes', () => {
  it('follow the Jira project key from the git host, between keys and back, keeping a changed rule', async () => {
    useFakeJira(DATA);
    const cookie = await asManager();
    const jira = await createdJira(cookie);
    const id = await collectedProject({ kind: 'jira', states: JIRA_STATES });
    await withRules(id);
    expect(await rules(id)).toEqual(expected(null));

    expect((await putTracker(cookie, id, { connection: jira })).status).toBe(
      200,
    );
    expect(await rules(id)).toEqual(expected('ABC'));

    expect(
      (await putTracker(cookie, id, { connection: jira, team: 'AB2' })).status,
    ).toBe(200);
    expect(await rules(id)).toEqual(expected('AB2'));

    expect(
      (await putTracker(cookie, id, { connection: jira, team: null })).status,
    ).toBe(200);
    expect(await rules(id)).toEqual(expected('ABC'));

    await h.db
      .update(projectRule)
      .set({ pattern: CHANGED })
      .where(
        and(
          eq(projectRule.projectId, id),
          eq(projectRule.source, 'description'),
        ),
      );
    expect((await putTracker(cookie, id, { connection: null })).status).toBe(
      200,
    );
    expect(await rules(id)).toEqual(expected(null, CHANGED));
  });

  it('follow the key from a Linear team to a Jira project key', async () => {
    useFakeLinear();
    useFakeJira(JIRA_DATA);
    const cookie = await asManager();
    const linear = await created(cookie);
    const jira = await createdJira(cookie);
    const id = await collectedProject({
      kind: 'linear',
      states: LINEAR_STATES,
    });
    await withRules(id);
    expect((await putTracker(cookie, id, { connection: linear })).status).toBe(
      200,
    );
    expect(await rules(id)).toEqual(expected('ENG'));

    await setFactory({ trackerKind: 'jira', stageLabels: JIRA_STATES });
    expect((await putTracker(cookie, id, { connection: jira })).status).toBe(
      200,
    );
    expect(await rules(id)).toEqual(expected('ABC'));
  });
});
