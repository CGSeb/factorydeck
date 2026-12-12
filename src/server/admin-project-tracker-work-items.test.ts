import { and, asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project, projectRule } from '../db/schema.ts';
import { defaultWorkItemRules } from '../roles/default-work-items.ts';
import {
  WORK_ITEM_KIND,
  rulesByProject,
  workItemRuleStore,
} from '../roles/project-rules.ts';
import {
  addJob,
  collectedProject,
  putTracker,
} from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import { asManager, created, useFakeLinear } from '../test/trackers.ts';

useHarness();

const ADDED = [
  { from: 'description', pattern: '#(\\d+)' },
  { from: 'title', pattern: 'Ticket (\\d+)' },
] as const;

async function stored(id: number): Promise<unknown[]> {
  const rows = await h.db
    .select({ from: projectRule.source, pattern: projectRule.pattern })
    .from(projectRule)
    .where(
      and(eq(projectRule.projectId, id), eq(projectRule.kind, WORK_ITEM_KIND)),
    )
    .orderBy(asc(projectRule.position));
  return rows;
}

async function applied(id: number): Promise<unknown[]> {
  const [row] = await h.db
    .select({ slug: project.slug })
    .from(project)
    .where(eq(project.id, id));
  const { workItems } = await rulesByProject(h.db);
  return (workItems.get(row?.slug ?? '') ?? []).map(({ from, pattern }) => ({
    from,
    pattern: pattern.source,
  }));
}

async function expectTeam(id: number, team: string | null): Promise<void> {
  expect(await stored(id)).toEqual(ADDED);
  expect(await workItemRuleStore(h.db).builtIn(id)).toEqual(
    defaultWorkItemRules(team),
  );
  expect(await applied(id)).toEqual([...ADDED, ...defaultWorkItemRules(team)]);
}

describe('the work item rules of a project whose team changes', () => {
  it('rewrite no added rule, and the built-in rules follow the team from the git host to Linear, between teams and back', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const eng = await created(cookie);
    const ops = await created(cookie, 'Ops Linear', 'OPS');
    const id = await collectedProject();
    await workItemRuleStore(h.db).replace(id, ADDED);
    await expectTeam(id, null);

    expect((await putTracker(cookie, id, { connection: eng })).status).toBe(
      200,
    );
    await expectTeam(id, 'ENG');

    expect(
      (await putTracker(cookie, id, { connection: eng, team: 'OPS' })).status,
    ).toBe(200);
    await expectTeam(id, 'OPS');

    expect((await putTracker(cookie, id, { connection: ops })).status).toBe(
      200,
    );
    await expectTeam(id, 'OPS');

    expect((await putTracker(cookie, id, { connection: null })).status).toBe(
      200,
    );
    await expectTeam(id, null);
  });

  it('changes nothing when the change is refused', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const eng = await created(cookie);
    const id = await collectedProject();
    await workItemRuleStore(h.db).replace(id, ADDED);
    await addJob(id, 'queued');
    expect((await putTracker(cookie, id, { connection: eng })).status).toBe(
      409,
    );
    await expectTeam(id, null);
  });
});
