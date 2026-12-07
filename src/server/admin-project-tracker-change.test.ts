import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  gitHostIssue,
  gitHostMilestone,
  gitHostProject,
  gitHostRequest,
  job,
  project,
} from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import {
  LINEAR_STATES,
  SHOP,
  addJob,
  addProject,
  collectedProject,
  collectedRows,
  putTracker,
  storedProject,
  withIssues,
} from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  GOOD_KEY,
  asManager,
  created,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

describe('a tracker change', () => {
  it('removes the collected issues and milestones, clears synced_from and auto_milestone, and keeps pull requests and ended jobs', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const id = await addProject();
    await withIssues();
    await h.db
      .update(gitHostProject)
      .set({ stageLabels: LINEAR_STATES, trackerKind: 'linear' })
      .where(eq(gitHostProject.remote, SHOP));
    await h.db
      .update(project)
      .set({ autoMilestone: '1.0' })
      .where(eq(project.id, id));
    await addJob(id, 'succeeded');
    expect(await collectedRows()).toMatchObject({ issues: 1, milestones: 1 });

    expect(await putTracker(cookie, id, { connection })).toMatchObject({
      status: 200,
    });
    expect(await collectedRows()).toEqual({
      issues: 0,
      milestones: 0,
      syncedFrom: null,
    });
    expect(await storedProject(id)).toMatchObject({
      autoMilestone: null,
      trackerChanges: 1,
    });
    expect(await h.db.select().from(gitHostRequest)).toHaveLength(1);
    expect(await h.db.select().from(job)).toHaveLength(1);
  });

  it('is not a key change alone, nor the same settings, nor the default team named', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const id = await collectedProject();
    await putTracker(cookie, id, { connection });
    await withIssuesAfterCollection();
    await h.db
      .update(project)
      .set({ autoMilestone: '1.0' })
      .where(eq(project.id, id));
    await addJob(id, 'running');

    for (const body of [
      { connection },
      { connection, token: GOOD_KEY },
      { connection, team: 'eng', token: null },
    ]) {
      expect(await putTracker(cookie, id, body)).toMatchObject({
        status: 200,
      });
    }
    expect(await collectedRows()).toMatchObject({ issues: 1, milestones: 1 });
    expect(await storedProject(id)).toMatchObject({
      autoMilestone: '1.0',
      trackerChanges: 1,
      trackerTeam: 'ENG',
    });
  });

  it('is a change of the label, the project or back to the git host', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const id = await collectedProject();
    await putTracker(cookie, id, { connection });
    await putTracker(cookie, id, { connection, label: 'web' });
    await putTracker(cookie, id, {
      connection,
      label: 'web',
      project: 'project-web',
    });
    await putTracker(cookie, id, { connection: null });
    await putTracker(cookie, id, { connection: null });
    expect(await storedProject(id)).toMatchObject({ trackerChanges: 4 });
  });
});

async function withIssuesAfterCollection(): Promise<void> {
  await h.db.insert(gitHostIssue).values({
    remote: SHOP,
    ref: '1',
    number: 1,
    title: 'Issue',
    state: 'open',
    labels: [],
    url: 'https://example.invalid/issues/1',
    createdAt: START,
    updatedAt: START,
    milestone: 1,
  });
  await h.db
    .insert(gitHostMilestone)
    .values({ remote: SHOP, id: 1, title: '1.0', state: 'open', dueOn: null });
}
