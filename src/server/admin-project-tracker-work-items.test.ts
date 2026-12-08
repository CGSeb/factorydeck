import { and, asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { projectRule } from '../db/schema.ts';
import { threadPattern } from '../roles/default-work-items.ts';
import {
  WORK_ITEM_KIND,
  insertDefaultWorkItemRules,
} from '../roles/project-rules.ts';
import {
  addJob,
  collectedProject,
  putTracker,
} from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import { asManager, created, useFakeLinear } from '../test/trackers.ts';

useHarness();

const CUSTOM = 'Ticket (\\d+)';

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
    source: 'branch',
    pattern: '#(\\d+)',
  });
  await h.db.insert(projectRule).values({
    projectId: id,
    kind: WORK_ITEM_KIND,
    position: 4,
    source: 'title',
    pattern: CUSTOM,
  });
}

function expected(team: string | null) {
  return [
    ['marker', expect.stringMatching(/^\^Work item: /) as unknown],
    ['description', threadPattern(team)],
    ['title', threadPattern(team)],
    ['branch', '#(\\d+)'],
    ['title', CUSTOM],
  ];
}

describe('the work item rules of a project whose team changes', () => {
  it('follow the team from the git host to Linear, between teams and back, keeping the other rules', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const eng = await created(cookie);
    const ops = await created(cookie, 'Ops Linear', 'OPS');
    const id = await collectedProject();
    await withRules(id);
    expect(await rules(id)).toEqual(expected(null));

    expect((await putTracker(cookie, id, { connection: eng })).status).toBe(
      200,
    );
    expect(await rules(id)).toEqual(expected('ENG'));

    expect(
      (await putTracker(cookie, id, { connection: eng, team: 'OPS' })).status,
    ).toBe(200);
    expect(await rules(id)).toEqual(expected('OPS'));

    expect((await putTracker(cookie, id, { connection: ops })).status).toBe(
      200,
    );
    expect(await rules(id)).toEqual(expected('OPS'));

    expect((await putTracker(cookie, id, { connection: null })).status).toBe(
      200,
    );
    expect(await rules(id)).toEqual(expected(null));
  });

  it('keeps a rule whose pattern was changed', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const eng = await created(cookie);
    const id = await collectedProject();
    await withRules(id);
    await h.db
      .update(projectRule)
      .set({ pattern: '#(\\d+) ' })
      .where(
        and(
          eq(projectRule.projectId, id),
          eq(projectRule.source, 'description'),
        ),
      );
    await putTracker(cookie, id, { connection: eng });
    expect(await rules(id)).toEqual([
      expected(null)[0],
      ['description', '#(\\d+) '],
      ['title', threadPattern('ENG')],
      ['branch', '#(\\d+)'],
      ['title', CUSTOM],
    ]);
  });

  it('changes nothing when the change is refused', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const eng = await created(cookie);
    const id = await collectedProject();
    await withRules(id);
    await addJob(id, 'queued');
    expect((await putTracker(cookie, id, { connection: eng })).status).toBe(
      409,
    );
    expect(await rules(id)).toEqual(expected(null));
  });
});
