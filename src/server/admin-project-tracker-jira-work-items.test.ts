import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project } from '../db/schema.ts';
import type { FakeJiraData } from '../demo/fake-jira.ts';
import { defaultWorkItemRules } from '../roles/default-work-items.ts';
import { rulesByProject, workItemRuleStore } from '../roles/project-rules.ts';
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

const ADDED = [
  { from: 'description', pattern: '(ABC-\\d+) ' },
  { from: 'title', pattern: 'Ticket (\\d+)' },
] as const;

async function expectKey(id: number, key: string | null): Promise<void> {
  const [row] = await h.db
    .select({ slug: project.slug })
    .from(project)
    .where(eq(project.id, id));
  const { workItems } = await rulesByProject(h.db);
  expect(await workItemRuleStore(h.db).rules(id)).toEqual(ADDED);
  expect(await workItemRuleStore(h.db).builtIn(id)).toEqual(
    defaultWorkItemRules(key),
  );
  expect(
    (workItems.get(row?.slug ?? '') ?? []).map(({ from, pattern }) => ({
      from,
      pattern: pattern.source,
    })),
  ).toEqual([...ADDED, ...defaultWorkItemRules(key)]);
}

describe('the work item rules of a project whose Jira tracker changes', () => {
  it('rewrite no added rule, and the built-in rules follow the Jira project key from the git host, between keys and back', async () => {
    useFakeJira(DATA);
    const cookie = await asManager();
    const jira = await createdJira(cookie);
    const id = await collectedProject({ kind: 'jira', states: JIRA_STATES });
    await workItemRuleStore(h.db).replace(id, ADDED);
    await expectKey(id, null);

    expect((await putTracker(cookie, id, { connection: jira })).status).toBe(
      200,
    );
    await expectKey(id, 'ABC');

    expect(
      (await putTracker(cookie, id, { connection: jira, team: 'AB2' })).status,
    ).toBe(200);
    await expectKey(id, 'AB2');

    expect(
      (await putTracker(cookie, id, { connection: jira, team: null })).status,
    ).toBe(200);
    await expectKey(id, 'ABC');

    expect((await putTracker(cookie, id, { connection: null })).status).toBe(
      200,
    );
    await expectKey(id, null);
  });

  it('the built-in rules follow the key from a Linear team to a Jira project key', async () => {
    useFakeLinear();
    useFakeJira(JIRA_DATA);
    const cookie = await asManager();
    const linear = await created(cookie);
    const jira = await createdJira(cookie);
    const id = await collectedProject({
      kind: 'linear',
      states: LINEAR_STATES,
    });
    await workItemRuleStore(h.db).replace(id, ADDED);
    expect((await putTracker(cookie, id, { connection: linear })).status).toBe(
      200,
    );
    await expectKey(id, 'ENG');

    await setFactory({ trackerKind: 'jira', stageLabels: JIRA_STATES });
    expect((await putTracker(cookie, id, { connection: jira })).status).toBe(
      200,
    );
    await expectKey(id, 'ABC');
  });
});
